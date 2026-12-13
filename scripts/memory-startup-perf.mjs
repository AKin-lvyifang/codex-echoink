import { usePerfBaseline } from "./perf-baseline.mjs";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import * as fs from "node:fs/promises";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { desktopNodeTestAliases } from "./desktop-node-test-host.mjs";
import { disposableTestRoot } from "./disposable-test-root.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const baseline = process.argv.find(arg => arg.startsWith("--baseline="))?.slice(11);
if (baseline && !/^[0-9a-f]{7,40}$/u.test(baseline)) throw new Error("Use --baseline=<commit-sha>");
const dir = disposableTestRoot(process.env.ECHOINK_MEMORY_TEST_ROOT ?? process.cwd());
const count = Number(process.env.ECHOINK_PERF_RECORDS ?? 300);
const slow = Number(process.env.ECHOINK_PERF_DELAY_MS ?? 0);
const { outputFiles } = await build({
  stdin: { contents: `
    export { PersonalMemoryRepository } from "./src/harness/memory/personal-memory-repository";
    export { serializeCanonicalMemoryRecord } from "./src/harness/memory/personal-memory-core";
    export { PERSONAL_MEMORY_SCHEMA } from "./src/harness/memory/personal-memory-contracts";`, resolveDir: root },
  bundle: true, platform: "node", format: "cjs", target: "node22", write: false,
  external: ["yaml"], alias: desktopNodeTestAliases, loader: { ".md": "text", ".svg": "dataurl" },
  plugins: baseline ? [{ name: "compare-memory-startup", setup(context) {
    usePerfBaseline(context, baseline, new Set(["src/harness/memory/personal-memory-repository.ts"]));
  } }] : []
});
const original = createRequire(import.meta.url);
const measured = { ...fs };
let run, beforeRead;
for (const key of ["realpath", "lstat", "readFile", "readdir", "mkdir", "writeFile", "rename", "rm"]) {
  measured[key] = async (...args) => {
    if (beforeRead && key === "readFile") await beforeRead(args[0]);
    const now = run;
    if (!now) return fs[key](...args);
    now.calls[key] = (now.calls[key] ?? 0) + 1;
    if (key === "readFile" && /mem_perf_\d+\.md$/u.test(args[0])) now.recordReads++;
    now.maximum = Math.max(now.maximum, ++now.pending);
    try {
      if (slow) await delay(slow);
      return await fs[key](...args);
    } finally { now.pending--; }
  };
}
const fixture = { exports: {} };
new Function("require", "module", "exports", outputFiles[0].text)(
  name => name === "node:fs/promises" ? measured : original(name), fixture, fixture.exports
);
const { PersonalMemoryRepository, serializeCanonicalMemoryRecord, PERSONAL_MEMORY_SCHEMA } = fixture.exports;
const vaultPath = await fs.mkdtemp(path.join(dir, "memory-restart-"));
const create = () => new PersonalMemoryRepository({ vaultPath, vaultId: "startup-fixture", watchExternalChanges: false });
const item = (n, text = "本次测试用固定资料") => {
  const id = "mem_perf_" + n;
  const file = "shared-user/memory/facts/" + id + ".md";
  return { schema: PERSONAL_MEMORY_SCHEMA, id, file, kind: "fact", status: "current", date: "2026-09-01",
    source: "user-edit://personal-memory/" + id, basis: "explicit", title: "资料 " + n, recallWhen: "本地测试",
    content: text + " " + n, revision: 1 };
};
try {
  const seed = create(), layout = seed.layout;
  await fs.mkdir(layout.facts, { recursive: true });
  for (let i = 0; i < count; i += 24) {
    await Promise.all(Array.from({ length: Math.min(24, count - i) }, (_, j) => {
      const record = item(i + j);
      return fs.writeFile(path.join(layout.root, record.file), serializeCanonicalMemoryRecord(record));
    }));
  }
  await seed.initialize();
  const expected = await seed.inspect();
  assert.equal(expected.records.length, count);
  await seed.dispose();

  const repo = create();
  run = { calls: {}, maximum: 0, pending: 0, recordReads: 0 };
  const t = performance.now();
  await repo.initialize();
  const metrics = { ...run, ms: Math.round(performance.now() - t), count, slow, source: baseline ?? "current" };
  run = undefined;
  assert.deepEqual(await repo.inspect(), expected);
  await repo.dispose();
  console.log(JSON.stringify(metrics));

  if (!baseline) {
    assert.ok(metrics.maximum <= 16, "record I/O must stay bounded across the two startup phases");
    if (count && (await fs.lstat(path.join(layout.root, item(0).file))).ino) assert.equal(metrics.recordReads, count);
  }
  if (count > 1) {
    // Replace a record between reconciliation and hydration. A reused parsed
    // value must not hide the change or publish a stale successful startup.
    const target = path.join(layout.root, item(0).file);
    const originalText = await fs.readFile(target, "utf8");
    const replacement = path.join(vaultPath, "during-open.md");
    const replacementText = originalText.replace("本次测试用固定资料", "临时改动用固定资料");
    assert.equal(Buffer.byteLength(originalText), Buffer.byteLength(replacementText));
    assert.notEqual(originalText, replacementText);
    await fs.writeFile(replacement, replacementText);
    const racing = create();
    let manifests = 0;
    beforeRead = async file => {
      if (file === layout.manifest && ++manifests === 2) await fs.rename(replacement, target);
    };
    try {
      await assert.rejects(racing.initialize(), /metadata drift/u);
      assert.equal(manifests, 2);
    } finally {
      beforeRead = undefined;
      await fs.writeFile(target, originalText);
    }
    assert.deepEqual(await racing.inspect(), expected, "retry after a transient replacement");
    await racing.dispose();

    // Exercise both external edits between restarts and a real removal.
    await fs.writeFile(path.join(layout.root, item(0).file), serializeCanonicalMemoryRecord(item(0, "修改的资料")));
    await fs.unlink(path.join(layout.root, item(1).file));
    const changed = create();
    await changed.initialize();
    const updated = await changed.inspect();
    assert.equal(updated.records.length, count - 1);
    assert.equal(updated.records.find(row => row.id === item(0).id)?.content, item(0, "修改的资料").content);
    assert.equal(updated.records.find(row => row.id === item(1).id), undefined);
    assert.ok(updated.revision > expected.revision);
    await changed.dispose();
    const reopened = create();
    assert.deepEqual(await reopened.inspect(), updated);
    await reopened.dispose();
  }
  console.log("PASS memory: same snapshot, concurrent replacement, retry, external edit, removal and reopen");
} finally {
  await fs.rm(vaultPath, { recursive: true, force: true, maxRetries: 3 });
}
