import assert from "node:assert/strict";
import { verifySettingsHistory, type SettingsExample } from "./agent-settings-history";
import { checkAgentTool } from "../agents/capability-policy";
import { DEFAULT_SETTINGS } from "../settings/settings";

export async function runAgentSettingsTests(root: string): Promise<void> {
  const settings = structuredClone(DEFAULT_SETTINGS);
  const access = { permission: "workspace-write", mode: "agent", memoryMode: "normal" } as const;
  const router = { settings, agentId: "sol", companyRole: "router" as const, access, resources: [], vaultRoot: root };
  for (const role of [router, { ...router, agentId: "generalist", companyRole: "worker" as const }]) {
    for (const name of ["settings_read", "settings_update"]) {
      assert.equal(checkAgentTool(role, name).reason, "allowed", name);
      for (const limited of [{ ...access, permission: "read-only" as const }, { ...access, mode: "plan" as const }]) {
        assert.equal(checkAgentTool({ ...role, access: limited }, name).reason, name === "settings_read" ? "allowed" : "read_only");
      }
    }
  }
  await verifyTools(root);
  console.log("PASS desktop settings read and write permissions for router and worker");
}

import { AgentSettingsService, parseChanges, type SettingsCard, type SettingsRow } from "../plugin/agent-settings";
import { EchoInkSettingsStore, settingsForDataSave } from "../plugin/settings-store";
import { PiAgentApprovalBroker } from "../plugin/pi-agent-approval-broker";
import { FileApprovalTicketStore, normalizeJsonValue } from "../harness/pi-native/tool-authorization";
import { FileDomainReceiptStore } from "../harness/pi-native/domain-receipt-store";
import { PiSettingsToolSecurity, createPiSettingsTools } from "../harness/pi-native/pi-settings-tools";
import { loadPiVaultToolProductState, recoverPiVaultDomainReceipts } from "../plugin/pi-vault-tool-production";
import { formatApprovalPresentation } from "../ui/codex-view/approval-presentation";
import { routerDirectToolNames } from "../harness/resource-lookup";
import { CompanyApprovalCoordinator } from "../company/approval-core";

async function verifyTools(root: string) {
  const settings = structuredClone(DEFAULT_SETTINGS);
  settings.lifestyle.finance.enabled = true;
  settings.memory.useLongTermMemory = true;
  settings.memory.dreamEnabled = false;
  settings.quickChat.enabled = false;
  settings.autoArchiveDays = 0;
  settings.todoReminders.enabled = false;
  let disk = settingsForDataSave(settings), local: unknown = null, writes = 0, pro = true, qualified = true, fail = false, deny = false;
  let notification = "granted", held = false;
  const effects: string[] = [];
  const host: any = { settings,
    app: { workspace: { containerEl: { ownerDocument: { defaultView: { getComputedStyle: () => ({ getPropertyValue: () => qualified ? "1" : "" }) } } } },
      loadLocalStorage: () => local, saveLocalStorage: (_: string, value: unknown) => { local = structuredClone(value); } },
    loadData: async () => structuredClone(disk), saveData: async (data: typeof disk) => {
      writes++; if (fail) { fail = false; throw new Error("synthetic storage failure"); }
      disk = structuredClone(data);
    },
    accountService: { checkCapability: () => pro },
    getCodexView: () => ({ companyCardAccess: () => ({ permission: deny ? "read-only" : "workspace-write", mode: "agent" }) }),
    getTodoReminderService: () => ({ status: () => ({ permission: notification, busy: false }),
      requestPermissionFromApproval: async () => undefined, applySavedSettings: () => effects.push("reminder") }),
    lifestyle: { applyFinanceEnabled: async () => { effects.push("finance"); if (held) throw new Error("init"); } },
    applyAppearanceTheme: () => effects.push("theme"), refreshLanguageSurfaces: async () => effects.push("language"),
    refreshAgentSettingsSurfaces: async (keys: string[]) => effects.push(keys.join(",")),
    getQuickChatWindowController: () => ({ registration: { ok: false } }),
    applyQuickChatSettings: () => ({ ok: false, reason: "occupied" }),
    englishDiary: { applyEnabled: () => effects.push("english") }, pdfReading: { api: { cancel: () => effects.push("pdf") } }
  };
  const store = new EchoInkSettingsStore(host), service = new AgentSettingsService(host, store);
  const identity = { vaultId: "fixture", conversationId: "worker", piSessionId: "pi", productRunId: "run" };
  const options = { storageRootPath: root, vaultId: identity.vaultId };
  const approvals = new FileApprovalTicketStore(options), receipts = new FileDomainReceiptStore(options);
  await approvals.initialize(); await receipts.initialize();
  const broker = new PiAgentApprovalBroker();
  let current = "", count = 0;
  const snapshots: SettingsCard[] = [];
  const history: SettingsExample[] = [];
  service.subscribe((_, card) => snapshots.push(card));
  const security = new PiSettingsToolSecurity({ service, approvals, receipts, broker, userId: "user", deviceId: "device",
    identity: () => identity, assertAllowed: async () => {} });
  const tools = createPiSettingsTools(security);
  const invoke = async (input: any, name = "settings_update") => {
    const event = { toolName: name, toolCallId: current = "call-" + ++count, input };
    assert.equal(await security.handleToolCall(event as never), undefined);
    await tools.find(tool => tool.name === name)!.execute(event.toolCallId, input, undefined, undefined, {} as never);
    const result = await security.handleToolResult(event as never);
    if ("outcome" in result.details) history.push({ toolName: name, toolCallId: current, args: input, details: result.details, card: snapshots.at(-1)! });
    return JSON.parse(result.content[0].text);
  };
  const change = (key: string, value: unknown) => ({ key, value });
  const update = (...changes: unknown[]) => invoke({ changes });
  const binding = () => broker.bindingFor({ ...identity, toolCallId: current });
  async function decide(yes: boolean, before?: (card: SettingsCard) => void) {
    for (let i = 0; i < 300 && !binding(); i++) await new Promise(resolve => setTimeout(resolve, 5));
    const active = binding(); assert.ok(active?.settingsCard, JSON.stringify(snapshots.at(-1)));
    assert.equal(active.humanOnly, true);
    const view = await loadPiVaultToolProductState({ ...identity, approvals, receipts });
    assert.deepEqual(view.approvals?.filter(a => a.toolCallId === current).map(a => a.status), ["pending"]);
    assert.ok(!view.receipts?.some(r => r.toolCallId === current));
    const coordinator = new CompanyApprovalCoordinator({ tickets: () => [{ key: "settings", dispatch: { id: "worker", routerConversationId: "router", permission: "workspace-write" }, binding: active }],
      canJudge: () => true, isRunning: () => false, run: () => assert.fail("assistant cannot decide"), subscribe: () => () => {}, changed() {} } as never);
    coordinator.start(); assert.equal(coordinator.isJudging("settings"), false); coordinator.dispose();
    before?.(active.settingsCard);
    assert.ok(formatApprovalPresentation(active).changes.some(row => row.value.includes("→")));
    assert.equal(active.decide(yes ? "approve" : "reject"), true);
    assert.equal(active.decide("approve"), false);
  }
  assert.deepEqual(routerDirectToolNames(["settings_read", "settings_update", "workspace_create"]), ["settings_read", "settings_update"]);
  const read = await invoke({}, "settings_read");
  assert.equal(read.settings.length, 23);
  assert.equal(read.settings.filter((f: { key: string }) => f.key.startsWith("show:")).length, 8);
  assert.doesNotMatch(JSON.stringify(read), /apiKey|password|companyApprovalMode|proxyUrl|defaultPermission/u);
  for (const [key, target] of Object.entries({ apiKey: "models", companyApprovalMode: "employeeApproval", proxyUrl: "proxy",
    defaultPermission: "composer", defaultMode: "composer", cloudSync: "sync", account: "account", knowledgeBase: "knowledge",
    diaryOrganizerEnabled: "journal", inlineAgent: "inlineAgent", useLongTermMemory: "memory", hotkey: "quickChat", weather: "weather",
    workbenchLife: "life", "show:overview": "general", "journal.enabled": "modules", "agentRegistry.agents": "general", "__proto__": "general" })) {
    const denied = await update(change("autoArchiveDays", 30), change(key, "never-return-this"));
    assert.equal(denied.destination, target, key); assert.doesNotMatch(JSON.stringify(denied), /never-return-this/u);
    assert.equal((await invoke({ keys: [key] }, "settings_read")).destination, target);
  }
  for (const args of [[change("autoArchiveDays", 5)], [change("autoOpen", "true")], [change("autoOpen", true), change("autoOpen", false)],
    [change("colorTheme", "dark")], [change("dreamRunsPerDay", 7)], [change("dreamRunsPerDay", 3)]]) {
    assert.equal((await update(...args)).state, "fail");
  }
  pro = false; assert.equal((await update(change("finance", false))).destination, "account");
  assert.equal((await update(change("colorTheme", "highlighter"))).destination, "account");
  pro = true; qualified = false; assert.equal((await update(change("colorTheme", "highlighter"))).destination, "appearance"); qualified = true;
  const archive = change("autoArchiveDays", 30);
  assert.equal((await update(change("autoArchiveDays", 0))).outcome, "unchanged");
  const cancelled = update(archive); await decide(false); assert.equal((await cancelled).message, "已取消，原设置保持不变。");
  assert.equal(writes, 0); assert.equal(settings.autoArchiveDays, 0);
  const approved = update(archive); await decide(true, card => assert.equal(card.rows[0].afterText, "30 天"));
  const archived = await approved; assert.equal(archived.effective, true, JSON.stringify(archived)); assert.equal(writes, 1);
  const batch = update(change("colorTheme", "highlighter"), change("finance", false), change("todoReminders", true));
  await decide(true, card => assert.equal(card.rows.length, 3));
  const batched = await batch; assert.equal(batched.effective, true, JSON.stringify(batched)); assert.equal(batched.message, "3 项设置已修改"); assert.equal(writes, 2);
  assert.deepEqual(effects.slice(1, 4), ["theme", "finance", "reminder"]);
  const restored = await new EchoInkSettingsStore(host).readAgentSettingsSnapshot();
  assert.deepEqual([restored.autoArchiveDays, restored.colorTheme, restored.lifestyle.finance.enabled, restored.todoReminders.enabled], [30, "highlighter", false, true]);
  console.log("PASS allowlist, forbidden batches and destinations, human-only confirmation, cancellation, one save, host refresh and cold readback");
  const stale = update(change("autoArchiveDays", 90));
  await decide(true, () => { disk.autoArchiveDays = settings.autoArchiveDays = 14; });
  await decide(false, card => { assert.equal(card.outcome, "changed"); assert.equal(card.rows[0].before, 14); });
  assert.equal((await stale).state, "no"); assert.equal(writes, 2); assert.equal(settings.autoArchiveDays, 14);
  const revoked = update(change("finance", true)); await decide(true, () => { pro = false; });
  assert.equal((await revoked).state, "fail"); assert.equal(writes, 2); pro = true;
  const locked = update(archive); await decide(true, () => { deny = true; });
  assert.equal((await locked).state, "fail"); assert.equal(writes, 2); deny = false;
  fail = true;
  const failed = update(archive); await decide(true);
  await decide(true, card => { assert.equal(card.retryable, true); assert.equal(settings.autoArchiveDays, 14); });
  assert.equal((await failed).state, "ok"); assert.equal(writes, 4);
  const retried = await loadPiVaultToolProductState({ ...identity, approvals, receipts });
  assert.deepEqual(retried.receipts?.filter(r => r.toolCallId === current).map(r => r.status), ["completed"]);
  const navOrder = [...settings.workbenchNavigation.order];
  const more = update(change("settingsLanguage", "en"), change("show:journal", false), change("autoOpenHome", true), change("autoOpen", true),
    change("dreamEnabled", true), change("dreamRunsPerDay", 6), change("selectionAsk", false), change("noteComments", false),
    change("englishDiary", false), change("pdfReading", false), change("experts", false));
  await decide(true); assert.equal((await more).state, "ok");
  assert.deepEqual(settings.workbenchNavigation.order, navOrder);
  assert.ok(settings.workbenchNavigation.hidden.includes("journal"));
  assert.ok((await store.readAgentSettingsSnapshot()).autoOpenHome);
  assert.equal(settings.memory.dreamRunsPerDay, 6);
  held = true; notification = "denied";
  const notActive = update(change("quickChat", true), change("finance", true), change("todoReminders", true));
  await decide(true); const result = await notActive;
  assert.equal(result.outcome, "partial"); assert.equal(result.saved, true); assert.equal(result.effective, false); assert.equal(result.rows.filter((row: SettingsRow) => row.issue).length, 3);
  assert.ok(result.rows.some((r: SettingsRow) => r.issue?.includes("hotkey")));
  assert.ok(result.rows.some((r: SettingsRow) => r.issue?.includes("Notifications")));
  assert.equal((await update(change("autoArchiveDays", 30))).message, "The requested settings are already in place. No changes needed.");
  console.log("PASS changed preview, revoked permission/PRO, retry with new approval, device-local startup, Dream, navigation, failed activation details");

  // A failed save normally waits on a new human ticket. Also exercise a stored
  // terminal snapshot of this state and an unverified write without replaying it.
  for (const card of [snapshots.find(item => item.outcome === "not_saved")!, service.card("unverified", archived.rows)]) {
    history.push({ toolName: "settings_update", toolCallId: "fixture-" + card.outcome, args: { changes: [archive] }, card,
      details: { source: "echoink-settings", ...card } });
  }
  const beforeProjection = writes;
  verifySettingsHistory(history, await loadPiVaultToolProductState({ ...identity, approvals, receipts }), read.settings);
  assert.equal(writes, beforeProjection); assert.equal(binding(), null);

  const old = { ...identity, productRunId: "recovery", userId: "user", deviceId: "device", toolId: "settings_update" as const,
    toolVersion: "settings-v1", policyVersion: "settings-v1", resolvedTarget: "EchoInk", preview: "settings" };
  for (const [index, value] of [30, 7].entries()) {
    const changes = parseChanges([change("autoArchiveDays", value)]);
    const contract = { ...old, toolCallId: "crash-" + index, normalizedArguments: normalizeJsonValue({ changes }), targetVersion: normalizeJsonValue({ changes }) };
    const ticket = await approvals.issue({ ...contract, issuedAt: Date.now(), expiresAt: Date.now() + 300000 });
    const confirmation = await approvals.consume({ ticketId: ticket.ticketId, operationIdentity: ticket.operationIdentity, contract });
    await receipts.beginAuthorizedOperation(confirmation); await receipts.markEffectStarted(confirmation.operationIdentity);
  }
  const countBefore = writes;
  await recoverPiVaultDomainReceipts({ receipts, agentSettings: service, domainService: {} as never });
  const recovered = await receipts.listUiViews({ productRunId: "recovery" });
  assert.deepEqual(recovered.map(item => item.receipt?.status).sort(), ["completed", "uncertain"]);
  assert.equal(writes, countBefore); broker.dispose();
  console.log("PASS interrupted settings operations verified by reading only, no replay");
}
