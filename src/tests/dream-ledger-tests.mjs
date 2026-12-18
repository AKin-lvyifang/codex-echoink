import { isDisposableTestRoot } from "../../scripts/disposable-test-root.mjs";
import { desktopNodeTestBanner } from "../../scripts/desktop-node-test-host.mjs";
import { spawnSync } from "node:child_process";
import { mkdir, realpath } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import esbuild from "esbuild";

const rootDir = fileURLToPath(new URL("../../", import.meta.url));
const testRoot = process.env.ECHOINK_MEMORY_TEST_ROOT;
if (!testRoot || !isDisposableTestRoot(testRoot)) throw new Error("Set ECHOINK_MEMORY_TEST_ROOT to a disposable EchoInk test directory");
await mkdir(testRoot, { recursive: true });
const outputRoot = await realpath(testRoot);
if (!isDisposableTestRoot(outputRoot)) throw new Error("Memory test root resolves outside the disposable test tree");
if (await realpath(process.env.TMPDIR || "") !== outputRoot) throw new Error("TMPDIR must match ECHOINK_MEMORY_TEST_ROOT");
const outputDir = path.join(outputRoot, "runtime-local-checks");
const runtimeDependencyPlugin = { name: "runtime-test-dependencies", setup(build) {
  build.onResolve({ filter: /^(?:@earendil-works\/pi-(?:agent-core|ai|coding-agent)(?:\/.*)?|yaml)$/ }, (args) => ({ path: fileURLToPath(import.meta.resolve(args.path)), external: true }));
  build.onResolve({ filter: /^obsidian$/ }, () => ({ path: path.join(rootDir, "src/tests/obsidian-shim.ts") }));
} };
const outputFile = path.join(outputDir, "dream-ledger-tests.mjs");

await mkdir(outputDir, { recursive: true });
await esbuild.build({ banner: desktopNodeTestBanner,
  stdin: {
    contents: [
      'import { runDreamLedgerScenarios } from "./src/tests/dream-ledger";',
      "await runDreamLedgerScenarios();"
    ].join("\n"),
    resolveDir: rootDir,
    sourcefile: "dream-ledger-test-entry.ts",
    loader: "ts"
  },
  plugins: [runtimeDependencyPlugin],
  bundle: true,
  platform: "node",
  target: "node22",
  format: "esm",
  outfile: outputFile,
  logLevel: "silent"
});

const result = spawnSync(process.execPath, [outputFile], {
  cwd: rootDir,
  env: { ...process.env, PI_OFFLINE: "1" },
  stdio: "inherit"
});

process.exit(result.status ?? 1);
