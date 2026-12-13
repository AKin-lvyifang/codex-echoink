import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { pinyinDictionaryCompressionPlugin } from "./bundle-static-data.mjs";
import { desktopNodeTestAliases } from "./desktop-node-test-host.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const require = createRequire(import.meta.url);
const options = { bundle: true, write: false, minify: true, platform: "node", format: "cjs", target: "node22",
  alias: desktopNodeTestAliases, plugins: [pinyinDictionaryCompressionPlugin] };
const [tests, production] = await Promise.all([
  build({ ...options, stdin: { contents: 'export { runNoteMentionTests } from "./src/tests/note-mentions";', resolveDir: root } }),
  build({ ...options, stdin: { contents: 'export * from "./src/ui/codex-view/note-mentions";', resolveDir: root } })
]);
function load(bundle) {
  const fixture = { exports: {} };
  new Function("require", "module", "exports", bundle.outputFiles[0].text)(require, fixture, fixture.exports);
  return fixture.exports;
}
await load(tests).runNoteMentionTests();

const titles = [
  "重庆银行外汇额度", "都江堰大坝施工纪要", "万俟长大成人", "Amazon S3 🇯🇵 费用追踪",
  "Résumé et Café", "合同附录（审阅稿）", "𠮷野家🙂午饭", "交接事项与未决风险", "联合报税讨论",
  "租期续签确认", "极地冰芯采样", "L2 缓存取样", "病历归档", "长笛录音调整", "用电账单",
  "信息架构草图", "群访应答摘要", "〇一重", "是非得失魂落魄", "行行重行行",
  "发票影印、简体與繁體", "North Branch Follow-ups", "アート展示メモ", "React 渲染帧分析",
  "机场快线换乘", "新势力车型试驾", "R&D Protocol draft", "烘焙时间校准",
  "北方越冬植物画像", "GPU 调度设计讨论", "朝朝朝落落大方", "出差已付和待报销"
];
const topics = ["研究与测试", "客户回信", "交接清单", "排期讨论", "读后感", "合同年审", "Meeting Notes",
  "FINANCE", "案例研讨", "深夜随笔 🎧", "图片与音频", "原始记录", "Draft Notes"];
const folders = ["工作/任务", "Archive", "English/Reports", "日常备忘", "scans/2026", "notes/旅行 🗺️",
  "Clinical Review", "Café/履历", "长期计划/年度总结", "艺术与数据", "Research", "手机同步/日记"];
const separators = [" ", " • ", "-", "_", " – "];
function makeInputs(count) {
  return Array.from({ length: count }, (_, index) => {
    if (index === 0) return { fileName: "chongqingyinhang.md", vaultRelativePath: "direct/chongqingyinhang.md" };
    const a = titles[index % titles.length];
    const b = topics[Math.floor(index / titles.length) % topics.length];
    const c = titles[(index * 7 + Math.floor(index / 23)) % titles.length];
    const number = index % 11 === 0 ? String(index).replace(/\d/g, digit => "零一二三四五六七八九"[Number(digit)]) : index;
    const fileName = [a, b, number, c].join(separators[index % separators.length]) + (index % 7 ? ".md" : ".MD");
    return { fileName, vaultRelativePath: `${folders[index % folders.length]}/${index % 147}/${fileName}`,
      aliases: index % 9 === 0 ? ["安排表", topics[(index + 1) % topics.length], titles[(index + 2) % titles.length]] : [] };
  });
}
function measuredWindow(transport) {
  let longest = 0;
  let count = 0;
  const run = callback => {
    const before = performance.now();
    callback();
    longest = Math.max(longest, performance.now() - before);
    count++;
  };
  return {
    win: {
      performance,
      clearTimeout,
      // Approximate Chromium's 4 ms clamp after five nested timer tasks.
      setTimeout: callback => setTimeout(() => run(callback), count < 5 ? 0 : 4),
      ...(transport === "background" ? {
        scheduler: { postTask: (callback, { signal }) => new Promise(resolve => setImmediate(() => {
          if (!signal.aborted) run(callback);
          resolve();
        })) }
      } : {})
    },
    snapshot: () => ({ slices: count, longest })
  };
}

const describe = values => {
  const sorted = [...values].sort((a, b) => a - b);
  return { median: Number(sorted[Math.floor(sorted.length / 2)].toFixed(2)), maximum: Number(sorted.at(-1).toFixed(2)) };
};
const query = "chongqingyinhang";
const summarize = results => results.map(entry => entry.vaultRelativePath);
for (const size of [7000, 20000]) {
  const inputs = makeInputs(size);
  const samples = { sync: [], background: [], timers: [] };
  let reference;
  for (let repeat = 0; repeat < 3; repeat++) {
    const order = ["sync", "background", "timers"];
    order.push(...order.splice(0, repeat));
    for (const transport of order) {
      const note = load(production);
      const buildStarted = performance.now();
      const catalog = note.buildNoteMentionCatalog(inputs);
      const catalogMs = performance.now() - buildStarted;
      assert.equal(catalog.length, size);
      const begin = performance.now();
      if (transport === "sync") {
        const results = summarize(note.searchNoteMentionCatalog(catalog, query));
        const elapsed = performance.now() - begin;
        if (reference) assert.deepEqual(results, reference);
        else reference = results;
        samples.sync.push({ catalogMs, elapsed });
      } else {
        const scheduler = measuredWindow(transport);
        const bare = note.startNoteMentionSearch(catalog, "", scheduler.win, () => true, () => assert.fail());
        assert.equal(bare.results.length, 20);
        assert.equal(bare.cancel, undefined);
        const queryStarted = performance.now();
        let initialMs;
        const complete = await new Promise(resolve => {
          const task = note.startNoteMentionSearch(catalog, query, scheduler.win, () => true, resolve);
          initialMs = performance.now() - queryStarted;
          assert.ok(task.cancel);
          assert.deepEqual(summarize(task.results), ["direct/chongqingyinhang.md"]);
        });
        const elapsed = performance.now() - queryStarted;
        assert.deepEqual(summarize(complete), reference);
        const { slices, longest } = scheduler.snapshot();
        assert.ok(slices > 1, "a cold pinyin query must be split across multiple tasks");
        samples[transport].push({ catalogMs, elapsed, initialMs, slices, longest });
      }
    }
  }
  for (const [transport, rows] of Object.entries(samples)) {
    console.log(JSON.stringify({ size, transport,
      ...Object.fromEntries(Object.keys(rows[0]).map(key => [key, describe(rows.map(row => row[key]))]))
    }));
  }
}
