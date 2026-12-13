import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Module, { createRequire } from "node:module";
import { performance } from "node:perf_hooks";
import * as zlib from "node:zlib";
import esbuild from "esbuild";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { compressPinyinDictionary, pinyinDictionaryCompressionPlugin, radixIconsEsmPlugin } from "./bundle-static-data.mjs";
import { runSharedArtChecks } from "./shared-art-perf.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const require = createRequire(import.meta.url);
const names = ["dict1", "dict2", "dict3", "dict4", "dict5", "surname"];
let dictionaryKeys = 0;
for (const name of names) {
  const source = await readFile(require.resolve(`pinyin-pro/dist/esm/data/${name}.mjs`), "utf8");
  const { data, compressed } = compressPinyinDictionary(source, `${name}.mjs`);
  const restored = JSON.parse(zlib.brotliDecompressSync(compressed).toString("utf8"));
  assert.deepEqual(restored, data, `${name}: all literal entries must roundtrip`);
  dictionaryKeys += Object.keys(data).length;
}
for (const initializer of ["fetch('external')", "{ get a() { return 'x' } }", "{ ['computed']: 'x' }", "{ a: ['ok', fetch('external')] }"]) {
  assert.throws(() => compressPinyinDictionary(`const DICT2 = ${initializer};`, "dict2.mjs"));
}

const directory = await mkdtemp(path.join(tmpdir(), "echoink-static-data-"));
const originalLoad = Module._load;
let decompressCalls = 0;
let decompressMs = 0;
try {
  const entry = [
    'export { CheckIcon, ChevronDownIcon, ChevronUpIcon } from "@radix-ui/react-icons";',
    'export * from "pinyin-pro";',
    'export { PatternsNormal } from "pinyin-pro/dist/esm/data/patterns.mjs";',
    ...names.map((name) => `export { default as ${name} } from "pinyin-pro/dist/esm/data/${name}.mjs";`),
    'export { buildNoteMentionCatalog, searchNoteMentionCatalog } from "./src/ui/codex-view/note-mentions";',
    'export const unicodeFixture = "中文🙂𠮷\\u2028\\u2029";'
  ].join("\n");
  for (const optimized of [false, true]) {
    await esbuild.build({
      stdin: { contents: entry, resolveDir: root, loader: "ts" },
      bundle: true, format: "cjs", platform: "node", target: "es2022", minify: true,
      charset: optimized ? "utf8" : "ascii", external: ["react"],
      plugins: [
        ...(optimized ? [radixIconsEsmPlugin, pinyinDictionaryCompressionPlugin] : []),
        { name: "obsidian-test-api", setup(build) {
          build.onResolve({ filter: /^obsidian$/ }, () => ({ path: path.join(root, "src/tests/obsidian-shim.ts") }));
        } }
      ],
      outfile: path.join(directory, `${optimized ? "optimized" : "original"}.cjs`), logLevel: "silent"
    });
  }
  const lazyBundle = path.join(directory, "lazy.cjs");
  await esbuild.build({
    stdin: {
      contents: 'export * from "./src/ui/codex-view/note-mentions"; export { notePinyin } from "./src/ui/codex-view/note-pinyin";',
      resolveDir: root,
      loader: "ts"
    },
    bundle: true, format: "cjs", platform: "node", target: "es2022", minify: true,
    external: ["obsidian"],
    plugins: [pinyinDictionaryCompressionPlugin],
    outfile: lazyBundle
  });
  Module._load = function(request, parent, isMain) {
    if (request === "react") return React;
    if (request === "obsidian") return {};
    if (request === "node:zlib") return { ...zlib, brotliDecompressSync(...args) {
      const started = performance.now();
      const result = zlib.brotliDecompressSync(...args);
      decompressMs += performance.now() - started;
      decompressCalls++;
      return result;
    } };
    return originalLoad.call(this, request, parent, isMain);
  };
  const lazy = require(lazyBundle);
  const notes = lazy.buildNoteMentionCatalog([
    { vaultRelativePath: "目录/重庆银行.md", fileName: "重庆银行.md", aliases: ["长大"] },
    ...Array.from({ length: 25 }, (_, i) => ({ vaultRelativePath: `common-${i}.md`, fileName: `common-${i}.md` }))
  ]);
  assert.equal(lazy.searchNoteMentionCatalog(notes, "").length, 20);
  assert.equal(lazy.searchNoteMentionCatalog(notes, "重庆银行")[0]?.fileName, "重庆银行.md");
  assert.equal(lazy.searchNoteMentionCatalog(notes, "common").length, 20);
  assert.equal(decompressCalls, 0, "module load, bare @ and sufficient direct matches must leave pinyin unloaded");
  assert.equal(lazy.searchNoteMentionCatalog(notes, "cqyh")[0]?.fileName, "重庆银行.md");
  assert.equal(lazy.searchNoteMentionCatalog(notes, "mulu").length, 1);
  assert.equal(lazy.searchNoteMentionCatalog(notes, "zhangda").length, 1);
  assert.equal(decompressCalls, 6, "the first pinyin lookup must load the compressed ESM dictionaries exactly once");
  decompressCalls = 0;
  decompressMs = 0;

  const originalStart = performance.now();
  const original = require(path.join(directory, "original.cjs"));
  const originalMs = performance.now() - originalStart;
  const optimizedStart = performance.now();
  const optimized = require(path.join(directory, "optimized.cjs"));
  const optimizedMs = performance.now() - optimizedStart;
  assert.equal(decompressCalls, 6);

  // Compare actual upstream exported lookup data after module initialization,
  // independently of the build-time literal reader and JSON roundtrip check.
  assert.deepEqual(optimized.dict1.NumberDICT, original.dict1.NumberDICT);
  assert.deepEqual(optimized.dict1.StringDICT, original.dict1.StringDICT);
  for (const name of names.slice(1)) assert.deepEqual(optimized[name], original[name]);
  assert.equal(optimized.unicodeFixture, original.unicodeFixture);
  assert.ok(original.PatternsNormal.every(({ zh }) => !/\p{ASCII}/u.test(zh)));
  assert.ok(Object.keys(original.dict1.NumberDICT).every(code => Number(code) > 127));
  assert.ok([...original.dict1.StringDICT.keys()].every(text => !/\p{ASCII}/u.test(text)));

  for (const icon of ["CheckIcon", "ChevronDownIcon", "ChevronUpIcon"]) {
    for (const props of [{}, { width: 16, height: 16, className: "select-icon", "aria-hidden": true },
      { color: "#123456", width: 23, height: 19, "aria-label": "选中", style: { opacity: 0.6 } }]) {
      assert.equal(renderToStaticMarkup(React.createElement(optimized[icon], props)),
        renderToStaticMarkup(React.createElement(original[icon], props)), `${icon} SVG must remain identical`);
    }
  }
  for (const text of ["项目复盘", "重庆银行", "音乐长大", "单田芳", "万俟", "行行重行行", "𠮷野家🙂abc", "龘靐齉爩", "财务/2026-09 女声🙂々.md", "💡notes/行长ÄÜ𠮷.md"]) {
    for (const options of [{}, { toneType: "none" }, { pattern: "first", toneType: "none" }, { type: "array", multiple: true }]) {
      assert.deepEqual(optimized.pinyin(text, options), original.pinyin(text, options));
    }
    assert.deepEqual(optimized.polyphonic(text), original.polyphonic(text));
    const options = { type: "array", toneType: "none", nonZh: "consecutive" };
    assert.deepEqual(lazy.notePinyin(text), [
      original.pinyin(text, options).join(""),
      original.pinyin(text, { ...options, pattern: "first" }).join("")
    ], `single segmentation must preserve both keys for ${text}`);
  }
  const readings = new Map();
  for (const text of [
    "是非得失魂落魄", "Archive/是非得失魂落魄0.md", "English/是非得失魂落魄9.MD",
    "Archive/是非得失魂落魄12.md", "〇一重/folder", "〇一重", "研发/〇一重/是非得失魂落魄9.MD",
    "photo/了🙂々/2026.md", "report/Archive 中文 一不行 （草案）.md", "notes/雪 night 空格🌏É.md"
  ]) {
    const options = { type: "array", toneType: "none", nonZh: "consecutive" };
    assert.deepEqual(lazy.notePinyin(text, readings), [
      original.pinyin(text, options).join(""),
      original.pinyin(text, { ...options, pattern: "first" }).join("")
    ], `reusing pinyin must keep phrase readings and the original text for ${text}`);
  }
  assert.equal(readings.size, 6, "the same name in different ASCII folders shares a reading when suffix lengths match");
  const inputs = [
    { vaultRelativePath: "projects/项目复盘.md", fileName: "项目复盘.md", aliases: ["周会总结"] },
    { vaultRelativePath: "travel/重庆银行.md", fileName: "重庆银行.md", aliases: ["山城"] },
    { vaultRelativePath: "music/音乐.md", fileName: "音乐.md" }
  ];
  const before = original.buildNoteMentionCatalog(inputs);
  const after = optimized.buildNoteMentionCatalog(inputs);
  assert.deepEqual(after, before);
  for (const query of ["xiangmufupan", "xmfp", "chongqingyinhang", "cqyh", "yinyue", "yy", "shancheng", "sc"]) {
    const expected = original.searchNoteMentionCatalog(before, query);
    assert.ok(expected.length > 0, `reference search must match: ${query}`);
    assert.deepEqual(optimized.searchNoteMentionCatalog(after, query), expected);
  }
  assert.equal(decompressCalls, 6, "public calls must reuse initialized dictionaries");
  console.log(`Static bundle data: PASS (9 SVG renders, 6 full dictionaries/${dictionaryKeys} keys, UTF-8, pinyin/polyphonic/search)`);
  console.log(`Isolated module load: original=${originalMs.toFixed(2)}ms, optimized=${optimizedMs.toFixed(2)}ms, `
    + `6 dictionary decompress calls=${decompressMs.toFixed(2)}ms (${process.platform}/${process.arch}, ${process.version})`);
} finally {
  Module._load = originalLoad;
  await rm(directory, { recursive: true, force: true });
}
await runSharedArtChecks();
console.log("Shared artwork: PASS (172 exact finance URLs, labels, order, and lazy access in both packaged modes)");
