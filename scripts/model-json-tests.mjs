import { usePerfBaseline } from "./perf-baseline.mjs";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { desktopNodeTestAliases, desktopNodeTestBanner } from "./desktop-node-test-host.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const baselineArgument = process.argv.find(argument => argument.startsWith("--baseline="));
const baseline = baselineArgument?.slice("--baseline=".length);
if (baselineArgument && !/^[a-f0-9]{7,40}$/iu.test(baseline ?? "")) throw new Error("Use --baseline=<commit-sha>.");
const { outputFiles } = await build({
  stdin: { contents: `
    export { parseModelJson } from "./src/core/model-json";
    export { parseDiaryCandidates } from "./src/diary-organizer/validation";
    export { parseDiaryGeneration } from "./src/english-diary/prompt";
    export { prepareGenerationOutput } from "./src/generation/output";
    export { JournalFormatService } from "./src/home/journal-format-service";
    export { parseDeepCheckupFindings } from "./src/knowledge-base/knowledge-deep-checkup";
    export { optimizeWikiFolderNames } from "./src/knowledge-base/wiki-folder-names";
    export { proposeKnowledgePreferences } from "./src/knowledge-base/knowledge-preference-wizard";
    export { organizeFinanceRows } from "./src/lifestyle/finance-import";
    export { DEFAULT_LIFESTYLE_SETTINGS } from "./src/lifestyle/settings";
    export { PersonalMemoryCorrectionService } from "./src/plugin/personal-memory-correction-service";
    export { parseUserProfileDreamCandidates } from "./src/harness/memory/dream-profile-core";
    export { USER_PROFILE_SLOTS } from "./src/harness/memory/user-profile-core";
    export { selectMemoryDirectory } from "./src/harness/memory/memory-directory-selector";
    export { TFile, TFolder } from "obsidian";
  `, resolveDir: root },
  banner: desktopNodeTestBanner, alias: desktopNodeTestAliases,
  loader: { ".md": "text", ".svg": "dataurl" },
  plugins: baseline ? [{ name: "original-model-response-readers", setup(plugin) {
    usePerfBaseline(plugin, baseline, /\/(diary-organizer\/validation|english-diary\/prompt|generation\/request|home\/journal-format-service|knowledge-base\/(knowledge-deep-checkup|wiki-folder-names))\.ts$/);
  } }] : [],
  bundle: true, platform: "node", target: "node22", format: "esm", write: false
});
const { parseModelJson, parseDiaryCandidates, parseDiaryGeneration, prepareGenerationOutput, JournalFormatService,
  parseDeepCheckupFindings, optimizeWikiFolderNames, proposeKnowledgePreferences, organizeFinanceRows, DEFAULT_LIFESTYLE_SETTINGS,
  PersonalMemoryCorrectionService, parseUserProfileDreamCandidates, USER_PROFILE_SLOTS, selectMemoryDirectory, TFile, TFolder } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].contents).toString("base64")}`
);

const fence = "```";
const wrapped = value => `结果如下。\r\n\r\n${fence} JSON  \r\n${JSON.stringify(value)}\r\n${fence}\r\n\r\n以上是本轮结果。`;
const candidate = { type: "todo", text: "还书", quote: "借来的书要归还" };
const entry = "借来的书要归还";
const blocks = [{ id: "entry", start: 0, end: entry.length, text: entry }];
const privacy = { rules: [{ blockId: "entry", mode: "translate" }] };
const translation = { blocks: [{ id: "entry", english: "I need to return the books I borrowed.", alignments: [] }], expressions: [] };
const request = { outputKind: "markdown", template: { name: "读书总结" }, createdAt: "2026-09-06T12:00:00.000Z" };
const report = { title: "笔记", markdown: `内容中的代码围栏应原样保留。\n${fence}text\n例子\n${fence}` };
const doc = { path: "Wiki/读书.md", domain: "读书", content: "上周三的借阅要求现在已经变化。", revision: "r1", notDuplicates: [], outdatedHandled: false };
const finding = { kind: "outdated", paths: [doc.path], reason: "原说明可能已经过时。", evidence: [{ path: doc.path, quote: doc.content }] };

async function wikiRename(response) {
  const folders = new Set(["botany"]);
  const result = await optimizeWikiFolderNames({
    folders: () => [...folders].map(path => ({ path, titles: ["识别植物"] })),
    generate: async () => response,
    exists: path => folders.has(path),
    unsafeReason: () => null,
    async rename(from, to) { assert.ok(folders.delete(from)); folders.add(to); }
  });
  return { ...result, folders: [...folders] };
}

const diaryPath = "Daily/读书杂记.md";
const diaryDate = "2026-09-06";
function journalService(response) {
  const folder = Object.assign(new TFolder(), { path: "Daily" });
  const file = Object.assign(new TFile(diaryPath), { basename: "读书杂记", stat: { mtime: 1, size: 60 } });
  const app = {
    vault: {
      adapter: { async exists() { return false; } },
      getRoot: () => ({ children: [folder] }),
      getMarkdownFiles: () => [file], getFiles: () => [file], getAllLoadedFiles: () => [folder, file],
      getAbstractFileByPath: path => path === folder.path ? folder : path === file.path ? file : null,
      async read() { return `这是记录于 ${diaryDate} 的日记。`; }
    },
    metadataCache: { getFileCache: () => ({}) }
  };
  return new JournalFormatService(app, { directory: ".unused", settings: () => ({ journalDirectory: folder.path }), model: () => "fixture",
    generate: async () => response, changed() {} });
}

const journalReply = { id: diaryPath, date: diaryDate, evidence: diaryDate };
if (baseline) {
  assert.throws(() => parseDiaryCandidates(wrapped({ candidates: [candidate] })), SyntaxError);
  assert.throws(() => parseDiaryGeneration(wrapped(translation), entry, blocks, privacy), { code: "english_diary_invalid_result" });
  assert.throws(() => prepareGenerationOutput(request, [], wrapped(report)), /模型未返回有效内容/u);
  assert.throws(() => parseDeepCheckupFindings(wrapped([finding]), [doc]), SyntaxError);
  assert.deepEqual((await wikiRename(wrapped({ 0: "植物学" }))).folders, ["botany"]);
  const journal = journalService(wrapped(journalReply));
  await journal.preview();
  await assert.rejects(journal.identify(), SyntaxError);
  console.log(`Confirmed the model reply wrapper failed in six existing paths at ${baseline}`);
} else {
  const data = { title: "例子", markdown: report.markdown, items: [true, null, 7] };
  const body = JSON.stringify(data, null, 2);
  const plain = JSON.stringify(data);
  for (const raw of [
    `说明\n${body}`, `结果如下。\r\n  ${body}\r\n已完成。`, `${body}\n任务完成`,
    `\uFEFF  ${body}\r\n`, wrapped(data), `${fence}\n${body}\n${fence}`, `${fence}JsOn${plain}${fence}`,
    `${fence}json\n\uFEFF${body}\n${fence}`, `说明\n${fence}json\n\u00A0${body}\u00A0\n${fence}\n已完成`,
    `说明\n~~~~ json\n${body}\n~~~~~\n已完成`, `${fence}json\n${body}`, `${body}\n${fence}`
  ]) assert.deepEqual(parseModelJson(raw), data);
  assert.equal(parseModelJson("null"), null);
  assert.equal(parseModelJson(`${fence}\nfalse\n${fence}`), false);

  for (const invalid of [
    `${fence}json\n{"title":\n${fence}`, `说明\n${fence}json\n${body}`, `示例 ${body}`, `${body} 无效结尾`, `${body}\n${body}`,
    `说明\n{"items":\n${body}\n`, `结果\ntrue\n${body}`, `${body}\nfalse`,
    `${wrapped(data)}\n${wrapped(data)}`, `另一份结果：{"title": "别的结果"}\n${wrapped(data)}`,
    `另一份结果\ntrue\n${fence}json\n${body}\n${fence}`, `结果\n${fence}json\n${body}\n~~~`,
    `${fence}javascript\n${body}\n${fence}`, `${fence}json\n{"items":[1,]}\n${fence}`
  ]) assert.throws(() => parseModelJson(invalid), SyntaxError);

  assert.deepEqual(parseDiaryCandidates(wrapped({ candidates: [candidate] })), [candidate]);
  assert.deepEqual(parseDiaryCandidates("已整理完毕。\n" + JSON.stringify({ candidates: [candidate] })), [candidate]);
  assert.deepEqual(parseModelJson("结果\n" + JSON.stringify([data]) + "\n本次结束"), [data]);
  assert.throws(() => parseDiaryCandidates(wrapped({ results: [candidate] })), /缺少 candidates 数组/u);
  assert.equal(parseDiaryGeneration(wrapped(translation), entry, blocks, privacy).english, translation.blocks[0].english);
  assert.throws(() => parseDiaryGeneration(wrapped({ ...translation, blocks: [] }), entry, blocks, privacy), { code: "english_diary_invalid_result" });
  assert.ok(prepareGenerationOutput(request, [], wrapped(report)).content.includes(report.markdown));
  assert.throws(() => prepareGenerationOutput(request, [], wrapped({ markdown: "缺标题" })), /报告格式无效/u);
  assert.throws(() => prepareGenerationOutput(request, [], `${wrapped(report)}\n${wrapped(report)}`), /模型未返回有效内容/u);
  const findings = parseDeepCheckupFindings(wrapped([finding, { ...finding, evidence: [{ path: doc.path, quote: "这段长引文没有出现在原文里。" }] }]), [doc]);
  assert.equal(findings.findings.length, 1);
  assert.match(findings.discarded[0], /无法在原文中找到/u);
  assert.throws(() => parseDeepCheckupFindings(wrapped({ findings: [] }), [doc]), /不是发现列表/u);
  assert.deepEqual((await wikiRename(wrapped({ 0: "植物学" }))).folders, ["植物学（botany）"]);
  const invalidName = await wikiRename(wrapped({ 0: "不合法/路径" }));
  assert.deepEqual(invalidName.folders, ["botany"]);
  assert.match(invalidName.skipped[0].reason, /合法中文名称/u);
  const ambiguousName = await wikiRename(`${wrapped({ 0: "植物学" })}\n${wrapped({ 0: "植物研究" })}`);
  assert.deepEqual(ambiguousName.folders, ["botany"]);
  assert.match(ambiguousName.skipped[0].reason, /未返回有效目录名称/u);
  const journal = journalService(wrapped(journalReply));
  await journal.preview();
  await journal.identify();
  assert.deepEqual(journal.identified, [{ from: diaryPath, to: `Daily/${diaryDate}.md`, evidence: diaryDate }]);
  const unsupported = journalService(wrapped({ ...journalReply, evidence: `并不存在的引文包括日期 ${diaryDate}` }));
  await unsupported.preview();
  await unsupported.identify();
  assert.deepEqual(unsupported.identified, [{ from: diaryPath }]);

  const signal = new AbortController().signal;
  const preference = { granularity: ["保留事实。", "分清层级。"], expression: ["结论简洁。", "保留依据。"] };
  const baseline = { content: "## 其他偏好\n保留这里。\n", revision: "r1" };
  const wizard = raw => proposeKnowledgePreferences({ available: () => true, generate: async () => raw }, baseline, "study", "zh-CN", signal);
  const draft = await wizard(wrapped(preference));
  assert.equal(draft.expectedRevision, "r1");
  assert.match(draft.content, /保留这里。/u);
  assert.match(draft.content, /- 保留事实。\n- 分清层级。/u);
  await assert.rejects(wizard(wrapped({ ...preference, expression: ["只有一条"] })), /结果不完整/u);

  const correction = { title: "新标题", content: "更精确的原意。", recallWhen: "核对旧说法时" };
  const preview = raw => new PersonalMemoryCorrectionService({ generateCorrection: async () => raw })
    .generatePreview({ record: { kind: "fact", title: "旧标题", content: "原意。", recallWhen: "核对时" }, correction: "说法需要更准确。" });
  assert.deepEqual(await preview(wrapped(correction)), correction);
  await assert.rejects(preview(wrapped({ ...correction, source: "不得改来源" })), /personal_memory_correction_/u);
  await assert.rejects(preview(`${wrapped(correction)}\n${wrapped(correction)}`), /personal_memory_correction_/u);

  const slot = USER_PROFILE_SLOTS[0], profile = { section: slot.section, profileKey: slot.profileKey, text: "已确认的稳定信息。" };
  assert.deepEqual(parseUserProfileDreamCandidates(wrapped({ userProfileItems: [profile] })), [profile]);
  assert.deepEqual(parseUserProfileDreamCandidates("no_change"), []);
  assert.throws(() => parseUserProfileDreamCandidates(wrapped({ userProfileItems: [{ ...profile, profileKey: "unknown_slot" }] })), /画像分类/u);

  const recall = raw => selectMemoryDirectory({ entries: [{ id: "memo-1", title: "施工图保管", recallWhen: "找施工图时", activity: 0 }],
    query: "施工图在哪里？", modelInputBudget: 20_000, memoryMode: "normal", signal, llm: { call: async () => ({ text: raw }) } });
  assert.deepEqual((await recall(wrapped(["memo-1", "invented-id"]))).ids, ["memo-1"]);
  assert.equal((await recall(`${wrapped(["memo-1"])}\n${wrapped([])}`)).status, "fallback");

  const bill = { entry: { source: "fixture", sourceId: "safe-1", kind: "expense", status: "completed", amountCents: 1234, merchant: "商家", category: "其他", account: "账户", description: "原账单" },
    sourceFields: { counterparty: "商家", product: "午餐", transactionType: "支付", paymentMethod: "账户" } };
  const finance = raw => organizeFinanceRows([bill], DEFAULT_LIFESTYLE_SETTINGS.finance, [], { generate: async () => raw, skillContent: "只整理。", signal });
  const organized = await finance(wrapped({ rows: [{ ref: 0, category: "餐饮", description: "午餐整理", amountCents: 9000 }] }));
  assert.equal(organized.rows[0].entry.category, "餐饮");
  assert.equal(organized.rows[0].entry.amountCents, bill.entry.amountCents);
  assert.equal(bill.entry.description, "原账单");
  const ambiguousBill = await finance(`${wrapped({ rows: [] })}\n${wrapped({ rows: [] })}`);
  assert.equal(ambiguousBill.rows[0].entry.description, bill.entry.description);
  assert.match(ambiguousBill.warnings[0], /未完成智能整理/u);
  console.log("PASS shared model JSON envelopes, ambiguous/incomplete responses, eleven caller paths and existing business validation");
}
