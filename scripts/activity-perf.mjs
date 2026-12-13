import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import vm from "node:vm";
import { transform } from "esbuild";

const root = fileURLToPath(new URL("../", import.meta.url));
const sourcePath = "src/home/home-activity-core.ts";

async function measure(source) {
  const { code } = await transform(source, { loader: "ts", format: "cjs", target: "es2022" });
  let timers = 0;
  const scheduled = new Map();
  const module = { exports: {} };
  vm.runInNewContext(code, { module, exports: module.exports,
    require(id) { assert.equal(id, "./home-note-visibility"); return { isHomeNotePath: () => true }; },
    window: {
    setTimeout(callback) { scheduled.set(++timers, callback); return timers; },
    clearTimeout(id) { scheduled.delete(id); }
  } });
  const { HomeActivityCore, homeActivityDate } = module.exports;
  const at = new Date(2026, 9, 18, 12).getTime();
  const paths = Array.from({ length: 7000 }, (_, index) => `notes/${index}.md`);
  const persisted = JSON.stringify({ version: 1, startedAt: at - 1, opened: paths,
    events: paths.map(path => ({ path, kind: "created", at, date: homeActivityDate(at) })) });
  let writes = 0, notifications = 0;
  const activity = new HomeActivityCore({ read: async () => persisted, write: async () => { writes++; } }, () => at);
  await activity.initialize();
  activity.subscribe(() => { notifications++; });
  const start = performance.now();
  for (let index = 0; index < 100; index++) activity.rename(`attachments/${index}.pdf`, `attachments/new-${index}.pdf`, true);
  const durationMs = Number((performance.now() - start).toFixed(2));
  const attachmentTimers = timers;
  if (scheduled.size) await activity.flush();
  assert.equal(activity.snapshot().events.length, 7000);
  const unrelated = { durationMs, timers: attachmentTimers, writes, notifications };
  const before = writes;
  activity.rename("notes/10.md", "notes/new.md", true);
  await activity.flush();
  assert.equal(writes - before, 1);
  assert.ok(activity.snapshot().events.some(event => event.path === "notes/new.md"));
  return unrelated;
}

export async function runActivityPerf(baseline) {
  const measured = await measure(await readFile(new URL(sourcePath, new URL("../", import.meta.url)), "utf8"));
  assert.equal(measured.timers, 0);
  assert.equal(measured.writes, 0);
  assert.equal(measured.notifications, 0);
  const reference = baseline && await measure(execFileSync("git", ["show", baseline + ":" + sourcePath], { cwd: root, encoding: "utf8" }));
  return { events: 7000, unrelatedRenames: 100, measured, ...(reference ? { reference } : {}) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const option = process.argv[2], baseline = option?.match(/^--baseline=([a-f0-9]{40})$/u)?.[1];
  if (process.argv.length > 3 || (option && !baseline)) throw new Error("Use --baseline=<40-character Git commit> for comparison.");
  console.log(JSON.stringify(await runActivityPerf(baseline)));
}
