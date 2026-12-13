import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { desktopNodeTestAliases, desktopNodeTestBanner } from "./desktop-node-test-host.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const baseline = process.argv.find(s => s.startsWith("--baseline="))?.slice(11) ?? "339fe0fd";
async function load(previous) {
  const { outputFiles } = await build({
    stdin: { contents: `
      export { DEFAULT_SETTINGS } from "./src/settings/settings";
      export { settingsForDataSave, snapshotApiProviderSettings } from "./src/plugin/settings-store";
    `, resolveDir: root },
    alias: desktopNodeTestAliases, banner: desktopNodeTestBanner, bundle: true, platform: "node", format: "esm", target: "node22", write: false,
    loader: { ".md": "text", ".svg": "dataurl", ".webp": "dataurl" },
    plugins: [{ name: "settings-snapshot-fixture", setup(pack) {
      pack.onResolve({ filter: /^(@earendil-works\/pi-|yaml$)/ }, args => ({ path: import.meta.resolve(args.path), external: true }));
      if (!previous) return;
      pack.onLoad({ filter: /[/\\]plugin[/\\]settings-store\.ts$/ }, () => ({
        contents: execFileSync("git", ["show", baseline + ":src/plugin/settings-store.ts"], { cwd: root, encoding: "utf8" }), loader: "ts"
      }));
    } }]
  });
  const directory = await mkdtemp(join(tmpdir(), "echoink-settings-snapshot-"));
  try {
    const output = join(directory, "fixture.mjs");
    await writeFile(output, outputFiles[0].contents);
    return await import(output);
  } finally { await rm(directory, { recursive: true, force: true }); }
}
const prev = await load(true), current = await load(false);
for (const size of [0, 2000, 8000]) {
  const settings = structuredClone(current.DEFAULT_SETTINGS);
  let reads = 0;
  settings.sessions = [{
    id: "perf", piSessionId: "example", bodyAuthority: "pi_session_only", title: "Sample",
    createdAt: 1, updatedAt: 20,
    messages: Array.from({ length: size }, (_, i) => ({
      id: "m" + i, role: i % 2 ? "assistant" : "user", createdAt: i + 1,
      get text() { reads++; return "性能对照".repeat(90) + i; }
    }))
  }];
  const report = { size };
  for (const [label, api] of [["previous", prev], ["current", current]]) {
    reads = 0;
    const elapsed = [];
    for (let i = 0; i < 10; i++) {
      const start = performance.now();
      const data = api.settingsForDataSave(settings);
      const took = performance.now() - start;
      if (i) elapsed.push(took);
      assert.deepEqual(data.sessions[0].messages, []);
      assert.equal(settings.sessions[0].messages.length, size);
    }
    const bodyReadsPerSnapshot = reads / 10;
    reads = 0;
    api.snapshotApiProviderSettings(settings);
    report[label] = { bodyReadsPerSnapshot, bodyReadsPerProviderSnapshot: reads, medianMs: +elapsed.sort((a, b) => a - b)[4].toFixed(3) };
  }
  assert.deepEqual(current.settingsForDataSave(settings), prev.settingsForDataSave(settings));
  assert.deepEqual(current.snapshotApiProviderSettings(settings), prev.snapshotApiProviderSettings(settings));
  assert.equal(report.current.bodyReadsPerSnapshot, 0);
  assert.equal(report.current.bodyReadsPerProviderSnapshot, 0);
  console.log(JSON.stringify(report));
}
