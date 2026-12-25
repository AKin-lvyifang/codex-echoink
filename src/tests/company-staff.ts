import assert from "node:assert/strict";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { defaultAgentRegistry, normalizeAgentRegistry } from "../agents/registry";
import { agentTaskSystemPrompt, checkAgentTool, resolveAgentRunSnapshot, type AgentCapabilityContext } from "../agents/capability-core";
import { hasAgentCapabilityGrant } from "../agents/types";
import { CompanyService, type CompanyHost } from "../company/service";
import { CompanyStore } from "../company/store";
import { companyRouterToolSpecs } from "../company/tool-specs";
import { createCompanyRouterTools } from "../company/tools";
import { routerDirectToolNames } from "../harness/resource-lookup";
import type { StaffRequest } from "../company/staff-proposals";

export async function testStaffProposals(file: string, host: CompanyHost) {
  let registry = defaultAgentRegistry();
  const router = "router";
  let writable = true, failSave = false, failStart = false, saves = 0, seq = 0, device = "local";
  const started = new Set<string>(), attempts: string[] = [];
  const skill = { id: "vault-skill:weekly", kind: "skill" as const, name: "周报", description: "列出来源", fingerprint: "version1", aliases: ["vault-skill:weekly", "skill:weekly"] };
  const mcp = { id: "mcp:reader:search", kind: "mcp" as const, name: "search", server: "读取", description: "检索", fingerprint: "version1", aliases: ["mcp:reader:search"] };
  let resources = [skill, mcp];
  host.deviceId = () => device;
  host.agents = () => registry.agents.map(a => ({ ...a, hired: true }));
  host.moduleOwner = id => registry.moduleOwners[id] || null;
  host.staff = {
    registry: () => registry, writable: () => writable, english: () => false, preset: id => id === "finn",
    resources: async () => resources, readSaved: async id => registry.agents.find(a => a.id === id),
    save: async (agent, _before, guard) => {
      await guard(); if (failSave) throw new Error("synthetic failure");
      saves++;
      registry = normalizeAgentRegistry({ ...registry, agents: [...registry.agents.filter(a => a.id !== agent.id), { ...agent, identityEdited: true }] });
    }
  };
  host.isRunning = id => started.has(id);
  host.startTurn = async id => { attempts.push(id); if (failStart) throw new Error("synthetic failure"); assert.ok(!started.has(id)); started.add(id); };
  const load = async () => { const service = new CompanyService(new CompanyStore(file), host, 20); await service.initialize(); return service; };
  let service = await load();
  const anchor = () => ({ piSessionId: "pi", productRunId: "run-" + ++seq, userEntryId: "user-" + seq, toolCallId: "call-" + seq });
  const request: StaffRequest = { kind: "hire", closestAgentId: "generalist", reason: "需要专项分析", name: "林越", presetId: "finn", position: "分析师",
    positionDescription: "追踪动态", persona: "严谨", resourceIds: [skill.id, mcp.id], task: { title: "本周简报", brief: "汇总动态并附来源", moduleId: "none" } };
  const propose = (input: StaffRequest, source = anchor()) => service.proposeStaff(router, source, input);
  const cards = () => service.staffProposalsForRouter(router);
  const current = () => cards().at(-1)!;
  const confirm = (p = current(), ids = p.selectedIds) => service.confirmStaffProposal(router, p.id, p.revision, ids);
  const retry = (p = current()) => service.retryStaffProposal(router, p.id, p.revision);
  const reject = (p = current()) => service.rejectStaffProposal(router, p.id, p.revision);
  const origin = anchor();
  await Promise.all([propose(request, origin), propose(request, origin)]);
  assert.equal(cards().length, 1); assert.equal(current().stage, "pending"); assert.equal(saves, 0);
  service = await load(); assert.equal(current().toolCallId, origin.toolCallId);
  await assert.rejects(confirm(current(), ["mcp:unknown:write"]));
  writable = false; await assert.rejects(confirm()); writable = true;
  device = "other"; await assert.rejects(confirm()); device = "local";
  const first = current(); await Promise.allSettled([confirm(first, [skill.id]), confirm(first, [skill.id])]);
  assert.equal(saves, 1); assert.equal(started.size, 1); assert.equal(registry.agents.length, 3);
  const employee = registry.agents.at(-1)!;
  assert.equal(current().stage, "sent"); assert.equal(current().heading, "林越已上岗");
  assert.equal(current().message, "本周简报已派发给林越。"); assert.equal(service.doc.dispatches[0].agentId, employee.id);
  assert.deepEqual(employee.capabilityIds, [skill.id]); assert.equal(employee.persona, "严谨");
  service = await load(); await propose(request, origin);
  assert.equal(cards().length, 1); assert.equal(attempts.length, 1); assert.equal(service.doc.dispatches.length, 1);
  assert.match(await service.rosterWithCapabilities(), /vault-skill:weekly/u);
  console.log("PASS hire persisted with chosen grants, pending recovery, original call, double clicks, duplicate call and foreign-device rejection");

  const upgrade: StaffRequest = { kind: "upgrade", agentId: employee.id, closestAgentId: employee.id, reason: "需要检索能力",
    resourceIds: [mcp.id], knowledgeInstructions: "按原始来源核对", positionDescription: "核实数据", task: request.task };
  registry.agents.push({ ...employee, id: "expert-special", name: "专家", kind: "expert", expert: { expertId: "special", hired: true, packageVersion: "1", summary: "", disclosureShown: false, events: [] } });
  for (const invalid of [request, { ...request, name: " 通才 " }, { ...upgrade, agentId: "sol" }, { ...upgrade, agentId: "expert-special" },
    { ...upgrade, closestAgentId: "" }, { ...upgrade, closestAgentId: "missing" }, { ...upgrade, reason: "  " }, { ...upgrade, resourceIds: ["mcp:reader"] },
    { ...upgrade, task: { ...request.task, moduleId: "todos" as const } }]) await assert.rejects(propose(invalid));
  await propose(upgrade); await reject(); assert.equal(current().stage, "rejected"); assert.equal(saves, 1); assert.equal(attempts.length, 1);
  await propose(upgrade); resources = [skill]; await assert.rejects(confirm()); resources = [skill, mcp];
  employee.position = "已编辑"; await assert.rejects(confirm()); employee.position = "分析师"; await reject();
  await propose({ ...request, name: "新同事" }); registry.agents.push({ ...employee, id: "other", name: "新同事" });
  await assert.rejects(confirm()); registry.agents.pop(); await reject();
  registry.moduleOwners.todos = employee.id;
  await propose({ ...upgrade, task: { ...request.task, moduleId: "todos" } });
  registry.moduleOwners.todos = "generalist"; await assert.rejects(confirm()); registry.moduleOwners.todos = employee.id;
  failSave = true; await confirm(); assert.equal(current().stage, "save_failed"); assert.equal(saves, 1);
  const id = current().dispatchId;
  const interrupted = JSON.parse(await readFile(file, "utf8"));
  interrupted.staffProposals.at(-1).stage = "saving";
  await writeFile(file, JSON.stringify(interrupted));
  failSave = false; failStart = true; service = await load();
  assert.equal(current().stage, "save_failed"); assert.equal(current().dispatchId, id);
  await retry();
  assert.equal(current().stage, "dispatch_failed"); assert.equal(current().locked, true); assert.equal(saves, 2);
  assert.equal(current().message, "林越的能力已补充，任务未能派发。");
  const saved = registry.agents.find(a => a.id === employee.id)!;
  assert.equal(hasAgentCapabilityGrant(saved, mcp.id), true); assert.equal(saved.persona, "严谨"); assert.match(saved.positionDescription!, /追踪动态.*核实数据/su);
  assert.equal(registry.moduleOwners.todos, saved.id); assert.equal(saved.knowledgeInstructions, "按原始来源核对");
  const snapshot = resolveAgentRunSnapshot({ agentRegistry: registry }, saved.id);
  assert.match(agentTaskSystemPrompt(snapshot), /按原始来源核对/u);
  assert.doesNotMatch(agentTaskSystemPrompt(resolveAgentRunSnapshot({ agentRegistry: registry }, "generalist")), /按原始来源核对/u);
  service = await load(); await assert.rejects(confirm(current(), [])); await assert.rejects(reject());
  failStart = false; await Promise.allSettled([retry(), retry()]);
  assert.equal(current().stage, "sent"); assert.equal(saves, 2); assert.equal(current().dispatchId, id);
  assert.equal(attempts.filter(x => x === id).length, 2); assert.equal(service.doc.dispatches.filter(d => d.id === id).length, 1);
  console.log("PASS upgrade, responsibility, knowledge, MCP, validation, changed resources/owner/agent, save retry, dispatch-only retry");

  registry.agents.find(a => a.id === "generalist")!.disabledCapabilityIds = ["skill:weekly"];
  await propose({ ...upgrade, agentId: "generalist", closestAgentId: "generalist", resourceIds: [skill.id] });
  failStart = true; await confirm(); const failed = current(); assert.equal(failed.stage, "dispatch_failed");
  await service.deferStaffDispatch(router, failed.id, failed.revision);
  service = await load(); assert.equal(current().stage, "deferred"); assert.equal(current().message, "通才的能力已补充，任务未派发。");
  assert.equal(registry.agents.find(a => a.id === "generalist")!.disabledCapabilityIds?.includes("skill:weekly"), false);
  await assert.rejects(retry()); assert.equal(saves, 3);
  await propose({ ...request, name: "李明" }); await confirm(); assert.equal(current().message, "李明已上岗，任务未能派发。");
  const hire = current(); await service.deferStaffDispatch(router, hire.id, hire.revision);
  service = await load(); assert.equal(current().message, "李明已上岗，任务未派发。"); assert.ok(registry.agents.some(a => a.id === hire.agentId));
  const persisted = JSON.parse(await readFile(file, "utf8"));
  const count = cards().length;
  persisted.staffProposals.push({ stage: "saving", id: "malformed" }); await writeFile(file, JSON.stringify(persisted));
  service = await load(); assert.equal(cards().length, count); assert.equal(saves, 4);
  assert.ok(!companyRouterToolSpecs(service, router).some(t => t.name === "staff_propose"));
  assert.ok(!createCompanyRouterTools(service, router).some(t => t.name === "staff_propose"));
  assert.deepEqual(routerDirectToolNames(["staff_propose"]), ["staff_propose"]);
  // Cut power after the registry write and after the dispatch claim respectively.
  const recovering = JSON.parse(await readFile(file, "utf8"));
  recovering.staffProposals.at(-1).stage = "saving";
  recovering.staffProposals[0].stage = "dispatching";
  const total = attempts.length;
  await writeFile(file, JSON.stringify(recovering));
  service = await load();
  assert.equal(cards()[0].stage, "sent"); assert.equal(current().stage, "dispatch_failed");
  assert.equal(saves, 4); assert.equal(attempts.length, total);
  failStart = false; await retry(); assert.equal(current().stage, "sent");
  assert.equal(current().dispatchId, hire.dispatchId); assert.equal(saves, 4);
  assert.equal(registry.agents.filter(a => a.name === "李明").length, 1);
  assert.equal(service.doc.dispatches.filter(d => d.id === hire.dispatchId).length, 1);
  const queue = JSON.parse(await readFile(file, "utf8"));
  const waiting = queue.dispatches.at(-1);
  waiting.status = "queued"; waiting.turns = 0; waiting.workerPending = true;
  started.delete(waiting.id); attempts.pop();
  await writeFile(file, JSON.stringify(queue)); service = await load();
  assert.equal(attempts.length, total + 1); assert.equal(attempts.at(-1), hire.dispatchId);
  assert.equal(current().stage, "sent"); assert.equal(saves, 4);
  // Simulate a cold process without in-memory turns. Existing deliveries must not be sent again.
  started.clear(); started.add(router);
  service = await load(); assert.equal(attempts.length, total + 1); assert.equal(saves, 4);
  const dir = file + "-failure";
  await mkdir(dir);
  const failing = new CompanyStore(dir + "/record.json"); await failing.load();
  let notified = false; failing.subscribe(() => { notified = true; });
  await rename(dir, dir + "-backup"); await writeFile(dir, "not a directory");
  await assert.rejects(failing.mutate(doc => ({ ...doc, staffProposals: [hire] })));
  assert.equal(notified, false); assert.equal(failing.snapshot().staffProposals, undefined);
  console.log("PASS recovery at registry/dispatch boundaries, queued and delivered tasks, failed atomic save never displays success");
  const ctx = { agentId: "sol", companyRole: "router", settings: { agentRegistry: registry }, access: { permission: "workspace-write", mode: "agent" } } as AgentCapabilityContext;
  assert.equal(checkAgentTool(ctx, "staff_propose").allowed, true);
  for (const limited of [{ ...ctx, companyRole: "worker" as const }, { ...ctx, agentId: "generalist" },
    { ...ctx, access: { ...ctx.access!, mode: "plan" as const } }, { ...ctx, access: { ...ctx.access!, permission: "read-only" as const } }]) {
    assert.equal(checkAgentTool(limited, "staff_propose").allowed, false);
  }
  console.log("PASS generalist, saved hire and upgrade retained after defer, immutable results, desktop-only access, malformed and legacy data");
}
