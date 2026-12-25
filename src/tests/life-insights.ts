import assert from "node:assert/strict";
import { deviceDir, SYNC_README } from "../sync/types";
import { cloudPathInScope } from "../sync/cloud/scope";
import { lifeFixture, snapshot } from "./life-fixture";
import { normalizeLifeSettings } from "../home/life/settings";
import { weekInput } from "../home/life/conclusions";
import { LifeInsightsStore } from "../home/life/insights-store";
import { emptyDiary } from "../diary-organizer/auto-diary";

async function learning() {
  const f = lifeFixture();
  f.settings.diaryOrganizerEnabled = true;
  f.flags.now = new Date(2026, 5, 17, 12);
  await f.fs.createFolder("journal"); await f.fs.createFolder("journal/2026-06");
  const docs = ["2026-06-09", "2026-06-15", "2026-06-16"].map((date, i) => ({
    date, updatedAt: 1, path: "journal/2026-06/" + date + ".md", id: "doc" + i,
    life: { mood: { kind: "anxious" as const, quote: i ? "交稿日提前让我很焦虑" : "上周的原句" }, body: i !== 2 ? [] : [
      { kind: "sleep", quality: "poor", hours: 6, quote: "昨晚没睡好，睡了六小时" },
      { kind: "exercise", activity: "跑步", quote: "跑步" }, { kind: "weight", kg: 60, quote: "60公斤" }] }
  }));
  for (const doc of docs) await f.fs.create(doc.path, [doc.life.mood.quote, ...doc.life.body.map(b => b.quote)].join("\n"));
  f.host.journals = () => docs;
  f.settings.todoCompletions = { a: "2026-06-02", b: "2026-06-02", c: "2025-01-01", d: null };
  f.host.activity.snapshot = () => ({ startedAt: 1, events: [], error: "", touches: [
    { date: "2026-06-15", path: docs[1].path, hour: 23, at: new Date(2026, 5, 15, 23, 43).getTime() }] });
  const memories = new Map<string, string>();
  f.host.memory = { enabled: () => true,
    async save(id, content) { memories.set(id, content); return { id, source: "ui://life-correction/" + id, revision: 1, content }; },
    async undo(receipt) { memories.delete(receipt.id); } };
  let failure = false, empty = false;
  f.host.model.generate = async (_system, prompt) => {
    f.prompts.push(prompt);
    if (failure) throw new Error("private input");
    const { examples } = JSON.parse(prompt);
    return JSON.stringify({ moodKind: "anxious", mood: empty ? "" : "这周的焦虑与交稿日提前有关。", sleep: empty ? null : "晚收笔之后，你说没睡好。",
      preference: { text: "时间紧张时优先按疲惫理解", sources: examples.map(e => e.id) } });
  };
  let service = await f.start();
  try {
    const first = await snapshot(service);
    assert.equal(first.footprint.completedTodosThisYear, 2);
    assert.deepEqual(first.bodyRecords, [{ date: docs[2].date, kind: "exercise", activity: "跑步" }, { date: docs[2].date, kind: "weight", kg: 60 }]);
    const old = first.days.find(d => d.day === docs[0].date)!.evidence[0];
    assert.equal(await service.readEvidence(old.id), "上周的原句");
    let opened = "";
    f.app.workspace.getLeaf = () => ({ openFile: async file => { opened = file.path; } });
    await service.openEvidence(old.id); assert.equal(opened, docs[0].path);
    await service.refreshInsights(); assert.equal(f.prompts.length, 1);
    await service.refreshInsights(); await service.refreshInsights();
    assert.equal(f.prompts.length, 1);
    const input = JSON.parse(f.prompts[0]);
    assert.equal(input.days[0].moodQuotes[0], docs[1].life.mood.quote); assert.equal(input.days[0].lastWriting, "23:43");
    assert.equal(input.days[0].sleep.hours, 6); assert.deepEqual(input.days[1].exercise, ["跑步"]);
    const initial = (await snapshot(service)).conclusions;
    assert.equal(initial.length, 2); assert.match(initial[0].text, /交稿日提前/u);
    assert.equal(await service.readEvidence(initial[0].evidence[0].id), docs[1].life.mood.quote);
    await service.correctConclusion({ ...initial[0], text: "其实是专注", mood: "focus", remember: true });
    const corrected = await snapshot(service);
    assert.equal(corrected.days.find(d => d.day === docs[1].date)?.mood, "focus"); assert.equal(memories.size, 1);
    await service.dispose(); service = await f.start();
    const edit = (await snapshot(service)).conclusions[0];
    assert.equal(edit.learning, "saved"); assert.equal(edit.mood, "focus");
    await service.undoCorrection(edit.correctionId!); assert.equal(memories.size, 0);
    await service.dispose(); service = await f.start();
    assert.equal((await snapshot(service)).conclusions[0].mood, "anxious");
    for (const text of ["赶工时我只是累", "排期紧的时候是疲惫", "没力气是加班累了"]) {
      const fact = (await snapshot(service)).conclusions[0];
      await service.correctConclusion({ ...fact, text, remember: false });
      assert.equal(memories.size, 0);
    }
    await service.refreshInsights();
    assert.equal(JSON.parse(f.prompts.at(-1)!).examples.length, 3); assert.equal(memories.size, 1);
    await service.undoCorrection((await snapshot(service)).conclusions[0].correctionId!);
    assert.equal(memories.size, 0);
    failure = true; await service.refreshInsights(); assert.equal((await snapshot(service)).conclusions.length, 2);
    failure = false; empty = true; await service.refreshInsights(); assert.equal((await snapshot(service)).conclusions.length, 0);
  } finally { await service.dispose(); }
}
async function watch() {
  const f = lifeFixture(); await f.fs.createFolder("inbox"); await f.fs.create("杭州旅行.md", "正文不应发送");
  const items = Array.from({ length: 25 }, (_, i) => ({ id: "id-" + i, title: "技术动态" + i, url: "https://example.org/" + i,
    source: "资讯", summary: "没有相同关键词", publishedAt: f.flags.now.toISOString() }));
  let sources = 0, model = 0, reads = 0, topics = 0, profiles = 0, notes = 0;
  let saved: unknown;
  f.host.setWatch = async on => { saved = f.settings.workbenchLife = { ...f.settings.workbenchLife, watchEnabled: on }; };
  const getCache = f.app.metadataCache.getFileCache;
  f.app.metadataCache.getFileCache = file => { notes++; return getCache(file); };
  const open = f.fs.read.bind(f.fs);
  f.fs.read = async path => { if (path.endsWith("life-watch.json")) reads++; return open(path); };
  f.host.watch = { owner: () => "user-" + f.flags.account, subscriptions: () => [], english: () => false, inbox: () => "inbox",
    topics: async () => { topics++; return ["近期话题"]; }, profile: async () => { profiles++; return ["用户画像摘要"]; },
    sources: () => { sources++; return { service: { async load() { return { kind: "ready", feed: { items } }; } },
      rss: { async load() { return [items[0], { ...items[0], id: "rss", url: "https://example.org/rss" }]; } } } as never; } };
  f.host.model.generate = async (_system, prompt) => {
    model++; const data = JSON.parse(prompt);
    assert.equal(data.candidates.length, 26); assert.equal(data.topics[0], "近期话题"); assert.equal(data.profile[0], "用户画像摘要");
    assert.doesNotMatch(prompt, /正文不应发送/u); assert.match(prompt, /杭州旅行/u);
    if (model === 2) assert.deepEqual(data.lessLike, [items[24].title]);
    return JSON.stringify({ items: [{ candidate: 27, why: "无此编号" }, { candidate: 25, why: "来自模型的理由" }] });
  };
  let service = await f.start();
  try {
    await service.refreshInsights(); assert.equal((await service.read()).watch.state, "locked");
    assert.deepEqual([sources, model, reads], [0, 0, 0]);
    f.flags.pro = true; f.accountChanged();
    await Promise.all([service.refreshInsights(), service.refreshInsights()]);
    assert.deepEqual({ sources, model, reads, topics, profiles, notes }, { sources: 0, model: 0, reads: 0, topics: 0, profiles: 0, notes: 0 });
    assert.equal((await service.read()).watch.state, "disabled");
    assert.equal(normalizeLifeSettings({ watchEnabled: "true" }).watchEnabled, false);
    await service.setWatch(true);
    await service.refreshInsights();
    assert.deepEqual([sources, model, topics, profiles, notes], [1, 1, 1, 1, 1]);
    await service.dispose();
    f.settings.workbenchLife = normalizeLifeSettings(saved);
    service = await f.start();
    await service.refreshInsights();
    const result = (await service.read()).watch;
    assert.equal(result.state, "ready");
    if (result.state !== "ready") throw new Error("missing");
    assert.equal(result.data.length, 1); assert.equal(result.data[0].title, items[24].title);
    await service.refreshInsights(); assert.deepEqual([sources, model], [1, 1]);
    await service.saveWatchItem("id-24");
    assert.match(await f.fs.read("inbox/资讯/技术动态24.md"), /example.org/u);
    await service.dismissWatchItem("id-24"); assert.equal((await service.read()).watch.state, "empty");
    f.flags.now.setDate(16); for (const item of items) item.publishedAt = f.flags.now.toISOString();
    f.settings.workbenchLife.sections.watch = false;
    await service.refreshInsights();
    assert.deepEqual([sources, model, topics, profiles], [1, 1, 1, 1]);
    f.settings.workbenchLife.sections.watch = true;
    await service.refreshInsights(); assert.equal(model, 2);
    f.flags.account++; f.accountChanged(); assert.equal((await service.read()).watch.state, "empty");
    f.flags.pro = false; f.accountChanged();
    const before = reads;
    await service.refreshInsights(); assert.equal((await service.read()).watch.state, "locked");
    assert.equal(reads, before); assert.equal(model, 2); await assert.rejects(service.saveWatchItem("id-24"));
  } finally { await service.dispose(); }
}
async function cancelWatch() {
  const f = lifeFixture(undefined, "phone");
  f.flags.pro = true;
  let calls = 0, reads = 0, cancelled = false;
  const started = Promise.withResolvers<void>();
  f.host.setWatch = async on => { f.settings.workbenchLife.watchEnabled = on; };
  f.host.watch = { owner: () => "test", subscriptions: () => [], english: () => false, inbox: () => "inbox",
    topics: async () => [], profile: async () => [], sources: () => { reads++; return {
      service: { async load() { return { kind: "ready", feed: { items: [{ id: "one", title: "展览", source: "画报",
        summary: "", url: "https://example.org/exhibit", publishedAt: f.flags.now.toISOString() }] } }; } },
      rss: { async load() { return []; } } } as never; } };
  f.host.model.generate = async (_, _prompt, signal) => {
    calls++; started.resolve();
    return new Promise((resolve, reject) => {
      const timer = window.setTimeout(() => reject(new Error("watch not cancelled")), 1000);
      signal.addEventListener("abort", () => {
        cancelled = true; window.clearTimeout(timer); resolve('{"items":[{"candidate":1,"why":"画展"}]}');
      }, { once: true });
    });
  };
  const service = await f.start();
  try {
    await service.setWatch(true);
    await started.promise;
    await service.setWatch(false);
    assert.ok(cancelled);
    await service.refreshInsights();
    assert.equal((await service.read()).watch.state, "disabled");
    assert.equal(await f.fs.exists(deviceDir("phone") + "/life-watch.json"), false);
    assert.deepEqual([calls, reads], [1, 1]);
  } finally { await service.dispose(); }
}
async function weekFixture() {
  const pc = lifeFixture(), phone = lifeFixture(pc.fs, "phone");
  pc.settings.diaryOrganizerEnabled = true;
  const docs = ["2026-06-15", "2026-06-16"].map((date, i) => ({
    date, id: "journal" + i, updatedAt: 1, path: "journal/2026-06/" + date + ".md",
    life: { mood: { kind: i ? "joy" : "anxious", quote: i ? "今天很开心" : "发布让我焦虑" },
      body: i ? [{ kind: "sleep", quality: "poor", quote: "昨晚没睡好" }] : [] }
  }));
  await pc.fs.createFolder("journal"); await pc.fs.createFolder("journal/2026-06");
  for (const doc of docs) await pc.fs.create(doc.path, doc.life.mood.quote + "\n昨晚没睡好\n不应复制的正文");
  pc.host.journals = () => docs;
  const response = { mood: "这周偏焦虑。", moodKind: "anxious", sleep: "你提到没睡好。" };
  for (const f of [pc, phone]) {
    f.flags.now = new Date(2026, 5, 17, 12); f.flags.pro = true;
    f.host.model.generate = async (_, input) => { f.prompts.push(input); return JSON.stringify(response); };
  }
  return { pc, phone, response, docs };
}
async function journalScope() {
  const { pc, phone, docs } = await weekFixture();
  const month = "2026-06";
  const quote = { date: docs[0].date, text: docs[0].life.mood.quote };
  pc.host.diaryPersona = () => ({ results: { [month]: { month, type: "ESTJ", name: "测试人格", summary: "六月", keywords: [],
    entries: 10, generatedAt: 1, model: "demo", dims: [..."ESTJ"].map(letter => ({ letter, percent: 60, quotes: [quote] })) } }, seen: [] });
  const scope = { excludedFolders: ["journal"], includeAttachments: false };
  Object.assign(pc.settings, { cloudSync: scope });
  const path = deviceDir("pc") + "/life-insights.json";
  const mirror = async () => JSON.parse(await pc.fs.read(path)).state;
  assert.ok(!cloudPathInScope(docs[0].path, scope, deviceDir("pc")) && cloudPathInScope(path, scope, deviceDir("pc")));
  const service = await pc.start();
  try {
    await service.refreshInsights();
    const local = await snapshot(service);
    assert.equal(local.conclusions.length, 2);
    assert.equal(local.diaryPersona?.results[month].name, "测试人格");
    assert.equal(await service.readEvidence("mood-journal0"), docs[0].life.mood.quote);
    assert.equal(JSON.parse(pc.prompts[0]).days[0].moodQuotes[0], docs[0].life.mood.quote);
    const state = await mirror();
    assert.deepEqual({ quotes: state.signals.filter(s => s.quote).length, week: !!state.week, persona: !!state.diaryPersona },
      { quotes: 0, week: false, persona: false });
    const mobile = await phone.start();
    try {
      assert.equal(await mobile.readEvidence("mood-journal0"), null);
      assert.equal((await snapshot(mobile)).conclusions.length, 0);
    } finally { await mobile.dispose(); }
    scope.excludedFolders = ["journals"];
    await service.refreshCloudScope();
    const restored = await mirror();
    assert.ok(restored.signals.some(s => s.quote === docs[0].life.mood.quote));
    assert.equal(restored.week.results.length, 2);
    assert.equal(restored.diaryPersona.results[month].name, "测试人格");
    docs.push({ id: "may", date: "2026-05-15", path: "journal/2026-05/2026-05-15.md", updatedAt: 1,
      life: { mood: { kind: "calm", quote: "五月很平静" }, body: [] } });
    scope.excludedFolders = ["journal/2026-06"];
    await service.refreshCloudScope();
    const hidden = await mirror();
    assert.ok(!hidden.week && !hidden.diaryPersona);
    assert.deepEqual(hidden.signals.flatMap(s => s.quote ? [s.quote] : []), ["五月很平静"]);
  } finally { await service.dispose(); }

  // Reload with extraction disabled. The weekly cache and persona survive independently.
  pc.host.journals = () => [];
  scope.excludedFolders = [];
  const reloaded = await pc.start();
  try {
    const check = async (excludedFolders: string[]) => {
      scope.excludedFolders = excludedFolders;
      await reloaded.refreshCloudScope();
      const state = await mirror(), local = await snapshot(reloaded);
      assert.equal(state.signals.length, 0);
      assert.equal(local.conclusions.length, 2);
      assert.deepEqual(local.diaryPersona?.results[month].dims[0].quotes, [quote]);
      const shared = [!!state.week, !!state.diaryPersona, JSON.stringify(state).includes(quote.text)];
      console.log("journalScope", JSON.stringify({ folder: pc.options.folder, excludedFolders, week: shared[0], persona: shared[1], quote: shared[2] }));
      return shared;
    };
    const visible = [true, true, true], hidden = [false, false, false];
    const monthExcluded = await check(["journal/2026-06"]);
    assert.deepEqual(await check([]), visible);
    assert.deepEqual(await check(["journals"]), visible);
    pc.options.folder = "";
    pc.options.format = "[journal]/YYYY-MM/YYYY-MM-DD";
    await pc.fs.createFolder("附件");
    await pc.fs.create("附件/说明.md", "普通笔记");
    assert.deepEqual(await check(["附件"]), visible);
    const rootExcluded = await check(["journal/2026-06"]);
    assert.deepEqual(await check([]), visible);
    assert.deepEqual({ monthExcluded, rootExcluded }, { monthExcluded: hidden, rootExcluded: hidden });
    assert.equal(pc.prompts.length, 1);
  } finally { await reloaded.dispose(); }
}
async function journalPrivacy() {
  const { pc, docs } = await weekFixture();
  const may = "2026-05-15", june = "2026-06-01";
  const facts = [may, june].map((date, i) => ({ date, id: "health-" + i, updatedAt: 1,
    path: "journal/" + date.slice(0, 7) + "/" + date + ".md",
    life: { mood: { kind: "calm" as const, quote: date + "很平静" }, body: [
      { kind: "sleep" as const, quality: "poor" as const, hours: 5 + i, quote: "昨晚没睡好" },
      { kind: "exercise" as const, activity: i ? "游泳" : "慢跑", quote: "运动" },
      { kind: "weight" as const, kg: 58 + i, quote: "体重" }] } }));
  await pc.fs.createFolder("journal/2026-05");
  for (const row of facts) await pc.fs.create(row.path, row.life.mood.quote);
  pc.host.journals = () => pc.settings.diaryOrganizerEnabled ? [...docs, ...facts] : [];
  pc.host.diaryPersona = () => ({ results: { "2026-06": { month: "2026-06", type: "ESTJ", name: "测试人格",
    summary: "六月", keywords: [], entries: 10, generatedAt: 1, model: "demo",
    dims: [..."ESTJ"].map(letter => ({ letter, percent: 60, quotes: [] })) } }, seen: [] });
  const scope = { excludedFolders: [] as string[] };
  Object.assign(pc.settings, { cloudSync: scope });
  const store = new LifeInsightsStore(pc.fs, "plugin", "pc", () => true);
  const diary = emptyDiary();
  diary.policy = { device: "pc", value: false, at: 1 };
  diary.completed[june] = "done";
  for (const [id, sourceDay] of [["jot-may", may], ["jot-june", june], ["chat", june]]) {
    diary.signals.push({ id, sourceDay, day: sourceDay === june ? "2026-05-31" : sourceDay,
      source: id === "chat" ? "chat" : "jot", updatedAt: 1, corrected: false, mood: "joy" });
  }
  await store.save({ ...await store.load(), diary });
  const mirror = async () => JSON.parse(await pc.fs.read(deviceDir("pc") + "/life-insights.json")).state;
  const service = await pc.start();
  try {
    await service.refreshInsights();
    const fact = (await snapshot(service)).conclusions[0];
    await service.correctConclusion({ id: fact.id, revision: fact.revision, text: "仅在本地的修正", remember: false });
    for (const enabled of [true, false]) {
      pc.settings.diaryOrganizerEnabled = enabled;
      service.schedule(); await service.flush();
      const original = await mirror(), local = await snapshot(service);
      assert.ok(original.week && original.diaryPersona && original.changes.length === 1);
      assert.equal(original.bodyRecords.length, enabled ? 4 : 0);
      for (const [folder, excluded] of [["journal", "journal"], ["journal", "journal/2026-06"], ["", "journal/2026-06"]]) {
        pc.options.folder = folder;
        pc.options.format = folder ? "YYYY-MM/YYYY-MM-DD" : "[journal]/YYYY-MM/YYYY-MM-DD";
        scope.excludedFolders = [excluded];
        await service.refreshCloudScope();
        const shared = await mirror(), onlyJune = excluded !== "journal";
        assert.deepEqual(shared.signals, original.signals.filter(s => s.source === "chat" || onlyJune && s.sourceDay === may));
        assert.deepEqual(shared.bodyRecords, original.bodyRecords.filter(r => onlyJune && r.date === may));
        assert.ok(!shared.week && !shared.diaryPersona && !shared.changes);
        assert.doesNotMatch(JSON.stringify(shared), /仅在本地的修正|游泳|六月|2026-06-01很平静/);
        for (const key of ["diary", "conversations", "writing"]) assert.deepEqual(shared[key], original[key]);
        const kept = await snapshot(service);
        assert.deepEqual(kept.days, local.days); assert.deepEqual(kept.conclusions, local.conclusions);
        assert.deepEqual(kept.diaryPersona, local.diaryPersona); assert.deepEqual(kept.bodyRecords, local.bodyRecords);
        scope.excludedFolders = [];
        await service.refreshCloudScope(); assert.deepEqual(await mirror(), original);
        console.log("journalPrivacy", { enabled, folder, excluded, retained: shared.signals.map(s => s.id), body: shared.bodyRecords.length });
      }
    }
  } finally { await service.dispose(); }
}
async function emptyFootprint() {
  const f = lifeFixture(), date = "2026-06-15";
  const events = [SYNC_README, deviceDir("pc") + "/internal.md"].map(path => ({ path, date, kind: "created" as const, at: +f.flags.now }));
  f.host.activity.snapshot = () => ({ startedAt: 1, events, error: "" });
  const service = await f.start();
  try {
    const empty = (await snapshot(service)).footprint;
    assert.deepEqual([empty.recordedDays, empty.activeDaysThisYear, empty.days.length], [0, 0, 0]);
    events.push({ ...events[0], path: "EchoInk/同步数据备份/README.md" });
    service.invalidate();
    const first = (await snapshot(service)).footprint;
    assert.equal(first.recordedDays, 1);
    assert.equal(first.days[0].notes, 1);
  } finally { await service.dispose(); }
}
async function workOnly() {
  const { pc } = await weekFixture();
  const start = window.setTimeout;
  const checks: number[] = [];
  window.setTimeout = ((handler, delay, ...args) => {
    if (delay === 125_000 || delay === 1500) checks.push(delay);
    return start(handler, delay, ...args);
  }) as typeof window.setTimeout;
  const service = await pc.start();
  try {
    await snapshot(service);
    service.visibility(false); service.visibility(true);
    pc.flags.account++; pc.accountChanged();
    service.note(deviceDir("phone") + "/life-watch.json");
    assert.deepEqual(checks, [], "no Life analysis queued by startup, focus, account or sync");
    assert.equal(pc.prompts.length, 0);
  } finally { window.setTimeout = start; await service.dispose(); }
}
async function completedDays() {
  const { pc } = await weekFixture();
  pc.host.activity.snapshot = () => ({ startedAt: 1, events: [], error: "", touches: [
    { date: "2026-06-17", hour: 12, at: pc.flags.now.getTime(), path: "today.md" }] });
  const service = await pc.start();
  try {
    await service.refreshInsights();
    pc.flags.now.setMinutes(35); await service.refreshInsights();
    assert.equal(pc.prompts.length, 1);
    assert.deepEqual(JSON.parse(pc.prompts[0]).days.map(d => d.date), ["2026-06-15", "2026-06-16"]);
    pc.host.activity.snapshot = () => ({ startedAt: 1, events: [], error: "", touches: [
      { date: "2026-06-16", hour: 22, at: new Date(2026, 5, 16, 22, 2).getTime(), path: "late.md" }] });
    await service.refreshInsights(); assert.equal(pc.prompts.length, 1);
    const original = (await snapshot(service)).conclusions[0];
    await service.correctConclusion({ id: original.id, revision: original.revision, mood: "calm", remember: false });
    await service.refreshInsights(); await service.refreshInsights();
    assert.equal(pc.prompts.length, 2);
    pc.flags.now.setDate(18);
    await service.refreshInsights(); assert.equal(pc.prompts.length, 2);
  } finally { await service.dispose(); }
}
async function monday() {
  const { pc } = await weekFixture();
  pc.flags.now = new Date(2026, 5, 22, 9); pc.host.account = () => null;
  const service = await pc.start();
  try {
    await service.refreshInsights();
    const result = (await snapshot(service)).conclusions[0];
    assert.equal(result?.weekStart, "2026-06-15"); assert.equal(result.weekEnd, "2026-06-21");
  } finally { await service.dispose(); }
}
async function pair() {
  const { pc, phone, response } = await weekFixture();
  const desktop = await pc.start(), mobile = await phone.start();
  try {
    await desktop.refreshInsights();
    mobile.schedule(); await mobile.flush();
    const [first] = (await snapshot(mobile)).conclusions;
    await mobile.correctConclusion({ id: first.id, revision: first.revision, mood: "calm", remember: false });
    const [edited] = (await snapshot(mobile)).conclusions;
    assert.equal(edited?.mood, "calm");
    await mobile.undoCorrection(edited.correctionId!);
    response.mood = "不应产生的第二句";
    await mobile.refreshInsights();
    assert.equal(pc.prompts.length + phone.prompts.length, 1);
    assert.deepEqual((await snapshot(mobile)).conclusions, (await snapshot(desktop)).conclusions);
  } finally { await desktop.dispose(); await mobile.dispose(); }
}
async function mobileEvidence() {
  const { pc, phone, docs } = await weekFixture();
  const desktop = await pc.start(), mobile = await phone.start();
  try {
    await desktop.setAutoDiary(true);
    mobile.schedule(); await mobile.flush();
    assert.equal((await mobile.read()).autoDiaryWriterId, "pc");
    const days = (await snapshot(mobile)).days;
    const refs = days[0].evidence;
    assert.equal(await mobile.readEvidence(refs.find(e => e.topic === "mood")!.id), docs[0].life.mood.quote);
    const sleep = refs.find(e => e.topic === "sleep")!;
    assert.equal(await mobile.readEvidence(sleep.id), "昨晚没睡好");
    let opened = "";
    phone.app.workspace.getLeaf = () => ({ openFile: async file => { opened = file.path; } });
    await mobile.openEvidence(sleep.id); assert.equal(opened, docs[1].path);
    await mobile.refreshInsights();
    assert.deepEqual(JSON.parse(phone.prompts[0]).days[0].sleepQuotes, ["昨晚没睡好"]);
    assert.doesNotMatch(await pc.fs.read(deviceDir("pc") + "/life-insights.json"), /不应复制的正文|\.md/);
  } finally { await desktop.dispose(); await mobile.dispose(); }
}
async function category(kind = "anxious") {
  const { pc, response } = await weekFixture();
  response.moodKind = kind;
  const service = await pc.start();
  try {
    await service.refreshInsights();
    const original = (await snapshot(service)).conclusions[0];
    await service.correctConclusion({ id: original.id, revision: original.revision, mood: "calm", remember: false });
    const result = await snapshot(service);
    assert.deepEqual(result.days.map(d => d.mood), [kind ? "calm" : "anxious", "joy"]);
    assert.equal(result.conclusions[0].text, "");
    await service.undoCorrection(result.conclusions[0].correctionId!);
    const restored = await snapshot(service);
    assert.deepEqual(restored.days.map(d => d.mood), ["anxious", "joy"]);
    assert.deepEqual(restored.conclusions[0], original);
  } finally { await service.dispose(); }
}
async function morning() {
  const f = lifeFixture();
  f.settings.workbenchLife.watchEnabled = true;
  f.flags.pro = true; f.flags.now.setHours(8);
  const items: unknown[] = [];
  let reads = 0;
  f.host.watch = { owner: () => "free-trial", subscriptions: () => [], english: () => false, inbox: () => "inbox",
    topics: async () => [], profile: async () => [], sources: () => { reads++; return {
      service: { async load() { return { kind: "ready", feed: { items } }; } }, rss: { async load() { return []; } } } as never; } };
  f.host.model.generate = async (_, prompt) => { f.prompts.push(prompt); return '{"items":[]}'; };
  const service = await f.start();
  try {
    await service.refreshInsights();
    assert.equal(await f.fs.exists(deviceDir("pc") + "/life-watch.json"), false);
    for (const hour of [10, 25, -1]) items.push({ id: String(hour), title: "新闻" + hour, url: "https://example.org/" + hour,
      publishedAt: new Date(+f.flags.now - hour * 3600000).toISOString(), source: "资讯", summary: "" });
    await service.refreshInsights(); await service.refreshInsights();
    assert.deepEqual([reads, f.prompts.length], [2, 1]);
    assert.deepEqual(JSON.parse(f.prompts[0]).candidates.map(row => row.title), ["新闻10"]);
  } finally { await service.dispose(); }
}
async function writingOnly(enabled: boolean) {
  const f = lifeFixture();
  f.settings.diaryOrganizerEnabled = enabled;
  f.host.activity.snapshot = () => ({ startedAt: 1, events: [], error: "", touches: [
    { date: "2026-06-14", hour: 22, at: new Date(2026, 5, 14, 22, 2).getTime(), path: "note.md" }] });
  const service = await f.start();
  try {
    await service.refreshInsights();
    assert.equal(f.prompts.length, 0);
    const week = (examples: number) => weekInput([], "2026-06-15", [{ date: "2026-06-14", kind: "exercise", activity: "散步" }],
      Array.from({ length: examples }, (_, i) => ({ id: String(i), text: "记录感受" })), async () => null);
    assert.equal((await week(0)).needed, false);
    assert.equal((await week(3)).needed, true);
  } finally { await service.dispose(); }
}
async function weeklyConsent() {
  const { pc, phone } = await weekFixture();
  const desktop = await pc.start(), mobile = await phone.start();
  try {
    await mobile.refreshInsights();
    assert.equal(phone.prompts.length, 0, "synced mood alone does not authorize analysis");
    await desktop.refreshInsights();
    const previous = (await snapshot(desktop)).conclusions;
    assert.equal(pc.prompts.length, 1); assert.ok(previous.length);
    pc.settings.diaryOrganizerEnabled = false;
    pc.host.journals = () => [];
    for (const device of [pc, phone]) device.flags.now.setDate(18);
    mobile.schedule(); await mobile.flush();
    for (const service of [mobile, desktop]) {
      await service.refreshInsights();
      assert.deepEqual((await snapshot(service)).conclusions, previous);
    }
    assert.deepEqual([pc.prompts.length, phone.prompts.length], [1, 0]);
  } finally { await desktop.dispose(); await mobile.dispose(); }
}
export async function run() {
  const tests = { cancelWatch, bothOffWriting: () => writingOnly(false), enabledWritingOnly: () => writingOnly(true), weeklyConsent,
    journalScope, journalPrivacy, emptyFootprint, workOnly, learning, completedDays, monday, pair, mobileEvidence, category, noCategory: () => category(""), morning, watch };
  const failures: string[] = [];
  for (const [name, test] of Object.entries(tests)) {
    try { await test(); console.log("PASS", name); }
    catch (error) { failures.push(name); console.error("FAIL", name, (error as Error).message); }
  }
  assert.deepEqual(failures, []);
}
