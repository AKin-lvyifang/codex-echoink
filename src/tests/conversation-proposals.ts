import assert from "node:assert/strict";
import { defaultAgentRegistry, normalizeAgentRegistry } from "../agents/registry";
import { CompanyService, type CompanyHost } from "../company/service";
import { CompanyStore } from "../company/store";
import type { StaffRequest } from "../company/staff-proposals";
import { PiChatUiProjector } from "../harness/pi-native/pi-chat-ui-projector";
import { AgentSettingsService, type SettingsCard } from "../plugin/agent-settings";
import { PiAgentApprovalBroker } from "../plugin/pi-agent-approval-broker";
import type { ChatMessage } from "../settings/settings";
import { ConversationProposals, type ProposalDestination, type StaffProposalView, type SettingsProposalView } from "../ui/codex-view/conversation-proposals";

export async function testConversationProposals(file: string, host: CompanyHost) {
  let registry = defaultAgentRegistry(), writable = true, saveFails = true, dispatchFails = false;
  let saves = 0, starts = 0;
  const resource = { kind: "skill" as const, name: "周报", description: "核对来源", id: "skill:weekly", aliases: ["skill:weekly"], fingerprint: "1" };
  const settings = { activeSessionId: "router", settingsLanguage: "zh-CN" };
  host.staff = {
    registry: () => registry, writable: () => writable, english: () => settings.settingsLanguage === "en",
    resources: async () => [resource], preset: () => true,
    readSaved: async id => registry.agents.find(a => a.id === id),
    save: async (agent, _before, guard) => {
      await guard();
      if (saveFails) throw Error("synthetic failure");
      saves++;
      registry = normalizeAgentRegistry({ ...registry, agents: [...registry.agents.filter(a => a.id !== agent.id), agent] });
    }
  };
  host.deviceId = () => "local";
  host.agents = () => registry.agents.map(agent => ({ ...agent, hired: true }));
  host.startTurn = async () => { starts++; if (dispatchFails) throw Error("synthetic failure"); };
  const company = new CompanyService(new CompanyStore(file), host);
  await company.initialize();
  const service = new AgentSettingsService({ settings } as never, {} as never);
  const broker = new PiAgentApprovalBroker();
  const session = { id: "router", piSessionId: "pi", bodyAuthority: "pi_session_only" as const, messages: [] as ChatMessage[] };
  const identity = { conversationId: session.id, piSessionId: "pi", toolCallId: "update", productRunId: "run" };
  const staffAnchor = { piSessionId: "pi", productRunId: "run", userEntryId: "user", toolCallId: "hire:1" };
  const user: ChatMessage = { role: "user", text: "周报", id: "pi:pi:leaf:l:entry:user", createdAt: 1, runId: "run" };
  const tool = (id: string, title = "staff_propose"): ChatMessage =>
    ({ ...user, role: "tool", id: "pi:pi:leaf:l:tool:" + encodeURIComponent(id), title, text: "" });
  const approval = tool("update", "settings_update");
  session.messages.push(user, tool("hire:1"), approval);
  const destinations: ProposalDestination[] = [];
  const abort = new AbortController();
  const plugin = { settings, companyService: company, getAgentSettings: () => service,
    onCompanyProposalsChanged: company.subscribe.bind(company),
    subscribePiAgentApproval: broker.subscribeRun.bind(broker), piAgentApprovalBinding: broker.bindingFor.bind(broker) };
  let changes = 0;
  const stages = new Set<string>();
  const source = new ConversationProposals(plugin as never, session, () => {
    changes++;
    for (const row of source.snapshot()) stages.add(row.kind === "settings" ? row.card.outcome : row.card.stage);
  }, target => destinations.push(target), abort.signal);
  const staff = () => source.snapshot().filter((v): v is StaffProposalView => v.kind !== "settings").at(-1)!;
  const request: StaffRequest = { kind: "hire", closestAgentId: "generalist", reason: "需要长期跟踪", name: "林越", position: "分析师",
    persona: "细致", positionDescription: "调研", resourceIds: [resource.id], task: { title: "周报", brief: "写本周周报", moduleId: "none" } };
  await company.proposeStaff(session.id, staffAnchor, request);
  assert.ok(stages.has("pending"));
  assert.equal(staff().messageId, session.messages[1].id);
  const displaced = staff().actions[1];
  session.messages[1].id = "pi:pi:leaf:new:tool:hire%3A1";
  assert.equal(await displaced.run(), false);
  assert.equal(staff().messageId, session.messages[1].id);
  user.id += "-other";
  assert.equal(staff(), undefined);
  user.id = "pi:pi:leaf:new:entry:user";
  user.runId = "previous"; assert.equal(staff(), undefined); user.runId = "run";
  session.messages[1].runId = "other"; assert.equal(staff(), undefined);
  session.messages[1].runId = "run";
  writable = false; assert.equal(staff().actions.length, 0); assert.equal(staff().select, undefined);
  writable = true;
  const pending = staff();
  assert.deepEqual(pending.actions.map(a => a.label), ["不同意", "同意招聘"]);
  pending.select!(resource.id, false);
  assert.deepEqual(staff().selectedIds, []);
  assert.deepEqual(await Promise.all([pending.actions[1].run(), pending.actions[1].run()]), [true, false]);
  assert.equal(staff().card.stage, "save_failed"); assert.equal(saves, 0); assert.equal(starts, 0);
  assert.equal(await pending.actions[0].run(), false);
  assert.equal(staff().actions[1].label, "重试");
  assert.match(staff().body, /请重试。$/u);
  writable = false;
  assert.equal(staff().body, "新员工未能保存，任务未派发。");
  assert.equal(staff().actions.length, 0);
  writable = true;
  saveFails = false; dispatchFails = true;
  staff().select!(resource.id, true);
  await staff().actions[1].run();
  assert.equal(staff().card.stage, "dispatch_failed"); assert.equal(staff().select, undefined);
  assert.ok(registry.agents.find(a => a.id === staff().card.agentId)?.capabilityIds?.includes(resource.id));
  assert.deepEqual(staff().actions.map(a => a.label), ["暂不派发", "重新派发"]);
  // The restored conversation renders before the workspace finishes loading the company store.
  const updates = new Set<() => void>();
  const startup = { ...plugin, companyService: null as CompanyService | null,
    onCompanyProposalsChanged(listener: () => void) { updates.add(listener); return () => updates.delete(listener); } };
  const restoredOwner = new AbortController();
  const restoredStates: string[] = [];
  const restored = new ConversationProposals(startup, session, () => {
    const view = restored.snapshot().find((v): v is StaffProposalView => v.kind === "hire");
    if (view) restoredStates.push(view.heading ?? view.actions.map(action => action.label).join("/"));
  }, () => {}, restoredOwner.signal);
  assert.deepEqual(restored.snapshot(), []);
  const closed = new ConversationProposals(startup, session, () => assert.fail("closed view refreshed"), () => {}, abort.signal);
  closed.dispose();
  startup.companyService = company;
  const publish = () => { for (const update of updates) update(); };
  const stop = company.subscribe(publish);
  publish();
  assert.deepEqual(restoredStates, ["暂不派发/重新派发"], "late service must refresh the restored turn without reopening it");
  assert.equal(updates.size, 1);
  assert.equal(starts, 1, "restoring a failed dispatch must not retry it");
  dispatchFails = false;
  const dispatch = staff().actions[1];
  await Promise.all([dispatch.run(), dispatch.run()]);
  assert.equal(saves, 1); assert.equal(starts, 2); assert.equal(staff().heading, "林越已上岗");
  assert.equal(restoredStates.at(-1), "林越已上岗");
  assert.equal(updates.size, 1);
  assert.equal(staff().actions.length, 0);
  const employeeId = staff().card.agentId!;
  const upgrade = { kind: "upgrade" as const, agentId: employeeId, closestAgentId: employeeId, reason: "需要来源", task: request.task, knowledgeInstructions: "核对发布日期" };
  const propose = async (toolCallId: string) => {
    session.messages.push(tool(toolCallId));
    await company.proposeStaff(session.id, { ...staffAnchor, toolCallId }, { ...upgrade, task: { ...request.task, brief: toolCallId } });
  };
  await propose("upgrade-a"); await staff().actions[0].run();
  assert.equal(staff().card.stage, "rejected"); assert.equal(saves, 1); assert.equal(starts, 2);
  await propose("upgrade-b"); saveFails = true;
  assert.equal(staff().actions[1].label, "同意补充"); await staff().actions[1].run();
  writable = false; settings.settingsLanguage = "en";
  assert.equal(staff().body, "The capabilities could not be saved. The task was not assigned.");
  assert.equal(staff().actions.length, 0);
  writable = true; settings.settingsLanguage = "zh-CN"; saveFails = false; dispatchFails = true;
  await staff().actions[1].run();
  assert.equal(staff().card.stage, "dispatch_failed");
  assert.deepEqual(restored.snapshot().filter(v => v.kind === "upgrade").at(-1)?.actions.map(a => a.label), ["暂不派发", "重新派发"]);
  restoredOwner.abort();
  assert.equal(updates.size, 0);
  stop();
  console.log("PASS late company service: restored hire and upgrade, one subscription, no automatic retry, close and abort release");
  await staff().actions[0].run(); assert.equal(staff().card.stage, "deferred"); assert.equal(saves, 2);
  assert.equal(registry.agents.find(a => a.id === employeeId)?.knowledgeInstructions, upgrade.knowledgeInstructions);
  assert.ok(stages.has("saving") && stages.has("dispatching"));
  console.log("PASS staff: original message, versions, double click, edited retry, dispatch only, decline, defer, read-only");

  const setting = () => source.snapshot().find((v): v is SettingsProposalView => v.kind === "settings");
  const rows = [{ key: "autoArchiveDays", name: "自动归档", before: 0, beforeText: "关闭", after: 30, afterText: "30 天" }];
  const issue = (outcome: SettingsCard["outcome"]) => {
    const card = service.card(outcome, rows);
    service.publish(identity, card);
    return broker.waitForDecision({ ...identity, settingsCard: card, requestId: outcome, preview: "preview", target: "EchoInk" });
  };
  const first = issue("review"), oldAction = setting()!.actions[1];
  assert.equal(oldAction.run(), true); assert.equal(await first, true);
  rows[0].before = 7; rows[0].beforeText = "7 天";
  const changed = issue("changed");
  assert.equal(oldAction.run(), false);
  assert.equal(setting()!.card.rows[0].before, 7);
  settings.activeSessionId = "elsewhere"; assert.equal(source.snapshot().length, 0);
  settings.activeSessionId = session.id;
  assert.equal(setting()!.actions[0].run(), true); assert.equal(await changed, false);
  service.publish(identity, service.card("saving", rows));
  assert.equal(setting()!.progress, "保存中"); assert.equal(setting()!.actions.length, 0);
  const retry = issue("not_saved"), approve = setting()!.actions[1];
  assert.equal(approve.label, "重试"); assert.equal(approve.run(), true); assert.equal(approve.run(), false); assert.equal(await retry, true);
  assert.ok(stages.has("changed") && stages.has("not_saved"));
  service.publish(identity, service.card("saved", rows));
  assert.equal(setting(), undefined, "wait for the validated tool message");
  settings.settingsLanguage = "en";
  const restore = (card: SettingsCard) => {
    const entries = [{ id: "cold", type: "message", parentId: null, timestamp: new Date(1).toISOString(),
      message: { role: "toolResult", toolName: "settings_update", toolCallId: "update", isError: card.state === "fail", timestamp: 1,
        details: { ...card, source: "echoink-settings" }, content: [{ type: "text", text: "untrusted" }] } }];
    session.messages = new PiChatUiProjector().projectSessionBranch({ ...identity, activeLeafId: "cold", entries, runState: "completed",
      runIdentities: [{ productRunId: "run", userEntryId: "user", toolCallIds: ["update"] }] }).messages;
    return setting()!;
  };
  for (const outcome of ["saved", "cancelled", "unchanged"] as const) {
    const card = service.card(outcome, outcome === "unchanged" ? [{ ...rows[0], before: 30, beforeText: "30 天" }] : rows);
    const result = restore(card);
    assert.equal(result.historical, true); assert.equal(result.actions.length, 0);
    assert.equal(result.heading || result.body, card.message);
  }
  assert.equal(restore(service.card("not_saved", rows)).body, "Settings could not be saved. The original values are unchanged.");
  assert.equal(setting()!.actions.length, 0);
  const unknown = restore(service.card("unverified", rows));
  assert.equal(unknown.body, "Could not verify the saved values. Open Settings to check.");
  assert.deepEqual(unknown.actions.map(a => a.label), ["Go to settings"]);
  unknown.actions[0].run();
  assert.deepEqual(destinations.splice(0), ["autoArchive"]);
  const partial = restore(service.card("partial", [{ ...rows[0], issue: "Check Settings.", destination: "general" }]));
  assert.equal(partial.card.rows[0].issue, "Check Settings."); assert.equal(partial.actions.length, 1);
  partial.actions[0].run();
  for (const destination of ["models", "sync", "employeeApproval"] as const) {
    const receipt = restore({ ...service.card("denied", []), destination });
    assert.equal(receipt.title, ""); assert.equal(receipt.actions[0].label, "Go to settings");
    receipt.actions[0].run();
  }
  assert.deepEqual(destinations, ["general", "models", "sync", "employeeApproval"]);
  const detached = setting()!.actions[0], count = changes;
  abort.abort(); service.publish(identity, service.card("saving", rows));
  assert.equal(detached.run(), false); assert.equal(changes, count);
  assert.deepEqual(source.snapshot(), []);
  console.log("PASS settings: real broker, changed ticket, retry, busy, read-only cold receipts, destinations and disposal");
}
