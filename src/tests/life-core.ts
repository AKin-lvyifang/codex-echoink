import assert from "node:assert/strict";
import { normalizeLifeSettings } from "../home/life/settings";
import { mergeLifeSettings } from "../home/life/sync";
import { diaryLifeEvidence } from "../diary-organizer/life-extraction";

import { FakeSyncVault } from "./sync-fake-vault";
import { lifeDay } from "../home/life/day";
import { desktopLifeService, recordDesktopTurn } from "../plugin/life-service";
import { mobileLifeService } from "../mobile/life-service";
import { ensureMobileXiaoecho, loadMobileSettings } from "../mobile/settings";
import { LifeDeviceMirror } from "../home/life/sync";
import { deviceDir } from "../sync/types";
import { piProjectedEntryMessageId } from "../harness/pi-native/pi-chat-ui-projector";
import { sha256Hex } from "../utils/sha256";
import { readDiaryOrganizerState } from "../diary-organizer/state";
import { analysisText } from "../home/life/conversations";
import { mergeInsights, localInsights, journalSignals } from "../home/life/insights";
import { financeMonthTotals } from "../lifestyle/finance-monthly";

const now = () => new Date(2026, 5, 15, 12);
const at = now().getTime(), date = "2026-06-15", prior = "2026-06-14";
const off = () => () => {};
class Vault extends FakeSyncVault {
  async rename(from: string, to: string) {
    if (this.files.has(to)) throw new Error("exists");
    this.files.set(to, await this.read(from)); this.files.delete(from);
  }
}
function fixture(adapter: Vault, device: string) {
  const settings = loadMobileSettings({ workbenchLife: { retirementAge: 65 }, lifestyle: { finance: { enabled: true } } });
  const todo = (dueDate: string, done = false) => ({ id: dueDate, title: "pay", dueDate, done });
  const records = [todo(""), todo("2026-07-01"), todo(date), todo("2026-06-22"), todo("2026-12-31"),
    todo(prior), todo("2026-06-10", true), todo("2026-06-21", true)];
  const actions: unknown[][] = [];
  let version = "one";
  const todos = { subscribe: off, async readOnlySnapshot() { return { records, warnings: [], sourcePath: "tasks.md", contentVersion: version }; },
    async toggleDone(row, done, expected, path) {
      assert.equal(expected, version); assert.equal(path, "tasks.md");
      records.find(entry => entry.id === row.id)!.done = done; actions.push([row.id, done]); version = "two";
    },
    async updateTodo(row, patch, expected, path) {
      assert.equal(expected, version); assert.equal(path, "tasks.md");
      Object.assign(records.find(entry => entry.id === row.id)!, patch); actions.push([row.id, patch.dueDate]); version = "three";
    } };
  const stats = { reads: 0, cache: 0, projections: 0, pro: false, account: 1, held: undefined as Promise<void> | undefined };
  const memberListeners = new Set<() => void>();
  const accountService = { checkInSession: () => stats.account, checkCapability: () => stats.pro,
    subscribe: fn => { memberListeners.add(fn); return () => memberListeners.delete(fn); } };
  const entry = (day: string, amountCents: number, kind = "expense") => ({ id: day, date: day, currency: "CNY", status: "completed", amountCents, category: "餐饮", kind });
  const entries = [entry("2026-01-01", 500), entry("2026-02-01", 1000), entry("2026-03-01", 1500), entry("2026-04-01", 2000),
    entry("2026-05-01", 2500), entry("2026-06-11", 5000), entry("2026-06-12", 300, "refund"), entry(date, 3000),
    entry("2026-06-16", 7000), { ...entry(date, 9000), status: "pending" }, { ...entry(date, 20000), currency: "USD" }];
  const lifestyle = { finance: { subscribeEntries: off, ledger: { async readSnapshots() { stats.reads++; await stats.held; return entries.map(entry => ({ entry })); }, issues: () => [] } },
    store: { subscribe: off, async readFresh() { stats.cache++; return { budgets: [{ month: "2026-05", totalCents: 5000, allocations: {} }],
      financeDefaultBudget: { totalCents: 10000, allocations: {} } }; } } };
  const app = { vault: { adapter, getMarkdownFiles: () => [], getRoot: () => ({ children: [] }), getAbstractFileByPath: () => null,
    getFileByPath: () => true }, internalPlugins: { plugins: { "daily-notes": { enabled: true, instance: { options: { folder: "" } } } } } };
  const homeActivity = { subscribe: off, snapshot: () => ({ startedAt: new Date(2025, 0, 1).getTime(), events: [], error: "",
    touches: device === "phone" ? [{ date, hour: 2, at: new Date(2026, 5, 15, 2, 35).getTime(), path: "secret.md" }] : [] }) };
  const quote = "今天很焦虑，昨晚没睡好";
  const desktopMessages = new Map<string, unknown[]>();
  const mobileTasks: any[] = [];
  const plugin: any = { app, settings, homeActivity, syncDeviceId: device, accountService, lifestyle, getTodoStore: () => todos,
    diaryOrganizer: { engine: { getLifeEvidence: () => [{ id: "doc", path: "secret.md", date, updatedAt: at,
      life: diaryLifeEvidence({ mood: { kind: "anxious", quote }, body: [{ kind: "sleep", quality: "poor", quote }] }, quote) }] } },
    readPiConversationCatalogEntry: async () => ({ status: "active" }),
    readPiConversationProjection: async id => { stats.projections++; return { messages: desktopMessages.get(id) ?? [] }; },
    store: { instanceId: device, lifeSessions: () => mobileTasks, getSession: id => mobileTasks.find(t => t.id === id) },
    services: { directory: "plugin/mobile", homeActivity, lifestyle, getTodoStore: () => todos } };
  plugin.settings.sessions = []; plugin.settings.diaryOrganizerEnabled = true;
  const catalog: any[] = [], runs: any[] = [];
  const create = () => device === "pc" ? desktopLifeService(plugin, device, "plugin", async () => ({
    listConversations: async () => catalog, productRuns: { listReadOnly: async () => runs }
  } as never), now) : mobileLifeService(plugin, now);
  const service = plugin.life = create();
  return { plugin, stats, service, create, settings, desktopMessages, mobileTasks, catalog, runs, records, entries, actions,
    accountChanged: () => memberListeners.forEach(fn => fn()) };
}
async function settled(port: ReturnType<typeof mobileLifeService>) {
  for (let i = 0; i < 100; i++) {
    const data = await port.read();
    if (data.state !== "loading" && data.finance.state !== "loading") { assert.equal(data.state, "ready"); return data; }
    await new Promise(resolve => setTimeout(resolve, 3));
  }
  throw new Error("Life snapshot never completed");
}
function desktopMessage(ref: string, text: string, createdAt = at) {
  return { id: piProjectedEntryMessageId("pi", null, ref), role: "user", text, createdAt, runId: "run-" + ref };
}
function mobileTask(id: string, text: string, startedAt = at) {
  const user = { role: "user", content: [{ type: "text", text }], timestamp: startedAt };
  return { id, messages: [user], runs: [{ id: "turn-" + id, startedAt, userMessageIndex: 0, userMessageDigest: sha256Hex(JSON.stringify(user)) }] };
}
async function paired() {
  const fs = new Vault(), pc = fixture(fs, "pc"), phone = fixture(fs, "phone");
  for (const f of [pc, phone]) {
    await f.service.start(); await f.service.flush();
    assert.equal((await f.service.read()).state, "loading");
    const initial = await settled(f.service);
    assert.equal(initial.settings.retirementAge, null);
    assert.equal(initial.finance.state, "locked"); assert.equal(initial.watch.state, "locked");
    assert.deepEqual([f.stats.reads, f.stats.cache, f.stats.projections], [0, 0, 0]);
    assert.equal(initial.autoDiary.state, "off"); assert.deepEqual(initial.conclusions, []);
    assert.deepEqual(initial.upcomingTodos.map(item => item.dueDate), [prior, date, "2026-06-22"]);
    assert.equal(initial.upcomingTodos[0].overdue, true);
    assert.equal(initial.footprint.completionRate, 33);
    await f.service.completeTodo(initial.upcomingTodos[0]);
    await f.service.rescheduleTodo((await settled(f.service)).upcomingTodos[0], "2026-06-18");
    assert.deepEqual(f.actions, [[prior, true], [date, "2026-06-18"]]);
    assert.equal((await settled(f.service)).footprint.completionRate, 100);
  }
  const extra = "秘".repeat(2001);
  const texts = ["我写的", extra, "伪附件"];
  pc.desktopMessages.set("root", texts.map((text, i) => desktopMessage(String(i), text)));
  for (let i = 0; i < 10; i++) recordDesktopTurn(pc.plugin, { sessionId: "root", piUserEntryId: String(i),
    createdAt: at, composerTextSnapshot: texts[i] ?? "继续", text: texts[i] ?? "继续", turnOptions: {}, attachments: i === 2 ? [{}] : [] } as never);
  for (const options of [{ turnOptions: { companyProgrammatic: true } }, { turnOptions: { companyApprovalKey: "ticket" } }, { maintenanceScope: { mode: "batch" } }]) {
    recordDesktopTurn(pc.plugin, { sessionId: "background", piUserEntryId: "job", createdAt: at, composerTextSnapshot: "后台", text: "后台", turnOptions: {}, attachments: [], ...options } as never);
  }
  const task = mobileTask("continued", "旧内容");
  const next = mobileTask("next", "继续聊");
  task.messages.push(...next.messages); task.runs.push({ ...next.runs[0], userMessageIndex: 1 });
  phone.mobileTasks.push(task);
  phone.service.accept({ conversationId: "continued", entryId: "turn-continued", text: "旧内容", at, prefillSource: "sync-fork:pc:root" });
  phone.service.accept({ conversationId: "continued", entryId: "turn-next", text: "继续聊", at, forkOf: "pc:root" });
  phone.service.accept({ conversationId: "auto", entryId: "auto", text: "自动", at, automatic: true });
  pc.service.accept({ conversationId: "old", entryId: "old", text: "历史", at: new Date(2025, 11, 30, 11).getTime() });
  await pc.service.flush(); await phone.service.flush(); pc.service.schedule(); await pc.service.flush();
  for (const f of [pc, phone]) {
    const d = await settled(f.service);
    assert.equal(d.footprint.days.length, 1); assert.equal(d.footprint.days[0].conversations, 1);
    assert.equal(d.footprint.recordedDays, 2);
    assert.equal(d.days.find(day => day.day === date)?.mood, "anxious");
    const night = d.days.find(day => day.day === prior)!;
    assert.deepEqual(night.sleep, { night: prior, quality: "poor" });
    assert.equal(night.lastWritingMinute, 26 * 60 + 35);
    assert.equal(night.writingHours?.[2], 1);
    assert.equal(f.stats.projections, 0);
    assert.equal((await f.service.materials(date, new Set())).map(m => m.text).join(), f === pc ? "我写的," + extra.slice(0, 2000) : "继续聊");
    assert.deepEqual(await f.service.materials(date, new Set(["root"])), []);
    const bytes = await fs.read(deviceDir(f === pc ? "pc" : "phone") + "/life-insights.json");
    assert.doesNotMatch(bytes, /伪附件|旧内容|我写的|secret|turn-continued|继续聊|秘|后台/);
    if (f === pc) assert.match(bytes, /今天很焦虑，昨晚没睡好/);
    assert.equal([...fs.files.keys()].some(path => path.includes("/conversations/")), false);
    await financeChecks(f);
  }
  assert.doesNotMatch([...fs.files.values()].join(""), /我写的|旧内容|继续聊|伪附件|秘/);
  await pc.service.dispose(); await phone.service.dispose();
  const reloaded = pc.create(); await reloaded.start(); await reloaded.flush();
  assert.equal((await settled(reloaded)).footprint.days[0].conversations, 1);
  assert.equal((await reloaded.materials(date, new Set()))[0].text, "我写的");
  await reloaded.dispose();
}
async function financeChecks(f: ReturnType<typeof fixture>) {
  const { service, stats, settings, entries } = f;
  let changed = 0;
  const release = service.subscribe(() => { changed++; });
  stats.pro = true; settings.lifestyle.finance.enabled = false; f.accountChanged();
  assert.equal((await service.read()).finance.state, "disabled");
  assert.equal(stats.reads, 0);
  settings.lifestyle.finance.enabled = true;
  for (const [mode, amount] of [["today", 3000], ["month", 4700], ["latest", 2500]] as const) {
    f.accountChanged();
    const item = (await settled(service)).finance;
    assert.equal(item.state, "ready");
    if (item.state !== "ready") throw new Error(mode);
    const data = item.data;
    assert.equal(data.mode, mode); assert.equal(data.amountCents, amount);
    assert.equal(data.months.length, 6);
    const ledger = financeMonthTotals(entries, data.months.map(m => m.month), date);
    assert.deepEqual(data.months.map(m => m.cents), ledger.map(m => m.spentCents));
    assert.equal(data.previousFiveAverageCents, mode === "latest" ? 1000 : 1500);
    assert.equal(data.budgetCents, mode === "latest" ? 5000 : 10000);
    assert.equal(data.categories[0].share, 1);
    if (mode === "today") entries.splice(7, 1);
    if (mode === "month") entries.splice(5, 2);
  }
  let finish!: () => void;
  stats.held = new Promise(resolve => { finish = resolve; });
  const before = stats.reads;
  f.accountChanged(); assert.equal((await service.read()).finance.state, "loading");
  for (let i = 0; i < 100 && stats.reads === before; i++) await new Promise(resolve => setTimeout(resolve, 2));
  assert.equal(stats.reads, before + 1);
  stats.pro = false; stats.account++; f.accountChanged(); finish();
  await new Promise(resolve => setTimeout(resolve, 5));
  assert.equal((await service.read()).finance.state, "locked");
  assert.ok(changed > 0); release();
}

async function historyAndMirrors() {
  const fs = new Vault(), pc = fixture(fs, "pc"), phone = fixture(fs, "phone");
  const legacy = { ...normalizeLifeSettings(), retirementAge: 65, birthDate: "1980-05-30",
    days: [{ id: "birthday", name: "生日", date: "1980-05-30", annually: true, updatedAt: 1 }] };
  await fs.write(deviceDir("old") + "/life.json", JSON.stringify({ schema: "echoink-life-v1", deviceId: "old", state: legacy }));
  for (const f of [pc, phone]) {
    const mirror = new LifeDeviceMirror(fs, f.plugin.syncDeviceId, () => f.settings.workbenchLife, async update => {
      f.settings.workbenchLife = update(f.settings.workbenchLife);
    }, () => assert.fail());
    await mirror.refresh();
    assert.equal(f.settings.workbenchLife.retirementAge, null);
    assert.equal(f.settings.workbenchLife.birthDate, legacy.birthDate);
    assert.deepEqual(f.settings.workbenchLife.days, legacy.days);
    mirror.dispose();
  }
  const timestamp = new Date(2026, 5, 15, 3, 59).getTime();
  pc.catalog.push({ conversationId: "historical", piSessionId: "pi", companyRole: "router", taskStatus: "completed" });
  pc.desktopMessages.set("historical", [desktopMessage("past", "历史主动", timestamp),
    desktopMessage("auto", "〔员工操作审批〕内部通知", at), desktopMessage("seed", "复制的历史", at)]);
  for (const id of ["past", "auto"]) pc.runs.push({ conversationId: "historical", piSessionId: "pi", userEntryId: id, productRunId: "run-" + id });
  const child = mobileTask("child", "用户", timestamp);
  const automatic = mobileTask("job", "场外任务");
  automatic.runs[0].companyProgrammatic = true;
  phone.mobileTasks.push({ ...child, syncForkOf: "pc:historical" }, automatic, { id: "unknown", messages: [{ role: "user" }] });
  for (const f of [pc, phone]) { await f.service.start(); await f.service.flush(); }
  pc.service.schedule(); await pc.service.flush();
  for (const f of [pc, phone]) {
    const data = await settled(f.service);
    assert.equal(data.footprint.partial, true);
    assert.deepEqual(data.footprint.days.map(day => [day.date, day.conversations]), [[prior, 1]]);
    assert.deepEqual(await f.service.materials(prior, new Set()), []);
    assert.equal(data.settings.birthDate, legacy.birthDate);
    await f.service.dispose();
  }
  const offline = fixture(fs, "solo");
  offline.settings.syncMirrorEnabled = false;
  await offline.service.start();
  offline.service.accept({ conversationId: "alone", entryId: "m", at, text: "独立" });
  await offline.service.flush();
  assert.equal((await settled(offline.service)).footprint.recordedDays, 1);
  assert.equal(await fs.exists(deviceDir("solo") + "/life-insights.json"), false);
  await offline.service.dispose();
}

function dailyFacts() {
  assert.equal(lifeDay(new Date(2026, 0, 1, 3, 59)), "2025-12-31");
  assert.equal(lifeDay(new Date(2026, 0, 1, 4)), "2026-01-01");
  assert.equal(lifeDay(new Date(2026, 2, 9, 0, 30)), "2026-03-08");
  const quote = "昨晚熬夜";
  const saved = { mood: { kind: "joy", quote, corrected: true }, body: [
    { kind: "sleep", hours: 6.5, quote: "睡了6.5小时" }, { kind: "weight", kg: 60, quote: "60公斤" }, { kind: "exercise", activity: "跑步", quote: "我跑步了" }] };
  const oldState = readDiaryOrganizerState({ version: 1, items: [], documents: [{ id: "abc", date, path: "daily", fingerprint: "fp", life: saved }] });
  assert.deepEqual(oldState.documents[0].life, saved);
  for (const kind of ["joy", "focus", "calm", "tired", "anxious", "low", "irritated"]) {
    assert.equal(diaryLifeEvidence({ mood: { kind, quote } }, quote).mood?.kind, kind);
  }
  const signal = diaryLifeEvidence({ body: [{ kind: "sleep", quality: "late", quote }, { kind: "sleep", hours: 0, quote: "零" }] }, quote);
  assert.equal(signal.body.length, 1);
  const local = localInsights([], false,
    journalSignals([{ id: "doc", date, life: signal, updatedAt: at }]), []);
  const remote = localInsights([], false, [
    { sourceDay: date, day: date, source: "chat", corrected: false, id: "auto", updatedAt: at + 1, mood: "calm" },
    { sourceDay: date, day: date, source: "journal", corrected: false, id: "manual", updatedAt: at, mood: "focus" }
  ], []);
  const merged = mergeInsights(local, [remote]);
  assert.deepEqual(merged.days[0].sleep, { night: prior, quality: "late" });
  assert.equal(merged.days[1].mood, "focus");
  local.signals.push({ sourceDay: date, day: date, source: "chat", corrected: true, id: "fix", updatedAt: at - 1, mood: "tired" });
  assert.equal(mergeInsights(local, [remote]).days[1].mood, "tired");
}

async function coldAndWarm() {
  for (const device of ["pc", "phone"]) {
    const fs = new Vault(), f = fixture(fs, device);
    let scans = 0;
    f.plugin.app.vault.getMarkdownFiles = () => { scans++; return []; };
    // Starting and opening a dashboard must not synchronously traverse transcripts or a log of note events.
    const events = Array.from({ length: 20_000 }, (_, i) => ({ path: String(i), date: prior, kind: "modified", at }));
    const original = f.plugin.homeActivity.snapshot;
    f.plugin.homeActivity.snapshot = () => ({ ...original(), events });
    const started = performance.now(), pending = f.service.start();
    const cold = await f.service.read();
    const time = performance.now() - started;
    assert.equal(cold.state, "loading"); assert.equal(scans, 0); assert.equal(f.stats.projections, 0);
    await pending;
    for (let i = 0; i < 10_000; i++) {
      f.service.accept({ conversationId: "id-" + (i % 1000), entryId: String(i), text: "消息", at });
    }
    const delays: number[] = [];
    let sample = performance.now();
    const timer = setInterval(() => { const t = performance.now(); delays.push(t - sample); sample = t; }, 1);
    await f.service.flush();
    const snapshot = await settled(f.service);
    clearInterval(timer);
    delays.push(performance.now() - sample);
    assert.equal(snapshot.footprint.days.find(day => day.date === date)?.conversations, 1000);
    assert.equal(snapshot.footprint.days.find(day => day.date === prior)?.notes, events.length);
    const initialScans = scans;
    const warm = performance.now();
    for (let i = 0; i < 100; i++) assert.equal((await f.service.read()).footprint, snapshot.footprint);
    const elapsed = performance.now() - warm;
    assert.equal(scans, initialScans); assert.equal(f.stats.projections, 0);
    assert.equal(f.stats.reads, 0);
    const writes = fs.writes.length;
    f.service.schedule(); await f.service.flush();
    assert.equal(fs.writes.length, writes, "unchanged activity must not rewrite either index");
    console.log(device, "cold read ms", time.toFixed(2), "100 cached reads ms", elapsed.toFixed(2), "max timer gap ms", Math.max(...delays).toFixed(2), "no extra scans");
    await f.service.dispose();
  }
}

async function mobileProfile() {
  const fs = new Vault(), pc = fixture(fs, "pc"), phone = fixture(fs, "phone");
  const month = "2026-06";
  pc.plugin.settings.diaryPersona = { results: { [month]: { month, type: "ESTJ", name: "测试人格", summary: "六月", keywords: [],
    entries: 10, generatedAt: at, model: "demo", dims: [..."ESTJ"].map(letter => ({ letter, percent: 60, quotes: [] })) } }, seen: [] };
  const mirror = phone.plugin.lifeProfile = new LifeDeviceMirror(fs, "phone", () => phone.settings.workbenchLife,
    async update => { phone.settings.workbenchLife = update(phone.settings.workbenchLife); }, () => assert.fail());
  phone.plugin.saveSettings = async () => {};
  try {
    await pc.service.start(); await pc.service.flush(); await phone.service.start(); await phone.service.flush();
    const state = await settled(phone.service);
    assert.equal(state.diaryPersona?.results[month].name, "测试人格");
    assert.equal(state.slices?.["english-diary"].state, "locked");
    assert.equal(state.slices?.memory.state, "empty"); assert.equal(state.slices?.["knowledge-base"].state, "empty");
    phone.stats.pro = true; phone.settings.englishDiary.enabled = true;
    phone.plugin.workbench = { cachedPendingRawCount: () => 3 };
    const slices = (await phone.service.read()).slices!;
    assert.equal(slices["english-diary"].state, "empty"); assert.match(slices["knowledge-base"].data.value, /3/);
    const day = { id: "day", annually: true, date: "2026-06-16", name: "生日", updatedAt: 0 };
    await phone.service.saveLifeSettings!({ ...state.settings, birthDate: "1988-06-16", retirementAge: 65, days: [day] });
    await mirror.refresh();
    const shared = JSON.parse(await fs.read(deviceDir("phone") + "/life.json")).state;
    assert.equal(shared.retirementAge, 65); assert.ok(shared.profileUpdatedAt.retirementAge > 0);
    assert.ok(shared.profileUpdatedAt.birthDate > 0); assert.equal(shared.profileUpdatedAt.expectedAge, 0);
    const synced = mergeLifeSettings(pc.settings.workbenchLife, [shared]);
    assert.equal(synced.days[0].name, day.name); assert.equal(synced.birthDate, "1988-06-16");
    const saved = phone.settings.workbenchLife;
    phone.plugin.saveSettings = async () => { throw new Error("disk"); };
    await assert.rejects(phone.service.saveLifeSettings!({ ...saved, retirementAge: null }));
    assert.equal(phone.settings.workbenchLife, saved);
    phone.plugin.saveSettings = async () => {};
    await phone.service.saveLifeSettings!({ ...saved, days: [{ ...saved.days[0], deleted: true }] });
    assert.ok(phone.settings.workbenchLife.days[0].updatedAt > saved.days[0].updatedAt);
    assert.ok(phone.settings.workbenchLife.days[0].deleted);
  } finally { mirror.dispose(); await pc.service.dispose(); await phone.service.dispose(); }
}

async function mobileConsent() {
  const fs = new Vault(), pc = fixture(fs, "pc"), phone = fixture(fs, "phone");
  const { plugin, service } = phone;
  ensureMobileXiaoecho(phone.settings);
  plugin.runtime = { lifeBusy: false };
  plugin.services.memory = { dreamStatus: () => ({ phase: "idle" }) };
  let calls = 0;
  plugin.services.generateLifestyleText = async () => { calls++; return '{"mood":"这周偏平静。","sleep":null}'; };
  plugin.settings.diaryOrganizerEnabled = false;
  pc.plugin.diaryOrganizer.engine.getLifeEvidence = () => [{ id: "mood", date: prior, path: "note.md", updatedAt: at,
    life: { mood: { kind: "calm", quote: "很平静" }, body: [] } }];
  try {
    await service.start(); await service.flush();
    await service.refreshInsights(); assert.equal(calls, 0);
    await service.setAutoDiary(true);
    await service.refreshInsights(); assert.equal(calls, 0);
    await pc.service.start(); await pc.service.flush();
    service.schedule(); await service.flush();
    await service.refreshInsights(); assert.equal(calls, 1);
    await service.setAutoDiary(false);
    await service.refreshInsights();
    assert.equal((await settled(service)).conclusions[0].text, "这周偏平静。");
    await assert.rejects(service.setWatch(true));
    phone.stats.pro = true; phone.accountChanged();
    plugin.saveSettings = async () => { throw new Error("disk"); };
    await assert.rejects(service.setWatch(true), /disk/);
    assert.equal((await service.read()).watch.state, "disabled");
    let saved;
    plugin.saveSettings = async () => { saved = structuredClone(plugin.settings); };
    await service.setWatch(true);
    assert.equal(loadMobileSettings(saved).workbenchLife.watchEnabled, true);
    plugin.saveSettings = async () => { throw new Error("disk"); };
    await assert.rejects(service.setWatch(false), /disk/);
    assert.equal((await service.read()).settings.watchEnabled, true);
    plugin.saveSettings = async () => { saved = structuredClone(plugin.settings); };
    await service.setWatch(false);
    assert.equal(loadMobileSettings(saved).workbenchLife.watchEnabled, false);
    await service.refreshInsights();
    assert.equal((await service.read()).watch.state, "disabled");
    assert.equal(calls, 1);
  } finally { await service.dispose(); await pc.service.dispose(); }
}

export async function run() {
  await mobileConsent();
  console.log("PASS iPhone LifePort: weekly permissions, retained results, watch lock, rollback, persistence");
  await mobileProfile();
  await coldAndWarm();
  dailyFacts();
  assert.equal(analysisText("字".repeat(2001)), "字".repeat(2000));
  await historyAndMirrors();
  await paired();
  console.log("PASS Life A: desktop + mobile, eligibility, replay, mirror, day boundary, long message, journal, todo, finance, PRO");
  const legacy = { ...normalizeLifeSettings(), retirementAge: 65, birthDate: "1990-03-02",
    days: [{ id: "one", date: "2000-02-29", name: "生日", annually: true, updatedAt: 2 }] };
  assert.equal(normalizeLifeSettings().retirementAge, null);
  assert.equal(normalizeLifeSettings(legacy).retirementAge, null);
  const merged = mergeLifeSettings(normalizeLifeSettings(), [legacy]);
  assert.equal(merged.retirementAge, null);
  assert.equal(merged.birthDate, legacy.birthDate);
  assert.deepEqual(merged.days, legacy.days);
  assert.equal(mergeLifeSettings(merged, [{ ...legacy, profileUpdatedAt: { ...legacy.profileUpdatedAt, retirementAge: 1 } }]).retirementAge, 65);
  const quote = "今天很焦虑，昨晚没睡好";
  const life = diaryLifeEvidence({ mood: { kind: "anxious", quote }, body: [{ kind: "sleep", quality: "poor", quote }] }, quote);
  assert.equal(life.mood?.kind, "anxious");
  assert.deepEqual(life.body, [{ kind: "sleep", quality: "poor", quote }]);
}
