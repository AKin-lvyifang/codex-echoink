import { spawnSync } from "node:child_process";
import { mkdtemp, realpath, rm } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { isDisposableTestRoot } from "./disposable-test-root.mjs";

const base = await realpath(path.join(homedir(), "EchoInk-TestVaults", "90-任务临时"));
if (!isDisposableTestRoot(base)) throw new Error("Workbench layout fixtures require the disposable test directory.");
const fixture = await mkdtemp(path.join(base, "workbench-nav-perf-"));
try {
  const script = fileURLToPath(new URL("./workbench-ui-tests.mjs", import.meta.url));
  const result = spawnSync(process.execPath, [script], { stdio: "inherit", env: { ...process.env, PI_OFFLINE: "1", ECHOINK_WORKBENCH_TEST_ROOT: fixture } });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
} finally { await rm(fixture, { recursive: true, force: true }); }
