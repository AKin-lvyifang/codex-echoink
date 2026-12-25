import assert from "node:assert/strict";
import { PiChatUiProjector, type PiChatUiToolProductProjectionInput } from "../harness/pi-native/pi-chat-ui-projector";
import type { AgentSettingsService, SettingsCard } from "../plugin/agent-settings";

export interface SettingsExample {
  toolName: string;
  toolCallId: string;
  args: unknown;
  details: unknown;
  card: SettingsCard;
}
const session = { piSessionId: "pi", activeLeafId: "leaf", productRunId: "run", conversationId: "worker" };
function project(example: SettingsExample, privacySafe: boolean, product: PiChatUiToolProductProjectionInput = {}) {
  const { toolName, toolCallId, args, details, card } = example;
  const base = { ...session, toolName, toolCallId, privacySafe };
  const result = { details, content: [{ type: "text", text: JSON.stringify(card) }], isError: card.state === "fail" };
  const projector = new PiChatUiProjector();
  const start = projector.projectRuntimeEvent({ current: projector.createEmpty(session),
    event: { ...base, type: "tool_execution_start", args, occurredAt: 1 } });
  const live = projector.projectRuntimeEvent({ current: start, ...product,
    event: { ...base, type: "tool_execution_end", occurredAt: 2, result, isError: result.isError } });
  const call = { id: "call", type: "message", parentId: null, timestamp: new Date(1).toISOString(),
    message: { role: "assistant", content: [{ type: "toolCall", name: toolName, id: toolCallId, arguments: args }], timestamp: 1 } };
  const entries = [call, { id: "leaf", type: "message", parentId: "call", timestamp: new Date(2).toISOString(),
    message: { role: "toolResult", toolName, toolCallId, timestamp: 2, ...result } }];
  const branch = { ...session, ...product, runIdentities: [{ productRunId: session.productRunId, userEntryId: "user", toolCallIds: [toolCallId],
    ...(privacySafe ? { knowledgeWorkflow: "normal_read" as const } : {}) }] };
  const reopened = new PiChatUiProjector().projectSessionBranch({ ...branch, entries: JSON.parse(JSON.stringify(entries)), runState: "completed" });
  return { live: live.messages[0], cold: reopened.messages[0], start: start.messages[0], call, branch };
}

export function verifySettingsHistory(samples: SettingsExample[], product: PiChatUiToolProductProjectionInput, read: ReturnType<AgentSettingsService["read"]>) {
  const missing: string[] = [];
  const covered = new Set<string>();
  for (const example of samples) {
    const { card, toolName } = example;
    const { retryable: _liveOnly, ...expected } = card;
    for (const privacySafe of [false, true]) {
      const { live, cold, start } = project(example, privacySafe, product);
      const key = [toolName, card.outcome, card.destination].filter(Boolean).join("/");
      if (!covered.has(key)) console.log(key, "live", live.settingsCard?.outcome ?? "missing", "reopened", cold.settingsCard?.outcome ?? "missing",
        "destination", cold.settingsCard?.destination ?? "-", "row issues", cold.settingsCard?.rows.filter(r => r.issue).length ?? 0);
      covered.add(key);
      if (!cold.settingsCard || !live.settingsCard) { missing.push(key); continue; }
      assert.deepEqual(live.settingsCard, expected, key);
      assert.deepEqual(cold.settingsCard, expected, key);
      assert.equal(cold.text, card.message);
      assert.equal(cold.processOutput, card.message);
      assert.equal(start.settingsCard, undefined);
      assert.doesNotMatch(JSON.stringify([start, live, cold]), /never-return-this/u);
    }
  }
  assert.deepEqual([...new Set(missing)], []);
  for (const destination of ["models", "sync", "employeeApproval"]) for (const name of ["settings_read", "settings_update"]) {
    assert.ok(covered.has(name + "/denied/" + destination));
  }
  for (const outcome of ["denied", "cancelled", "unchanged", "not_saved", "saved", "partial", "unverified"]) {
    assert.ok(samples.some(sample => sample.card.outcome === outcome), outcome);
  }
  const denied = samples.find(s => s.card.destination === "models" && s.toolName === "settings_update")!;
  const publicCard = { ...denied.card, source: "echoink-settings" };
  const saved = samples.find(s => s.card.outcome === "saved")!;
  const row = saved.card.rows[0];
  const query = { ...saved, toolName: "settings_read", details: { source: "echoink-settings", settings: read } };
  const ordinary = project(query, false);
  for (const message of [ordinary.live, ordinary.cold]) {
    assert.equal(message.settingsCard, undefined);
    assert.deepEqual(JSON.parse(message.processOutput!), { settings: read });
  }
  const protectedRead = project({ ...query, details: { ...query.details, settings: [{ ...read[0], key: "apiKey", value: "never-return-this" }] } }, false);
  assert.doesNotMatch(JSON.stringify([protectedRead.live, protectedRead.cold]), /never-return-this/u);
  for (const invalid of [undefined, { ...publicCard, source: "other" }, { ...publicCard, state: "ok" }, { ...publicCard, outcome: "other" },
    { ...publicCard, message: 42 }, { ...publicCard, message: " " }, { ...publicCard, destination: "/private/path" },
    { ...publicCard, rows: null }, { ...publicCard, rows: [null] }, { ...publicCard, value: "never-return-this" }, { ...publicCard, saved: true },
    { ...publicCard, retryable: true }, { ...publicCard, effective: true }, { ...publicCard, message: "x".repeat(513) },
    { ...publicCard, outcome: "review", state: "pending" }, { ...publicCard, outcome: "saving", state: "busy" },
    { ...publicCard, outcome: "changed", state: "pending" }]) {
    const { live, cold } = project({ ...denied, details: invalid }, false);
    for (const message of [live, cold]) {
      assert.equal(message.settingsCard, undefined);
      assert.match(message.text, /记录未保留可展示的具体原因/u);
      assert.doesNotMatch(JSON.stringify(message), /never-return-this/u);
    }
  }
  for (const invalid of [{ ...row, key: "apiKey", after: "never-return-this" }, { ...row, before: {} }, { ...row, after: 999 },
    { ...row, beforeText: false }, { ...row, destination: "other" }, { ...row, issue: 42 }, { ...row, extra: "never-return-this" }]) {
    const { live, cold } = project({ ...saved, details: { ...saved.card, source: "echoink-settings", rows: [invalid] } }, false);
    assert.equal(cold.settingsCard, undefined); assert.equal(live.settingsCard, undefined);
    assert.doesNotMatch(JSON.stringify([live, cold]), /never-return-this/u);
  }
  assert.equal(project({ ...denied, toolName: "note_read" }, false).cold.settingsCard, undefined);
  assert.equal(project({ ...saved, toolName: "settings_read" }, false).cold.settingsCard, undefined);
  const { call, branch } = project(denied, false);
  const [pending] = new PiChatUiProjector().projectSessionBranch({ ...branch, runState: "interrupted", entries: [call],
    approvals: [{ ...session, toolCallId: denied.toolCallId, status: "pending" }] }).messages;
  assert.equal(pending.approval?.status, "pending"); assert.equal(pending.settingsCard, undefined);
  assert.equal(pending.status, "cancelled"); assert.doesNotMatch(JSON.stringify(pending), /never-return-this/u);
  console.log("PASS seven receipt outcomes, both settings tools, live and cold, private projection, invalid details, no replay and protected input suppression");
}
