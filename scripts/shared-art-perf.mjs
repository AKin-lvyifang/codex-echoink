import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import vm from "node:vm";
import esbuild from "esbuild";
import * as current from "./bundle-shared-assets.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const buildOptions = { bundle: true, minify: true, write: false, logLevel: "silent", legalComments: "none" };

async function loadBaseline(commit) {
  const source = execFileSync("git", ["show", commit + ":scripts/bundle-shared-assets.mjs"], { cwd: root, encoding: "utf8" });
  const { outputFiles } = await esbuild.build({
    ...buildOptions, stdin: { contents: source, resolveDir: root }, platform: "node", format: "cjs",
    external: ["esbuild", "typescript"]
  });
  const module = { exports: {} };
  new Function("require", "module", outputFiles[0].text)(createRequire(import.meta.url), module);
  return module.exports;
}

async function measureArtwork(generator, shared, expected) {
  const finance = await esbuild.build({
    ...buildOptions, platform: "browser", format: "cjs",
    stdin: { contents: `
      export { FINANCE_BRAND_ASSETS } from "./src/lifestyle/finance-brand-assets";
      export { FINANCE_BRAND_CHOICES, automaticFinanceBrand, financeBrandDataUri, financeBrandLightBackdrop } from "./src/lifestyle/finance-catalog";
    `, resolveDir: root },
    plugins: [generator.financeBrandsPlugin(shared)]
  });
  const sharedSource = shared ? (await esbuild.build({
    ...buildOptions, format: "iife", globalName: "__echoinkSharedAssets", platform: "browser",
    stdin: { contents: await generator.financeBrandsSource(), resolveDir: root }
  })).outputFiles[0].text : "";
  const source = sharedSource + finance.outputFiles[0].text;
  const module = { exports: {} };
  let decodes = 0;
  const context = vm.createContext({
    module, exports: module.exports, TextDecoder, TextEncoder, btoa,
    atob(value) { decodes++; return atob(value); }
  });
  const measure = action => {
    const start = performance.now(), before = decodes;
    action();
    return { ms: Number((performance.now() - start).toFixed(2)), decodes: decodes - before };
  };
  const startup = measure(() => vm.runInContext(source, context));
  const { FINANCE_BRAND_ASSETS: assets, FINANCE_BRAND_CHOICES: choices, automaticFinanceBrand, financeBrandDataUri, financeBrandLightBackdrop } = module.exports;
  const metadata = measure(() => {
    assert.deepEqual(JSON.parse(JSON.stringify(choices)), [["auto", "自动匹配"], ["none", "无品牌图标"], ...expected.map(item => [item.id, item.displayName])]);
    assert.equal(automaticFinanceBrand("美团外卖"), "meituan-takeout");
    assert.equal(automaticFinanceBrand("unmatched synthetic merchant"), "");
    assert.equal(financeBrandDataUri("missing"), "");
    for (const item of expected) assert.equal(financeBrandLightBackdrop(item.id), !!item.lightBackdrop);
  });
  const first = expected.find(item => item.id === "meituan-takeout") ?? expected[0];
  const firstImage = measure(() => assert.equal(financeBrandDataUri(first.id), first.dataUri));
  const vector = expected.find(item => item.dataUri.startsWith("data:image/svg+xml;base64,")) ?? first;
  const firstVector = measure(() => assert.equal(financeBrandDataUri(vector.id), vector.dataUri));
  const repeat = measure(() => assert.equal(financeBrandDataUri(first.id), first.dataUri));
  const allImages = measure(() => {
    assert.deepEqual(Array.from(assets, asset => asset.dataUri), expected.map(asset => asset.dataUri));
  });
  assert.deepEqual(JSON.parse(JSON.stringify(assets)).map(({ dataUri, ...asset }) => asset),
    expected.map(({ dataUri, ...asset }) => asset));
  assert.equal(repeat.decodes, 0, "repeat access uses the existing URL");
  return { codeBytes: Buffer.byteLength(source), startup, metadata, firstImage, firstVector, repeat, allImages };
}

export async function runSharedArtChecks(baseline) {
  const expected = await current.originalFinanceBrands();
  const result = {};
  for (const shared of [false, true]) {
    const mode = shared ? "sharedDesktopMobile" : "standalone";
    const measured = await measureArtwork(current, shared, expected);
    assert.equal(measured.startup.decodes, 0);
    assert.equal(measured.metadata.decodes, 0);
    assert.ok(measured.firstImage.decodes <= 1);
    assert.ok(measured.firstVector.decodes <= 1);
    if (baseline) {
      const reference = await measureArtwork(baseline, shared, expected);
      result[mode] = { reference, measured };
    } else result[mode] = measured;
  }
  return result;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const option = process.argv[2];
  const baseline = option?.match(/^--baseline=([a-f0-9]{40})$/u)?.[1];
  if (process.argv.length > 3 || (option && !baseline)) throw new Error("Use --baseline=<40-character Git commit> for comparison.");
  console.log(JSON.stringify(await runSharedArtChecks(baseline ? await loadBaseline(baseline) : undefined)));
}
