import assert from "node:assert/strict";
import { appendAuto, appendJot, parseJournal, userJournal, AUTO_START } from "../diary-organizer/journal-sections";
import { journalBodyText } from "../home/diary-persona-core";
import { noteWordCount } from "../home/life/word-count";

const AUTO_END = "%% echoink-auto-diary:end:3-abc-123 %%";
const summary = "记得交房租，花了 30 元。";
function sections() {
  for (const text of ["原文", "\uFEFF---\r\nfoo: 1\r\n---\r\n# 标题\r\n手写\r\n", "手写\n\n", "~~~md\n" + AUTO_START + "\n" + AUTO_END + "\n~~~"]) {
    const full = appendAuto(text, summary);
    const block = full.slice(text.length).trim().split(/\r?\n/u);
    assert.deepEqual(block.slice(0, -1), [AUTO_START, "## 今日小结", summary, ""]);
    assert.match(block.at(-1)!, /^%% echoink-auto-diary:end:[a-z0-9]+-[a-z0-9]+-[a-z0-9]+ %%$/u);
    assert.equal(userJournal(full), text);
    assert.equal(journalBodyText(full), journalBodyText(text));
    assert.equal(noteWordCount(full), noteWordCount(text));
    assert.equal(appendAuto(full, summary), full);
    assert.equal(parseJournal(full).pure, false);
  }
  for (const broken of [AUTO_START, AUTO_END, [AUTO_END, AUTO_START].join("\n"), [AUTO_START, AUTO_END, AUTO_START, AUTO_END].join("\n")]) {
    assert.throws(() => appendAuto(broken, summary));
    assert.throws(() => appendJot(broken, "10:02", "新内容"));
    assert.equal(userJournal(broken), "");
  }
  const prior = "## 随记\n- 10:00 原来的随记";
  const saved = appendAuto(prior, summary);
  const withJot = appendJot(saved, "12:15", "后来补的一条");
  assert.equal(withJot, prior + "\n- 12:15 后来补的一条" + saved.slice(prior.length));
  assert.equal(userJournal(withJot), prior + "\n- 12:15 后来补的一条");
  const template = "\uFEFF---\r\nkeep: true\r\n---\r\n# 今天\r\n模板提示";
  const pure = appendAuto(template, summary, true);
  assert.ok(parseJournal(pure).pure);
  assert.equal(userJournal(pure), "");
  assert.equal(noteWordCount(pure), 0);
  const mixed = appendJot(pure, "03:30", "第一行\n第二行");
  assert.ok(mixed.includes("keep: true\r\n")); assert.ok(!mixed.includes("echoink-auto-diary: true"));
  assert.deepEqual(parseJournal(mixed).jots, [{ time: "03:30", text: "第一行\n第二行" }]);
  assert.ok(!userJournal(mixed).includes(summary));
  assert.equal(appendJot("## 随记\n- 10:00 一\n## 其它\n结束", "10:01", "二"), "## 随记\n- 10:00 一\n- 10:01 二\n## 其它\n结束");
}
export async function run() { sections(); await edits(); await scheduling(); await journalAndRecovery(); await devices(); await failedToggle(); await retries(); console.log("PASS auto diary: boundaries, templates, edits, concurrency, 7-day limit, recovery, cancellation, privacy, device ownership"); }

import { day, lifeFixture, LifeVault, snapshot } from "./life-fixture";
import { shiftDay } from "../home/life/day";
import { JournalWriter } from "../diary-organizer/journal-writer";
import { AutoDiary } from "../diary-organizer/auto-diary";
import { HomeWorkbenchDataService } from "../home/home-workbench-data";
import { journalStats } from "../home/journal-stats";
import { SyncConversationWriter } from "../sync/conversations";
import { deviceDir } from "../sync/types";
import { SyncDeviceStore } from "../sync/device-store";

const path = "journal/2026-06/2026-06-14.md";
async function journalAndRecovery() {
  const f = lifeFixture();
  await f.fs.createFolder("journal");
  f.options.template = "templates/custom";
  await f.fs.create("templates/custom.md", "\uFEFF---\r\nkeep: 1\r\n---\r\n{{date:YYYY-MM-DD}}，{{title}}\r\n模板");
  f.flags.xiaoecho = true;
  const service = await f.start();
  try {
    f.add(service);
    await service.setAutoDiary(true);
    assert.equal((await service.read()).isXiaoecho, true);
    await Promise.all([service.retryAutoDiary(day), service.retryAutoDiary(day)]);
    assert.equal(f.prompts.length, 1);
    assert.doesNotMatch(await f.fs.read(deviceDir("pc") + "/life-insights.json"), /我很焦虑|昨晚没睡好/u);
    const content = await f.fs.read(path);
    assert.ok(content.includes("2026-06-14，2026-06-14"));
    assert.equal(parseJournal(content).pure, true);
    assert.equal(userJournal(content), "");
    assert.equal(journalBodyText(content), "");
    assert.equal((await snapshot(service)).autoOnlyPaths[0], path);
    assert.equal((await snapshot(service)).footprint.days[0].journals, 0);
    assert.equal(f.events.length, 0);
    const data = await new HomeWorkbenchDataService(f.app as never).buildJournalRecords();
    assert.equal(journalStats(data.records, "journal", f.options.format, f.flags.now).currentYearCount, 0);
    assert.equal((await snapshot(service)).days.find(d => d.day === day)?.mood, "anxious");
    assert.equal((await snapshot(service)).days.find(d => d.day === shiftDay(day, -1))?.sleep?.quality, "poor");
    await service.dismissAutoDiaryStatus();
    assert.equal((await service.read()).autoDiary.state, "idle");
    const manual = content + "\r\n自己补的一句";
    await f.fs.write(path, manual);
    await new JournalWriter(f.app as never, () => f.settings as never).recordChange(path, () => {});
    assert.equal(await f.fs.read(path), manual); assert.equal(parseJournal(manual).pure, false);
    await f.fs.write(path, content.replace(summary, "我改过"));
    await service.retryAutoDiary(day);
    assert.ok((await f.fs.read(path)).includes("我改过"));
    await f.fs.write(path, "删掉小结后留下的手写内容");
    await service.retryAutoDiary(day);
    assert.equal(await f.fs.read(path), "删掉小结后留下的手写内容");
    f.fs.removeNote(path); await service.retryAutoDiary(day);
    assert.equal(await f.fs.exists(path), false);
    assert.equal(f.prompts.length, 1);
    await f.fs.create(path, content);
  } finally { await service.dispose(); }
  // Simulate a stop after the note write, before the completion receipt.
  const indexPath = "plugin/devices/pc/life-insights.v1.json";
  const index = JSON.parse(await f.fs.read(indexPath)); index.diary.completed = {}; await f.fs.write(indexPath, JSON.stringify(index));
  const restored = await f.start();
  try {
    await restored.retryAutoDiary(day);
    assert.equal(f.prompts.length, 1); assert.equal((await restored.read()).autoDiary.state, "done");
    f.flags.now = new Date(2026, 5, 15, 3, 30);
    const saved = await restored.saveJot("记一条\n正文");
    assert.equal(saved.day, day); assert.equal(saved.path, path);
    const result = await f.fs.read(path);
    assert.equal(parseJournal(result).pure, false); assert.match(result, /- 03:30 记一条\r\n  正文/u);
    assert.equal((await snapshot(restored)).footprint.days[0].jots, 1);
    assert.equal((await snapshot(restored)).footprint.days[0].journals, 1);
  } finally { await restored.dispose(); }
}
async function edits() {
  const f = lifeFixture();
  await f.fs.createFolder("journal");
  f.options.format = "YYYY/MM/YYYY.MM.DD";
  const writer = new JournalWriter(f.app as never, () => f.settings as never);
  const file = await f.fs.create("journal/2026/06/2026.06.14.md", "保留原文");
  const editor = { getValue: () => "最新内容" };
  f.editors.push({ view: { file, editor, save: async () => f.fs.write(file.path, editor.getValue()) } });
  const target = await writer.inspect(day);
  assert.equal(target.content, "最新内容");
  await f.fs.write(file.path, "又改过");
  f.editors.length = 0;
  await assert.rejects(writer.summary(target, summary, () => {}));
  assert.equal(await f.fs.read(file.path), "又改过");
  f.editors.push({ view: { file, editor, save: async () => {} } });
  await assert.rejects(writer.jot(day, "10:00", "不能覆盖", () => {}));
  assert.equal(await f.fs.read(file.path), "又改过");
  f.editors.length = 0;
  for (const invalid of [AUTO_END, AUTO_START, [AUTO_START, AUTO_START, AUTO_END].join("\n"), [AUTO_END, AUTO_START].join("\n")]) {
    await f.fs.write(file.path, invalid);
    await assert.rejects(writer.inspect(day)); assert.equal(await f.fs.read(file.path), invalid);
  }
}
async function scheduling() {
  const f = lifeFixture();
  await f.fs.createFolder("journal");
  const auto = new AutoDiary({ device: "pc", writer: new JournalWriter(f.app as never, () => f.settings as never), now: () => f.flags.now,
    model: f.host.model, change: async () => {}, ready: async () => {}, refresh: async () => {}, notify: () => {},
    todos: async () => [], examples: () => [], materials: async d => d === day ? [] : [{ source: "chat", text: d, id: "id" }] });
  await auto.enable(true); f.flags.busy = true; await auto.run(); assert.equal(f.prompts.length, 0);
  f.flags.busy = false; await Promise.all([auto.run(), auto.run()]);
  assert.equal(f.prompts.length, 6);
  for (let i = 0; i < 10; i++) assert.equal(!!auto.state.completed[shiftDay(day, -i)], i > 0 && i < 7);
  assert.equal(await f.fs.exists(path), false); auto.dispose();
  for (const action of ["exclude", "off"]) {
    const fx = lifeFixture(); await fx.fs.createFolder("journal");
    const service = await fx.start();
    try {
      fx.add(service); await service.setAutoDiary(true);
      fx.host.model.generate = async () => {
        if (action === "exclude") await service.setConversationExcluded("chat", true);
        else await service.setAutoDiary(false);
        return JSON.stringify({ summary: "不能写" });
      };
      await service.retryAutoDiary(day);
      assert.equal(await fx.fs.exists(path), false);
    } finally { await service.dispose(); }
  }
}
async function devices() {
  const fs = new LifeVault(); await fs.createFolder("journal");
  const pc = lifeFixture(fs, "pc"), phone = lifeFixture(fs, "phone");
  const first = await pc.start(), second = await phone.start();
  try {
    await first.setAutoDiary(true); second.schedule(); await second.flush();
    assert.equal((await second.read()).isAutoDiaryWriter, false);
    await second.useThisDeviceForAutoDiary(); first.schedule(); await first.flush();
    assert.equal((await first.read()).autoDiaryWriterId, "phone");
    await first.retryAutoDiary(day); assert.equal(pc.prompts.length, 0);
    const device = new SyncDeviceStore({ fs, deviceId: "pc", deviceName: "桌面", deviceKind: "desktop" });
    const at = new Date(day + "T11:00:00").getTime();
    await new SyncConversationWriter({ fs, device }).export({ id: "source", title: "旧标题", agentId: "sol", status: "active", createdAt: at, updatedAt: at,
      messages: [{ id: "one", role: "user", text: "只取这句", at, lifeAt: at }, { id: "job", role: "user", text: "后台", at }] });
    await second.retryAutoDiary(day);
    assert.equal(phone.prompts.length, 1); assert.match(phone.prompts[0], /只取这句/u); assert.doesNotMatch(phone.prompts[0], /后台/u);
  } finally { await first.dispose(); await second.dispose(); }
}
async function failedToggle() {
  const f = lifeFixture();
  await f.fs.createFolder("journal");
  const service = await f.start();
  const run = async () => {
    service.visibility(false); service.visibility(true);
    for (let i = 0; service.diaryBusy && i < 100; i++) await new Promise(resolve => setTimeout(resolve, 4));
    assert.equal(service.diaryBusy, false);
  };
  const fail = async (value: boolean) => {
    const before = await service.read();
    const local = "plugin/devices/pc/life-insights.v1.json", mirror = deviceDir("pc") + "/life-insights.json";
    const original = JSON.parse(await f.fs.read(local)).diary;
    f.fs.failWrites = 1;
    await assert.rejects(service.setAutoDiary(value), /未能保存/u);
    const after = await service.read();
    assert.equal(after.autoDiaryEnabled, before.autoDiaryEnabled, "failed toggle must restore the enabled flag");
    assert.equal(after.autoDiaryWriterId, before.autoDiaryWriterId);
    assert.deepEqual(after.autoDiary, before.autoDiary, "failed toggle must restore the previous notice");
    service.schedule(); await service.flush();
    const saved = JSON.parse(await f.fs.read(local)).diary;
    assert.deepEqual(saved.policy, original.policy);
    assert.deepEqual(saved.notice, original.notice);
    assert.deepEqual(JSON.parse(await f.fs.read(mirror)).state.diary.policy, original.policy);
  };
  try {
    f.add(service); await service.flush();
    await fail(true); await run();
    assert.equal(f.prompts.length, 0); assert.equal(await f.fs.exists(path), false);
    await service.setAutoDiary(true); await run();
    assert.equal((await service.read()).autoDiary.state, "done");
    assert.equal(f.prompts.length, 1);
    const next = shiftDay(day, 1);
    f.add(service, next); await service.flush();
    await fail(false);
    f.flags.now.setDate(f.flags.now.getDate() + 1); await run();
    assert.equal(f.prompts.length, 2); assert.ok(await f.fs.exists(path.replace(day, next)));
    console.log("PASS failed enable stays off, failed disable restores done notice and continues, resave retains original local and mirror policy");
  } finally { await service.dispose(); }
}

async function retries() {
  const f = lifeFixture(); await f.fs.createFolder("journal");
  let calls = 0;
  const auto = new AutoDiary({ device: "pc", writer: new JournalWriter(f.app as never, () => f.settings as never), now: () => f.flags.now,
    model: { ...f.host.model, generate: async () => { calls++; if (calls <= 4) throw new Error("PRIVATE-KEY-AND-NOTE"); return JSON.stringify({ summary }); } },
    change: async () => {}, ready: async () => {}, refresh: async () => {}, notify: () => {}, todos: async () => [], examples: () => [],
    materials: async d => d === day ? [{ source: "chat", id: "a", text: "聊天" }] : [] });
  await auto.enable(true); await auto.run(); await auto.run();
  assert.equal(calls, 1); assert.doesNotMatch(JSON.stringify(auto.status), /PRIVATE/u);
  for (let i = 0; i < 6; i++) { f.flags.now = new Date(f.flags.now.getTime() + 1800000); await auto.run(); }
  assert.equal(calls, 4); await auto.run(day); assert.equal(calls, 5); assert.ok(await f.fs.exists(path));
  auto.dispose();
}
