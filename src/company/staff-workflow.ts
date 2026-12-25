import { AGENT_MODULE_IDS, GENERAL_ASSISTANT_ID, hasAgentCapabilityGrant, setAgentCapabilityGrant, type AgentDefinition } from "../agents/types";
import { isAgentHired, isExpertAgent } from "../agents/persona";
import { normalizeAgentId, normalizeAgentRegistry } from "../agents/registry";
import { normalizeAgentDisplayName } from "../harness/memory/agent-identity-model";
import { sha256Hex } from "../utils/sha256";
import type { CompanyHost, CompanyRecordStore } from "./service";
import { normalizeStaffProposals, staffCard, type StaffAnchor, type StaffHost, type StaffProposal, type StaffRequest } from "./staff-proposals";

type Resource = Awaited<ReturnType<StaffHost["resources"]>>[number];
type Action = "confirm" | "reject" | "retry" | "defer";
const ownsResource = (a: AgentDefinition, r: Resource) => !r.aliases.some(id => a.disabledCapabilityIds?.includes(id)) && r.aliases.some(id => hasAgentCapabilityGrant(a, id));
const canUpgrade = (a?: AgentDefinition): a is AgentDefinition => !!a && a.id !== GENERAL_ASSISTANT_ID && isAgentHired(a) && !isExpertAgent(a);
const nameKey = (name: string) => name.trim().normalize("NFKC").toLowerCase();
const fingerprint = (agent: AgentDefinition) => sha256Hex(JSON.stringify(agent, (_key, value: unknown) =>
  value && typeof value === "object" && !Array.isArray(value) ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b))) : value));
const profile = (agent: AgentDefinition) => ({ name: agent.name, position: agent.position, positionDescription: agent.positionDescription ?? "",
  ...(agent.avatar.kind === "preset" ? { presetId: agent.avatar.presetId } : {}), ...(agent.knowledgeInstructions ? { knowledgeInstructions: agent.knowledgeInstructions } : {}) });
const append = (before?: string, extra?: string) => [before?.trim(), extra?.trim()].filter(Boolean).join("\n");

const issues = {
  access: ["请在原设备的可写总助对话中处理。", "Use the original device and a writable assistant conversation."],
  stale: ["提议或员工已有变动，请重新核对。", "The proposal or employee changed. Review it again."],
  resource: ["所选技能或 MCP 工具不可用或已有变动，请重新核对。", "A selected skill or MCP tool changed or is unavailable. Review the selection."],
  closest: ["请提供最接近的在职员工及理由。", "Specify the closest current employee and explain why."],
  duplicate: ["已有同名员工，请核对员工名单。", "An employee already has this name. Review the roster."],
  owner: ["请先核对模块负责人，模块任务只能补充负责人的能力。", "Only the module owner can be upgraded for a module task. Check the owner first."],
  target: ["只能为在职的普通员工补充能力。", "Only active, non-expert employees can be upgraded."],
  invalid: ["请核对提议内容、员工资料和任务。", "Review the proposal, employee details and task."],
  storage: ["未能核实保存结果，请重新打开对话核对。", "Could not verify the saved result. Reopen the conversation to check."]
} as const;
class StaffError extends Error {}
export function staffErrorMessage(error: unknown, english: boolean): string {
  return error instanceof StaffError ? error.message : issues.storage[english ? 1 : 0];
}

/** CompanyService serializes all decisions and reservations on its existing scheduler queue. */
export class StaffWorkflow {
  constructor(private readonly store: CompanyRecordStore, private readonly host: CompanyHost, private readonly staff: StaffHost,
    private readonly dispatch: (p: StaffProposal) => Promise<void>) {}
  private fail(code: keyof typeof issues): never { throw new StaffError(issues[code][this.staff.english() ? 1 : 0]); }
  private get all() { return this.store.snapshot().staffProposals ?? []; }
  private available(router: string, owner?: string) {
    const device = this.host.deviceId?.();
    return !!device && (!owner || owner === device) && this.host.routerPermission(router) !== "read-only" && this.staff.writable(router);
  }
  cards(router: string) {
    return this.all.filter(p => p.routerConversationId === router).map(p => staffCard(p, this.staff.english(), !this.available(router, p.ownerDeviceId)));
  }
  async roster() {
    const resources = await this.staff.resources();
    const agents = this.staff.registry().agents.filter(a => a.id !== GENERAL_ASSISTANT_ID && isAgentHired(a)).map(a => {
      const owned = resources.filter(r => ownsResource(a, r));
      return { agentId: a.id, canUpgrade: canUpgrade(a), skills: owned.filter(r => r.kind === "skill").map(r => r.id),
        mcp: owned.filter(r => r.kind === "mcp").map(r => r.id) };
    });
    return JSON.stringify({ agents, available: resources.map(({ id, kind, name, server }) => ({ id, kind, name, server })) });
  }
  private check(router: string, input: Pick<StaffProposal, "kind" | "agentId" | "task" | "closestAgentId" | "reason">, name?: string) {
    if (!this.available(router)) this.fail("access");
    const agents = this.staff.registry().agents, closest = agents.find(a => a.id === input.closestAgentId);
    if (!closest || !isAgentHired(closest) || closest.id === GENERAL_ASSISTANT_ID || !input.reason?.trim()) this.fail("closest");
    const before = agents.find(a => a.id === input.agentId);
    if (input.kind === "hire") {
      if (before || !name || agents.some(a => nameKey(a.name) === nameKey(name))) this.fail("duplicate");
    } else if (input.kind !== "upgrade" || !canUpgrade(before)) this.fail("target");
    const module = input.task?.moduleId;
    if (!input.task?.brief?.trim() || !input.task.title?.trim() || module !== "none" && !AGENT_MODULE_IDS.includes(module)) this.fail("invalid");
    if (module !== "none" && (!before || this.host.moduleOwner?.(module) !== before.id)) this.fail("owner");
    return before;
  }
  private select(ids: string[], catalog: Resource[], before?: AgentDefinition) {
    if (!Array.isArray(ids) || ids.length > 40 || new Set(ids).size !== ids.length) this.fail("resource");
    return ids.map(id => {
      const live = catalog.find(r => r.id === id);
      if (!live || before && ownsResource(before, live)) this.fail("resource");
      return live;
    });
  }
  async propose(router: string, origin: StaffAnchor, input: StaffRequest) {
    const device = this.host.deviceId?.();
    if (!device || !this.available(router) || !origin.userEntryId) this.fail("access");
    const duplicate = this.all.find(p => p.routerConversationId === router && p.ownerDeviceId === device && p.piSessionId === origin.piSessionId
      && p.productRunId === origin.productRunId && (p.toolCallId === origin.toolCallId || p.userEntryId === origin.userEntryId && p.kind === input.kind
        && (input.kind === "hire" ? p.after.name === input.name?.trim() : p.agentId === input.agentId) && p.task.brief === input.task?.brief));
    if (duplicate) return staffCard(duplicate, this.staff.english(), false);
    if (input.kind === "hire" && input.agentId || input.kind === "upgrade" && [input.name, input.position, input.presetId, input.persona].some(v => v !== undefined)) this.fail("invalid");
    const available = await this.staff.resources();
    const before = this.check(router, input, input.name);
    const selected = this.select(input.resourceIds ?? [], available, before);
    const knowledge = append(before?.knowledgeInstructions, input.knowledgeInstructions);
    const responsibilities = append(before?.positionDescription, input.positionDescription);
    const name = before?.name ?? normalizeAgentDisplayName(input.name ?? "");
    const presetId = input.presetId ?? "finn";
    if (!name || [...knowledge].length > 4000 || [...responsibilities].length > 4000
      || !before && (!this.staff.preset(presetId) || !input.position?.trim() || !responsibilities || !input.persona?.trim() || [...input.persona].length > 4000)
      || before && !selected.length && !input.knowledgeInstructions?.trim() && !input.positionDescription?.trim()) this.fail("invalid");
    const after = { ...(before ? profile(before) : { name, position: input.position!.trim(), presetId, persona: input.persona!.trim() }),
      positionDescription: responsibilities, ...(knowledge ? { knowledgeInstructions: knowledge } : {}) };
    const [p] = normalizeStaffProposals([{ ...origin, routerConversationId: router, id: this.host.newId("staff"), ownerDeviceId: device,
      kind: input.kind, stage: "pending", revision: 1, closestAgentId: input.closestAgentId, reason: input.reason.trim(), task: input.task,
      ...(before ? { before: profile(before), agentId: before.id, baseline: fingerprint(before) } : {}), after,
      resources: selected, selectedIds: selected.map(r => r.id) }]);
    if (!p) this.fail("invalid");
    await this.store.mutate(doc => ({ ...doc, staffProposals: [...(doc.staffProposals ?? []), p] }));
    return staffCard(p, this.staff.english(), false);
  }
  private async update(p: StaffProposal, stage: StaffProposal["stage"], patch: Partial<StaffProposal> = {}) {
    const next = { ...p, ...patch, stage, revision: p.revision + 1 };
    const doc = await this.store.mutate(doc => {
      if (!doc.staffProposals?.some(q => q.id === p.id && q.revision === p.revision)) this.fail("stale");
      return { ...doc, staffProposals: doc.staffProposals.map(q => q.id === p.id ? next : q) };
    });
    return doc.staffProposals?.find(q => q.id === p.id) ?? this.fail("storage");
  }
  private async prepare(p: StaffProposal, selected: string[], id: string) {
    const catalog = await this.staff.resources();
    if (p.ownerDeviceId !== this.host.deviceId?.()) this.fail("access");
    const before = this.check(p.routerConversationId, p, p.after.name);
    if (before && fingerprint(before) !== p.baseline) this.fail("stale");
    const grants = this.select(selected, catalog, before);
    if (grants.some(g => !p.resources.some(r => r.id === g.id && r.fingerprint === g.fingerprint))) this.fail("resource");
    if (!before && (!id.startsWith("agent-") || !normalizeAgentId(id) || !p.after.presetId || !this.staff.preset(p.after.presetId))) this.fail("invalid");
    if (before && !grants.length && p.after.positionDescription === p.before?.positionDescription && p.after.knowledgeInstructions === p.before?.knowledgeInstructions) this.fail("invalid");
    const agent: AgentDefinition = before ? structuredClone(before) : { id, name: p.after.name, position: p.after.position,
      avatar: { kind: "preset", presetId: p.after.presetId! }, persona: p.after.persona, kind: "custom", styleId: "execution", capabilityIds: [] };
    agent.identityEdited = true;
    agent.positionDescription = p.after.positionDescription;
    if (p.after.knowledgeInstructions) agent.knowledgeInstructions = p.after.knowledgeInstructions;
    for (const grant of grants) {
      if (grant.kind === "skill") {
        agent.capabilityIds = (agent.capabilityIds ?? []).filter(key => !grant.aliases.includes(key));
        agent.disabledCapabilityIds = (agent.disabledCapabilityIds ?? []).filter(key => !grant.aliases.includes(key));
      }
      setAgentCapabilityGrant(agent, grant.id, true);
    }
    const registry = this.staff.registry();
    const expected = normalizeAgentRegistry({ ...registry, agents: [...registry.agents.filter(a => a.id !== id), agent] }).agents.find(a => a.id === id);
    if (!expected) this.fail("invalid");
    return { agent, before, expected: fingerprint(expected) };
  }
  private async matches(p: StaffProposal) {
    const saved = await this.staff.readSaved(p.agentId!);
    return !!saved && fingerprint(saved) === p.expected;
  }
  private registered(p: StaffProposal) {
    return this.store.snapshot().dispatches.some(d => d.id === p.dispatchId && d.agentId === p.agentId && d.routerConversationId === p.routerConversationId);
  }
  async recover() {
    for (const p of this.all) {
      if (p.ownerDeviceId !== this.host.deviceId?.() || p.stage !== "saving" && p.stage !== "dispatching") continue;
      // A completed registry write survives a crash between the two files. Never replay the approval.
      if (this.registered(p)) await this.update(p, "sent");
      else {
        // Registry initialization precedes CompanyService on startup.
        const loaded = this.staff.registry().agents.find(a => a.id === p.agentId);
        const saved = p.stage === "dispatching" || !!loaded && fingerprint(loaded) === p.expected;
        await this.update(p, saved ? "dispatch_failed" : "save_failed");
      }
    }
  }
  async decide(router: string, id: string, revision: number, action: Action, selected?: string[]) {
    const result = await this.applyDecision(router, id, revision, action, selected);
    return staffCard(result, this.staff.english(), !this.available(router, result.ownerDeviceId));
  }
  private async applyDecision(router: string, id: string, revision: number, action: Action, selected?: string[]) {
    let p = this.all.find(q => q.routerConversationId === router && q.id === id);
    if (!p || p.revision !== revision) this.fail("stale");
    if (!this.available(router, p.ownerDeviceId)) this.fail("access");
    const save = p.stage === "pending" || p.stage === "save_failed";
    if (action === "reject" && save) return this.update(p, "rejected");
    if (action === "defer" && p.stage === "dispatch_failed") return this.update(p, "deferred");
    if (action === "retry" ? !["save_failed", "dispatch_failed"].includes(p.stage) : action !== "confirm" || !save) this.fail("stale");
    if (save) {
      const selectedIds = selected ?? p.selectedIds;
      const agentId = p.agentId ?? this.host.newId("agent");
      const prepared = await this.prepare(p, selectedIds, agentId);
      const fixed = await this.update(p, "saving", { selectedIds, agentId, dispatchId: p.dispatchId ?? this.host.newId("conversation"), expected: prepared.expected });
      try {
        await this.staff.save(prepared.agent, prepared.before, async () => {
          const checked = await this.prepare(fixed, selectedIds, agentId);
          if (checked.expected !== fixed.expected) this.fail("stale");
        });
      } catch {
        if (!await this.matches(fixed)) return this.update(fixed, "save_failed");
        return this.update(fixed, "dispatch_failed");
      }
      if (!await this.matches(fixed)) return this.update(fixed, "save_failed");
      p = fixed;
    }
    p = await this.update(p, "dispatching");
    if (!this.registered(p)) {
      const current = this.staff.registry().agents.find(a => a.id === p.agentId);
      if (!this.available(router, p.ownerDeviceId) || !canUpgrade(current)
        || p.task.moduleId !== "none" && this.host.moduleOwner?.(p.task.moduleId) !== p.agentId) return this.update(p, "dispatch_failed");
      try { await this.dispatch(p); }
      catch { if (!this.registered(p)) return this.update(p, "dispatch_failed"); }
    }
    const latest = this.all.find(q => q.id === id)!;
    if (latest.revision !== p.revision) return latest;
    return this.update(p, this.registered(p) ? "sent" : "dispatch_failed");
  }
}
