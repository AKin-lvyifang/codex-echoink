import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { build } from "esbuild";
import { Tiktoken } from "js-tiktoken/lite";
import upstreamRanks from "js-tiktoken/ranks/o200k_base";
import { sharedTokenRanksPlugin, sharedTokenRanksSource } from "./bundle-shared-assets.mjs";
import { usageTokenWorkerPlugin } from "./usage-token-worker.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const options = { bundle: true, write: false, minify: true, target: "es2022", metafile: true };
const [shared, ...platforms] = await Promise.all([
  build({
    ...options,
    stdin: { contents: sharedTokenRanksSource, resolveDir: root },
    format: "iife",
    globalName: "__echoinkSharedAssets",
    platform: "browser"
  }),
  ...["node", "browser"].map(platform => build({
    ...options,
    stdin: {
      contents: `
        export { default as ranks } from "js-tiktoken/ranks/o200k_base";
        export { countTextTokens } from "./src/harness/usage/token-estimator";
        export { usageTokenWorkerSource } from "./src/harness/usage/token-worker-source";
      `,
      resolveDir: root
    },
    format: "cjs",
    platform,
    plugins: [usageTokenWorkerPlugin, sharedTokenRanksPlugin]
  }))
]);

const refersToUpstreamRanks = bundle => Object.keys(bundle.metafile.inputs).some(name => name.endsWith("/ranks/o200k_base.js"));
assert.equal(refersToUpstreamRanks(shared), true);
assert.ok(platforms.every(bundle => !refersToUpstreamRanks(bundle)));
const runtime = vm.createContext({ TextEncoder, TextDecoder, atob });
vm.runInContext(shared.outputFiles[0].text, runtime);
const [desktop, mobile] = platforms.map(bundle => {
  return vm.runInContext(`(function () { const module = { exports: {} };\n${bundle.outputFiles[0].text}\nreturn module.exports; })()`, runtime);
});
assert.equal(desktop.ranks, mobile.ranks, "both platform loaders must refer to the same object");
assert.deepEqual(structuredClone(desktop.ranks), upstreamRanks, "the entire upstream vocabulary must remain byte-identical");

const originals = new Tiktoken(upstreamRanks);
const examples = ["", "hello world", "简体中文与繁體中文🧪", "お誕生日おめでとう", "Résumé naïve l'heure", "<|endoftext|>"];
for (const platform of [desktop, mobile]) {
  const messages = [];
  const self = { postMessage: result => messages.push(structuredClone(result)) };
  vm.runInNewContext(platform.usageTokenWorkerSource, { self, TextEncoder, TextDecoder, atob });
  self.onmessage({ data: structuredClone({ ranks: platform.ranks }) });
  examples.forEach((text, id) => {
    const count = originals.encode(text, [], []).length;
    assert.equal(platform.countTextTokens(text), count);
    self.onmessage({ data: { id, text } });
    assert.deepEqual(messages[id], { id, count });
  });
}

console.log("Shared token vocabulary: PASS (one upstream object, exact ranks, desktop/mobile/worker counts identical)");
