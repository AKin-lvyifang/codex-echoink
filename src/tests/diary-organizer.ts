import assert from "node:assert/strict";
import { DiaryOrganizerEngine } from "../diary-organizer/engine";
import { DiaryOrganizerScheduler } from "../diary-organizer/scheduler";
import { diaryFingerprint } from "../diary-organizer/identity";
import { validateDiaryCandidate, financeDuplicateCandidates, parseDiaryExtraction } from "../diary-organizer/validation";
import { classifyImport, financeEntryCsv, filterFinanceEntries } from "../lifestyle/finance-domain";
import { FinanceLedger, parseFinanceNote } from "../lifestyle/finance-ledger";
import { LifestyleStoreCore, type FinanceEntry } from "../lifestyle/store-core";
import { FakeVault } from "./lifestyle-finance-ledger";
import type { App } from "obsidian";
import { diaryHomeSummary, DIARY_HOME_RECENT_MS } from "../home/diary-organizer-summary";
import type { DiaryCandidate, DiaryOrganizerPorts, DiaryOrganizerState, DiaryWrittenRecord } from "../diary-organizer/types";

export async function runDiaryOrganizerTests() {
  let checks = 0;
  const check = (value: unknown, label: string) => { assert.ok(value, label); checks++; };
  const base = { type: "finance", quote: "今天我在梧桐咖啡买了一杯拿铁，自己付了35元。", confidence: "high", occurred: true, ownership: "self", concerns: [], kind: "expense", amountCents: 3500, currency: "CNY", date: "2026-10-28", merchant: "梧桐咖啡", category: "餐饮", description: "拿铁" } as const;
  const categories = { entries: [], categories: [{ name: "餐饮" }] };
  check(validateDiaryCandidate({ ...base }, base.quote, categories).reasons.length === 0, "clear personal expense qualifies");
  for (const quote of ["我打算买35元的拿铁。", "朋友请客，今天他付了35元。", "帮同事付了35元咖啡钱。", "花了一百多元。", "付了35美元。"])
    check(validateDiaryCandidate({ ...base, quote }, quote, categories).reasons.length > 0, quote);
  for (const patch of [{ amountCents: 0 }, { amountCents: 3500.5 }, { date: "2026-02-30" }, { quote: "捏造引用" }, { category: "不存在" }, { confidence: "low" }])
    check(validateDiaryCandidate({ ...base, ...patch } as DiaryCandidate, base.quote, categories).reasons.length > 0, "hard/auto condition fails");
  check(!validateDiaryCandidate({ ...base, quote: "替同事垫付了35元车费。" }, "替同事垫付了35元车费。", categories).ignore, "advance waits for review rather than disappearing");
  check(!validateDiaryCandidate({ ...base, quote: "我们吃饭共35元，AA，我那份还没算。", ownership: "uncertain" }, "我们吃饭共35元，AA，我那份还没算。", categories).ignore, "unknown AA share is review rather than a purchase plan");
  for (const [quote, amountCents] of [["我和她吃饭，我付了120元", 12000], ["朋友请客，我付了停车费 20 元", 2000], ["同事付了午饭钱，我转给他 30 元", 3000]] as const) {
    const result = validateDiaryCandidate({ ...base, quote, amountCents }, quote, categories);
    check(!result.ignore && result.reasons.some(reason => reason.includes("核对这笔")), "regex/model conflict remains visible for review: " + quote);
  }
  check(validateDiaryCandidate({ ...base, quote: "朋友请客，他付了35元。", ownership: "other" }, "朋友请客，他付了35元。", categories).ignore, "model and regex agree on another person's spending");
  check(validateDiaryCandidate({ ...base, quote: "打算明天买35元的咖啡。", occurred: false }, "打算明天买35元的咖啡。", categories).ignore, "model and regex agree on a future purchase");
  check(!validateDiaryCandidate({ ...base, ownership: "other" }, base.quote, categories).ignore, "model-only rejection also remains reviewable");
  let now = new Date("2026-10-28T12:00:00").getTime(), enabled = true, pro = true, busy = false, calls = 0;
  let text = base.quote, path = "journal/2026-10-28.md", state: DiaryOrganizerState | null = null;
  let candidates: DiaryCandidate[] = [{ ...base }];
  const written = new Map<string, DiaryWrittenRecord>();
  const ports: DiaryOrganizerPorts = {
    loadState: async () => structuredClone(state), saveState: async value => { state = structuredClone(value); },
    listDiaries: async () => [{ path, date: "2026-10-28", mtime: 0 }], readDiary: async target => target === path ? text : null,
    isEnabled: () => enabled, hasFinanceAccess: () => pro, isBusy: () => busy, now: () => now,
    generateText: async request => { calls++; if (request.purpose === "extract") return JSON.stringify({ candidates });
      const rows = JSON.parse(request.prompt.slice(request.prompt.indexOf("候选与程序筛出的有效近似记录JSON：") + "候选与程序筛出的有效近似记录JSON：".length));
      return JSON.stringify({ decisions: rows.map((row: { id: string }) => ({ id: row.id, decision: "distinct", matchedIds: [], reason: "different" })) }); },
    readFinanceSnapshot: async () => categories, readTodoSnapshot: async () => [],
    writeFinance: async input => { const row = { id: input.extractionId, version: "v1", summary: String(input.candidate.amountCents) }; written.set(input.extractionId, row); return row; },
    writeTodo: async input => { const row = { id: input.extractionId, version: "v1", summary: input.candidate.text }; written.set(input.extractionId, row); return row; },
    updateFinance: async (id, _version, input) => { const row = { id, version: "v2", summary: String(input.candidate.amountCents) }; written.set(input.extractionId, row); return row; },
    findFinance: async id => written.get(id) ?? null, findTodo: async id => written.get(id) ?? null,
    undoFinance: async id => ({ deleted: written.delete(id) }), undoTodo: async id => ({ deleted: written.delete(id) })
  };
  let engine = new DiaryOrganizerEngine(ports);
  await engine.enable(); await engine.runOnce(); now += 3599999; await engine.runOnce();
  check(calls === 0 && written.size === 0, "default one hour must not write early");
  now++; await engine.runOnce(); check(written.size === 1 && calls === 1, "write after stable hour without redundant duplicate model call");
  const id = engine.getState().items[0].id;
  await engine.renameDiary(path, "journal/renamed.md"); path = "journal/renamed.md";
  text = "新增无关段落。\n" + text; await engine.runOnce(); now += 3600000; await engine.runOnce();
  check(engine.getState().items[0].id === id && written.size === 1, "insertion and rename keep extraction identity");
  text = base.quote.replace("35", "30"); candidates = [{ ...base, quote: text, amountCents: 3000 }];
  await engine.runOnce(); now += 3600000; await engine.runOnce();
  check(engine.getState().items[0].status === "review" && written.size === 1 && written.get(id)?.summary === "3500", "changed amount goes to review without editing ledger");
  const changed = engine.getState().items[0]; await engine.confirm(id, { expectedRevision: changed.revision });
  check(written.get(id)?.summary === "3000" && written.size === 1, "confirm updates original record");
  written.set(id, { id, version: "user-edit", summary: "changed by user" });
  const undo = await engine.undo(id); check(undo.status === "needs_confirmation" && written.size === 1, "edited record needs confirmation before undo");
  written.set(id, { id, version: "newer-edit", summary: "edited again" });
  const again = await engine.undo(id, { acknowledgedRevision: engine.getState().items[0].revision });
  check(again.status === "needs_confirmation" && written.size === 1, "new edit after prompt requires fresh confirmation");
  await engine.undo(id, { acknowledgedRevision: engine.getState().items[0].revision });
  engine = new DiaryOrganizerEngine(ports); await engine.runOnce(); check(written.size === 0 && engine.getState().items[0].status === "undone", "restart does not resurrect undone item");
  state = null; written.clear(); candidates = [{ ...base }]; text = base.quote; pro = false;
  engine = new DiaryOrganizerEngine(ports); await engine.runOnce(); now += 3600000; await engine.runOnce();
  check(engine.getState().documents[0].financePending && written.size === 0, "free finance remains pending");
  pro = true; await engine.runOnce(); check(written.size === 1, "PRO upgrade extracts unchanged diary");
  state = null; written.clear(); let fail = true; const goodModel = ports.generateText;
  ports.generateText = async request => { if (fail) throw new Error("provider failed"); return goodModel(request); };
  engine = new DiaryOrganizerEngine(ports); await engine.runOnce(); now += 3600000; await engine.runOnce(); fail = false;
  await engine.runOnce(); check(written.size === 0, "failure is not empty success and waits six hours");
  now += 6 * 3600000; await engine.runOnce(); check(written.size === 1, "failure retry preserves work");
  enabled = false; const savedCalls = calls; await engine.runOnce(); check(calls === savedCalls, "disabled does not call model"); enabled = true; busy = true; await engine.runOnce(); check(calls === savedCalls, "foreground/Dream gets priority"); busy = false;
  check(diaryFingerprint(text) !== diaryFingerprint(text + "x"), "content fingerprint changes");

  state = null; written.clear(); candidates = [{ ...base, category: "缺失分类" }];
  ports.generateText = goodModel; engine = new DiaryOrganizerEngine(ports); await engine.runOnce(); now += 3600000; await engine.runOnce();
  const ignoredId = engine.getState().items[0].id; await engine.ignore(ignoredId);
  text = "无关段落。\n" + text; engine = new DiaryOrganizerEngine(ports); await engine.runOnce(); now += 3600000; await engine.runOnce();
  check(written.size === 0 && engine.getState().items[0].id === ignoredId && engine.getState().items[0].status === "ignored", "ignored identity is not resurrected after restart and insertion");

  for (const [quote, amountCents] of [["我和她吃饭，我付了120元", 12000], ["朋友请客，我付了停车费 20 元", 2000], ["同事付了午饭钱，我转给他 30 元", 3000]] as const) {
    state = null; written.clear(); text = quote; candidates = [{ ...base, quote, amountCents }];
    engine = new DiaryOrganizerEngine(ports); await engine.runOnce(); now += 3600000; await engine.runOnce();
    check(engine.getState().items[0].status === "review" && written.size === 0, "engine keeps personal-spending conflict out of silent ignore");
  }
  state = null; written.clear(); text = base.quote; candidates = [{ ...base }];
  engine = new DiaryOrganizerEngine(ports); await engine.runOnce(); now += 3600000; await engine.runOnce();
  const firstWriteAt = engine.getState().items[0].writtenAt;
  check(firstWriteAt === now, "successful write has a durable timestamp");
  check(diaryHomeSummary(engine.getState().items, now).writtenFinance === 1, "recent writes appear at home");
  now += DIARY_HOME_RECENT_MS + 1;
  text = "无关段落。\n" + text; await engine.runOnce(); now += 3600000; await engine.runOnce();
  const historical = engine.getState().items[0];
  check(historical.updatedAt === now && historical.writtenAt === firstWriteAt && !diaryHomeSummary([historical], now).items.length, "source rescans do not renew the seven-day window");

  const formattedExpense = { ...base, type: " FINANCE ", confidence: " HIGH ", ownership: " SELF ", kind: " EXPENSE ", currency: " cny ",
    amountCents: " 3500 ", date: "2026/10/28" };
  assert.deepEqual(parseDiaryExtraction(JSON.stringify({ candidates: formattedExpense })).candidates, [base]);
  assert.deepEqual(parseDiaryExtraction(JSON.stringify(formattedExpense)).candidates, [base]);
  assert.deepEqual(parseDiaryExtraction("已整理\n" + JSON.stringify({ ...formattedExpense, date: "2026年10月28日" })).candidates, [base]);
  for (const amountCents of ["35.00", "3.5e3", "¥35", "9007199254740992"]) {
    const result = parseDiaryExtraction(JSON.stringify({ candidates: [{ ...formattedExpense, amountCents }] }));
    check(validateDiaryCandidate(result.candidates[0], base.quote, categories).reasons.includes("金额必须是正整数分"), "review rather than guess an ambiguous amount");
  }
  const todoQuote = "记得明天还书。";
  const formattedTodo = { type: "TODO ", text: "还书", quote: todoQuote, confidence: "High", ownership: "self", occurred: true, dueDate: "2026-10-9" };
  const impossible = parseDiaryExtraction(JSON.stringify({ candidates: { ...formattedTodo, dueDate: "2026/2/30" } })).candidates[0];
  check(validateDiaryCandidate(impossible, todoQuote, categories).reasons.includes("待办日期无效"), "impossible short dates are never normalized into a valid date");
  state = null; written.clear(); now = new Date("2026-10-28T12:00:00").getTime();
  const noDetails = { ...formattedExpense, quote: "自己付了15元买杂志。", amountCents: "1500", merchant: undefined, category: undefined };
  text = `${base.quote}\n${todoQuote}\n${noDetails.quote}`;
  let reply: unknown = { candidates: [null, formattedExpense, { ...base }, formattedTodo, noDetails] };
  let extractions = 0, dedupeCalls = 0;
  ports.generateText = async request => {
    if (request.purpose === "extract") { extractions++; return JSON.stringify(reply); }
    dedupeCalls++; return goodModel(request);
  };
  engine = new DiaryOrganizerEngine(ports, { stableMs: 0 });
  await engine.runOnce(); now++; await engine.runOnce();
  check(written.size === 2 && extractions === 1 && dedupeCalls === 0, "a mixed partial extraction writes each eligible type once with no cross-type dedupe call");
  const missingDetails = engine.getState().items.find(item => item.candidate.quote === noDetails.quote);
  check(missingDetails?.status === "review" && missingDetails.reasons.includes("交易对象不明确") && missingDetails.reasons.includes("分类未对应到已启用分类"), "recognizable missing merchant and category remain reviewable");
  assert.equal(engine.getState().documents[0].lastFailureAt, undefined, "empty placeholders do not reschedule an otherwise complete reply");
  check(engine.getState().items.some(item => item.candidate.type === "todo" && item.candidate.dueDate === "2026-10-09"), "short year-first date is normalized");
  const financeId = engine.getState().items.find(item => item.candidate.type === "finance")!.id;
  reply = { candidates: [] };
  text += "\n其他段落"; now++; await engine.runOnce();
  check(engine.getState().items.find(item => item.id === financeId)?.status === "written", "omitting a still-present quote cannot mark a written record missing");
  reply = { candidates: [{ type: "broken" }, formattedTodo] };
  const additionalTodo = { ...formattedTodo, quote: "提醒周五回电话。", text: "回电话" };
  text = `${todoQuote}\n${additionalTodo.quote}`; now++; await engine.runOnce();
  check(written.size === 2 && engine.getState().items.find(item => item.id === financeId)?.status === "written", "a partial response cannot mark an omitted old write missing");
  const partial = engine.getState().documents[0];
  assert.equal(partial.lastFailureAt, now);
  assert.notEqual(partial.processedFingerprint, partial.fingerprint);
  reply = { candidates: [formattedTodo, additionalTodo] };
  await engine.runOnce();
  engine = new DiaryOrganizerEngine(ports, { stableMs: 0 });
  await engine.runOnce();
  assert.equal(extractions, 3, "partial responses do not retry immediately, even after restart");
  now += 6 * 3600000; await engine.runOnce();
  assert.equal(written.size, 3, "retry on unchanged source adds only the newly recovered item");
  assert.equal(engine.getState().items.find(item => item.id === financeId)?.status, "review", "a complete retry can now detect an actually omitted, absent quote");
  reply = { candidates: [null, { type: "finance" }] };
  text += "\n继续记录"; now++; await engine.runOnce();
  check(written.size === 3 && engine.getState().documents[0].lastFailureAt === now, "an entirely broken response is a failed extraction, not empty success");
  check(extractions === 5 && dedupeCalls === 0, "one deferred retry recovers the missing candidate without extra comparison calls");
  console.log(JSON.stringify({ diaryOrganizer: { extractions, dedupeCalls, written: written.size } }));
  ports.generateText = goodModel;

  const backfillPaths = Array.from({ length: 7 }, (_, index) => `journal/backfill-${index}.md`);
  let backfillCalls = 0;
  const backfill = new DiaryOrganizerEngine({ ...ports, loadState: async () => null, saveState: async () => {},
    listDiaries: async () => backfillPaths.map(path => ({ path, date: "2026-10-28", mtime: 0 })),
    readDiary: async () => todoQuote, generateText: async () => { backfillCalls++; return JSON.stringify({ candidates: [] }); } },
  { stableMs: 0, maxPerRun: 2 });
  await backfill.runOnce(); now++; await backfill.runOnce();
  assert.equal(backfillCalls, 2);
  assert.equal(backfill.getState().documents.length, 7);
  assert(backfill.getState().documents.every(document => document.observations === 2), "unprocessed diaries still count as observed");

  const nativeSet = window.setTimeout, nativeClear = window.clearTimeout;
  const scheduled = new Map<number, () => void>(); let timer = 0, reports = 0;
  const originalSummary = backfill.getSummary.bind(backfill);
  backfill.getSummary = () => { reports++; return originalSummary(); };
  window.setTimeout = ((work: () => void) => { scheduled.set(++timer, work); return timer; }) as typeof window.setTimeout;
  window.clearTimeout = (id?: number) => { if (id !== undefined) scheduled.delete(id); };
  const scheduler = new DiaryOrganizerScheduler(backfill);
  const fire = () => { const [id, work] = scheduled.entries().next().value!; scheduled.delete(id); work(); };
  try {
    enabled = false;
    scheduler.start(); fire(); fire();
    assert.equal(reports, 0, "disabled timer does not clone the organizer history");
    enabled = true;
    fire(); await new Promise(resolve => setImmediate(resolve));
    assert.equal(reports, 1, "the existing timer notices when organizing is enabled again");
    assert.equal(backfillCalls, 4);
  } finally { scheduler.stop(); enabled = true; window.setTimeout = nativeSet; window.clearTimeout = nativeClear; }
  const review = { ...historical, id: "old-review", status: "review" as const };
  const recent = { ...historical, id: "recent", writtenAt: now };
  const recentTodo = { ...recent, id: "recent-todo", candidate: { type: "todo" as const, text: "task", quote: "task", confidence: "high" as const, occurred: true, ownership: "self" as const } };
  const home = diaryHomeSummary([historical, review, recent, recentTodo, { ...recent, status: "undone" }, { ...recent, status: "ignored" }], now);
  check(home.writtenFinance === 1 && home.writtenTodos === 1 && home.review === 1 && home.items.length === 3, "home includes recent writes and all outstanding reviews only");
  const boundary = { ...recent, writtenAt: now - DIARY_HOME_RECENT_MS };
  check(diaryHomeSummary([boundary], now).nextRefreshAt === now + 1 && diaryHomeSummary([boundary], now + 1).items.length === 0, "home expires a write at the seven-day boundary without waiting for a scan");

  state = null; pro = false; candidates = []; now = new Date("2026-10-28T12:00:00").getTime();
  const quote = "今天很平静。昨晚睡了 7 小时。早上慢跑了 30 分钟。";
  text = quote;
  const beforeLife = calls;
  ports.generateText = async request => {
    calls++;
    check(request.purpose === "extract" && request.prompt.includes("mood") && request.prompt.includes("body"),
      "Life uses the existing free extraction request");
    return JSON.stringify({ candidates, mood: { kind: "calm", quote: "今天很平静。" }, body: [
      { kind: "sleep", hours: 7, quote: "昨晚睡了 7 小时。" },
      { kind: "exercise", activity: "慢跑", quote: "早上慢跑了 30 分钟。" },
      { kind: "weight", kg: 70, quote: "没有出现在日记里的体重" }
    ] });
  };
  engine = new DiaryOrganizerEngine(ports);
  await engine.runOnce(); now += 3600000; await engine.runOnce();
  let evidence = engine.getLifeEvidence("2026-10-01", "2026-10-31")[0];
  assert.equal(calls - beforeLife, 1);
  assert.equal(evidence.life.mood?.kind, "calm");
  check(evidence.life.body.length === 2,
    "a free account extracts mood and grounded health in one call");
  await engine.correctMood(evidence.id, "tired");
  text = quote + "\n今天还绕湖走了一圈。";
  engine = new DiaryOrganizerEngine(ports);
  await engine.runOnce(); now += 3600000; await engine.runOnce();
  evidence = engine.getLifeEvidence("2026-10-01", "2026-10-31")[0];
  check(evidence.path === path && evidence.life.mood?.kind === "tired" && evidence.life.mood.corrected,
    "persisted mood correction survives a restart and the next model result");
  check(evidence.life.mood?.quote === "今天很平静。", "correction retains the original basis quote");

  state = null;
  text = "今天很焦虑，昨晚没睡好";
  ports.generateText = async () => JSON.stringify({ candidates: [], mood: { kind: "anxious", quote: text },
    body: [{ kind: "sleep", quality: "poor", quote: text }] });
  engine = new DiaryOrganizerEngine(ports);
  await engine.runOnce(); now += 3600000; await engine.runOnce();
  engine = new DiaryOrganizerEngine(ports);
  await engine.initialize();
  const anxious = engine.getLifeEvidence("2026-10-01", "2026-10-31")[0].life;
  check(anxious.mood?.kind === "anxious" && anxious.body[0]?.kind === "sleep" && anxious.body[0].quality === "poor"
    && !("hours" in anxious.body[0]), "free diary organizer persists anxiety and poor sleep without inventing hours");

  const entry: FinanceEntry = { kind: base.kind, amountCents: base.amountCents, currency: base.currency, date: base.date, merchant: base.merchant, category: base.category, icon: "auto", source: "diary", sourceId: "extract-one", id: "diary-one", status: "completed", account: "", description: "拿铁咖啡一杯", note: "", journalPath: path };
  const imported = { ...entry, id: "wechat-one", source: "wechat" as const, sourceId: "wechat-raw", date: "2026-10-28 12:30:00" };
  check(financeDuplicateCandidates({ ...base }, [{ ...entry, version: "v1", date: imported.date }]).length === 1, "timestamped imported record retrieved for diary dedupe");
  const same = classifyImport([entry], [{ entry: imported, duplicateDecision: { action: "same", id: entry.id } }]); check(same.linked.length === 1 && same.added.length === 0, "import links same diary transaction without adding");
  const vague = classifyImport([entry], [{ entry: { ...imported, description: "", merchant: "" } }]); check(vague.pending.length === 1 && !vague.added.length, "uncertain import goes to review");
  check(financeEntryCsv([entry]).includes("来源") && financeEntryCsv([entry]).includes("日记（AI）"), "CSV source column");
  check(filterFinanceEntries([entry, imported], "2026-10", { source: "diary", search: "", merchant: "", category: "", kind: "all", account: "", excludedCategories: [], excludedIds: [] }).length === 1, "source filter");
  const vault = new FakeVault(); let json: string | null = null;
  const store = new LifestyleStoreCore({ read: async () => json, write: async value => { json = value; }, backup: async () => {} }); await store.initialize();
  const app = { vault, fileManager: { processFrontMatter: vault.processFrontMatter.bind(vault), trashFile: async (file: {path:string}) => { vault.files.delete(file.path); } } } as unknown as App;
  const ledger = new FinanceLedger(app, store); await ledger.initialize();
  const saved = await ledger.addDiary(entry, [], () => {});
  check(parseFinanceNote(await vault.read(vault.files.get(saved.path)!.file))?.source === "diary", "diary parser round trip");
  const renamedLink = (await vault.read(vault.files.get(saved.path)!.file)).replace(/journal_link:.*\n/u, 'journal_link: "[[journal/moved.md]]"\n');
  check(parseFinanceNote(renamedLink)?.journalPath === "journal/moved.md", "renamed native wikilink overrides stale plain journal path");
  const retry = await ledger.addDiary(entry, [], () => {}); check(retry.entry.id === saved.entry.id && ledger.entries().length === 1, "crash retry stable ID is idempotent");
  await assert.rejects(ledger.addDiary({ ...entry, id: "second", sourceId: "extract-two" }, [], () => {})); checks++;
  const linked = await ledger.importRows([{ entry: imported, duplicateDecision: { action: "same", id: entry.id } }]); check(linked.linked === 1 && ledger.entries().length === 1 && ledger.entries()[0].sourceLinks?.[0].sourceId === "wechat-raw", "real ledger writes import association without duplicate");
  const repeated = await ledger.importRows([{ entry: imported }]); check(repeated.duplicates === 1 && ledger.entries().length === 1, "repeat imported associated identity is idempotent");
  const reload = new FinanceLedger(app, store); await reload.initialize(); check(reload.entries()[0].source === "diary", "old JSON/Markdown diary source stays parseable");
  console.log(`Diary organizer regression tests: PASS (${checks} checks)`);
}
