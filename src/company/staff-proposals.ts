import { AGENT_MODULE_IDS, type AgentDefinition, type AgentModuleId, type AgentRegistry } from "../agents/types";

export interface StaffAnchor {
  piSessionId: string;
  productRunId: string;
  toolCallId: string;
  userEntryId: string;
}
export interface StaffRequest {
  kind: "hire" | "upgrade";
  agentId?: string;
  closestAgentId: string;
  reason: string;
  name?: string;
  position?: string;
  presetId?: string;
  persona?: string;
  positionDescription?: string;
  knowledgeInstructions?: string;
  resourceIds?: string[];
  task: { title: string; brief: string; moduleId: AgentModuleId | "none" };
}
export interface StaffResource {
  id: string;
  kind: "skill" | "mcp";
  name: string;
  server?: string;
  description: string;
  fingerprint: string;
}
export interface StaffHost {
  registry(): AgentRegistry;
  resources(): Promise<(StaffResource & { aliases: readonly string[] })[]>;
  writable(routerId: string): boolean;
  english(): boolean;
  preset(id: string): boolean;
  save(agent: AgentDefinition, before: AgentDefinition | undefined, guard: () => Promise<void>): Promise<void>;
  readSaved(id: string): Promise<AgentDefinition | undefined>;
}
interface Profile {
  name: string;
  position: string;
  presetId?: string;
  positionDescription: string;
  knowledgeInstructions?: string;
  persona?: string;
}
const stages = ["pending", "saving", "save_failed", "dispatching", "dispatch_failed", "sent", "deferred", "rejected"] as const;
export interface StaffProposal extends StaffAnchor {
  id: string;
  routerConversationId: string;
  ownerDeviceId: string;
  kind: StaffRequest["kind"];
  stage: typeof stages[number];
  revision: number;
  closestAgentId: string;
  reason: string;
  task: StaffRequest["task"];
  before?: Profile;
  after: Profile;
  resources: StaffResource[];
  selectedIds: string[];
  agentId?: string;
  dispatchId?: string;
  baseline?: string;
  expected?: string;
}
export type StaffCard = StaffProposal & {
  state: "pending" | "busy" | "ok" | "no" | "fail";
  message: string;
  heading?: string;
  locked: boolean;
  retryable: boolean;
  saved: boolean;
  dispatched: boolean;
  readOnly: boolean;
};

export function staffCard(p: StaffProposal, en: boolean, readOnly: boolean): StaffCard {
  const hire = p.kind === "hire", name = p.after.name, task = p.task.title;
  const text = (zh: string, english: string) => en ? english : zh;
  const heading = hire ? text(name + "已上岗", name + " has joined the team") : text(name + "的能力已补充", name + "’s capabilities have been updated");
  const copy: Record<StaffProposal["stage"], [StaffCard["state"], string]> = {
    pending: ["pending", ""], saving: ["busy", text("保存中", "Saving")], dispatching: ["busy", text("派发中", "Assigning")],
    sent: ["ok", text(task + "已派发给" + name + "。", task + " has been assigned to " + name + ".")],
    rejected: ["no", hire ? text("未招聘新员工，任务未派发。", "No employee was hired. The task was not assigned.")
      : text("未补充" + name + "的能力，任务未派发。", name + "’s capabilities were not changed. The task was not assigned.")],
    save_failed: ["fail", hire ? text("新员工未能保存，任务未派发。请重试。", "The new employee could not be saved. The task was not assigned. Please retry.")
      : text("能力未能保存，任务未派发。请重试。", "The capabilities could not be saved. The task was not assigned. Please retry.")],
    dispatch_failed: ["fail", heading + text("，任务未能派发。", ", but the task could not be assigned.")],
    deferred: ["ok", heading + text("，任务未派发。", ". The task was not assigned.")]
  };
  const [state, message] = copy[p.stage];
  return { ...structuredClone(p), state, message, ...(p.stage === "sent" ? { heading } : {}), readOnly,
    saved: ["dispatching", "dispatch_failed", "sent", "deferred"].includes(p.stage), dispatched: p.stage === "sent",
    locked: readOnly || !["pending", "save_failed"].includes(p.stage), retryable: !readOnly && state === "fail" };
}

// Only bounded, displayable proposal fields survive a restart. No raw Agent, MCP or provider configuration.
function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("invalid_staff_record");
  return value as Record<string, unknown>;
}
function string(value: unknown, max = 256, empty = false): string {
  if (typeof value !== "string" || !empty && !value.trim() || value.length > max || value.includes("\0")) throw new Error("invalid_staff_field");
  return value;
}
function profile(value: unknown, hire: boolean): Profile {
  const v = record(value);
  return { name: string(v.name, 48), position: string(v.position, 4000, true), positionDescription: string(v.positionDescription, 8000, true),
    ...(v.presetId ? { presetId: string(v.presetId, 80) } : {}), ...(v.knowledgeInstructions ? { knowledgeInstructions: string(v.knowledgeInstructions, 8000) } : {}),
    ...(hire && v.persona ? { persona: string(v.persona, 8000) } : {}) };
}
export function normalizeStaffProposals(raw: unknown): StaffProposal[] {
  if (!Array.isArray(raw)) return [];
  const result: StaffProposal[] = [], ids = new Set<string>();
  for (const item of raw) {
    try {
      const r = record(item), id = string(r.id), task = record(r.task), moduleId = task.moduleId as StaffRequest["task"]["moduleId"];
      const kind = r.kind, stage = r.stage as StaffProposal["stage"];
      if (ids.has(id) || kind !== "hire" && kind !== "upgrade" || !stages.includes(stage)
        || moduleId !== "none" && !AGENT_MODULE_IDS.includes(moduleId) || typeof r.revision !== "number" || !Number.isSafeInteger(r.revision) || r.revision < 1
        || !Array.isArray(r.resources) || r.resources.length > 40 || !Array.isArray(r.selectedIds)) continue;
      const resources = r.resources.map((value: unknown): StaffResource => {
        const row = record(value);
        if (row.kind !== "skill" && row.kind !== "mcp") throw new Error("invalid_staff_resource");
        return { kind: row.kind, id: string(row.id, 1024), name: string(row.name, 500), description: string(row.description, 4000, true),
          ...(row.kind === "mcp" ? { server: string(row.server, 500) } : {}), fingerprint: string(row.fingerprint, 256) };
      });
      const selectedIds = r.selectedIds.map((value: unknown) => string(value, 1024));
      if (new Set(selectedIds).size !== selectedIds.length || selectedIds.some(key => !resources.some(row => row.id === key))) continue;
      const fixed = r.dispatchId || stage !== "pending" && stage !== "rejected";
      const p: StaffProposal = { id, kind, stage, revision: r.revision, routerConversationId: string(r.routerConversationId), ownerDeviceId: string(r.ownerDeviceId),
        piSessionId: string(r.piSessionId), productRunId: string(r.productRunId), userEntryId: string(r.userEntryId), toolCallId: string(r.toolCallId, 512),
        closestAgentId: string(r.closestAgentId), reason: string(r.reason, 1000), task: { moduleId, brief: string(task.brief, 1000), title: string(task.title, 64) },
        after: profile(r.after, kind === "hire"), resources, selectedIds,
        ...(kind === "upgrade" ? { before: profile(r.before, false), baseline: string(r.baseline), agentId: string(r.agentId, 128) } : {}),
        ...(fixed ? { agentId: string(r.agentId, 128), dispatchId: string(r.dispatchId), expected: string(r.expected) } : {}) };
      result.push(p); ids.add(id);
    } catch { /* Skip this record, preserving the rest of the company document. */ }
  }
  return result;
}
