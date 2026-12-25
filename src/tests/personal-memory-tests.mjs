import { spawnSync } from "node:child_process";
import { disposableTestRoot } from "../../scripts/disposable-test-root.mjs";
import { mkdir, realpath } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import esbuild from "esbuild";

const rootDir = fileURLToPath(new URL("../../", import.meta.url));
const testRoot = process.env.ECHOINK_MEMORY_TEST_ROOT || process.env.ECHOINK_TEST_ROOT;
if (!testRoot) throw new Error("Set an explicit disposable ECHOINK_MEMORY_TEST_ROOT or ECHOINK_TEST_ROOT");
const outputRoot = await realpath(disposableTestRoot(testRoot, ["ECHOINK_MEMORY_TEST_ROOT"]));
if (await realpath(process.env.TMPDIR || "") !== outputRoot) throw new Error("TMPDIR must match ECHOINK_MEMORY_TEST_ROOT");
const outputDir = path.join(outputRoot, "runtime-local-checks");
const runtimeDependencyPlugin = { name: "runtime-test-dependencies", setup(build) {
  build.onResolve({ filter: /^(?:@earendil-works\/pi-(?:agent-core|ai|coding-agent)(?:\/.*)?|yaml)$/ }, (args) => ({ path: fileURLToPath(import.meta.resolve(args.path)), external: true }));
  build.onResolve({ filter: /^obsidian$/ }, () => ({ path: path.join(rootDir, "src/tests/obsidian-shim.ts") }));
} };
const outputFile = path.join(outputDir, "personal-memory-tests.mjs");
const obsidianShimPath = path.join(rootDir, "src", "tests", "obsidian-shim.ts");
const focusedRecall = process.argv.includes("--recall");
const focusedSecondary = process.argv.includes("--secondary");
const focusedPersistence = process.argv.includes("--secondary-persistence");
if (process.argv.slice(2).some((argument) => !["--recall", "--secondary", "--secondary-persistence"].includes(argument))
  || [focusedRecall, focusedSecondary, focusedPersistence].filter(Boolean).length > 1) {
  throw new Error("personal-memory-tests: unsupported argument");
}

await mkdir(outputDir, { recursive: true });
await esbuild.build({
  stdin: {
    contents: [
      'import assert from "node:assert/strict";',
      'import { runMemoryAssociationTests } from "./src/tests/memory-association";',
      'import { runDreamCompletionTests } from "./src/tests/dream-run-completion";',
      'import { runMemoryUsageScenarios } from "./src/tests/personal-memory-usage";',
      'import { runMemoryLifecycleScenarios } from "./src/tests/memory-lifecycle";',
      'import { withPersonalMemoryFixture } from "./src/tests/personal-memory-fixture";',
      'import { runMemoryRecallHarnessContractScenarios } from "./src/tests/memory-recall-harness";',
      'import { runPersonalMemoryToolContractScenarios } from "./src/tests/personal-memory-tools";',
      'import { runPersonalMemoryCorrectionTests } from "./src/tests/personal-memory-correction";',
      'import { runPersonalMemoryWriteValidation } from "./src/tests/personal-memory-write-validation";',
      'import { runPersonalMemoryPathSafetyScenarios } from "./src/tests/personal-memory-path-safety";',
      'import { runAgentSelfMigrationScenarios } from "./src/tests/agent-self-migration";',
      'import { runDreamGrowthScenarios } from "./src/tests/dream-growth";',
      'import { runDreamLedgerScenarios } from "./src/tests/dream-ledger";',
      'import { runSecondaryMemoryPersistentRecallTests, runSecondaryMemorySupportActivityTests } from "./src/tests/secondary-memory-support-activity";',
      'import { buildEchoInkSystemConstitutionPrompt } from "./src/harness/memory/personal-memory-contracts";',
      ...(focusedSecondary || focusedPersistence ? [focusedPersistence
        ? "await runSecondaryMemoryPersistentRecallTests();"
        : "await runSecondaryMemorySupportActivityTests();"] : [
        "await runMemoryUsageScenarios();",
        "await runMemoryLifecycleScenarios();",
        "await runMemoryRecallHarnessContractScenarios();",
        "await runMemoryAssociationTests();",
        "await runDreamCompletionTests();",
        "await runPersonalMemoryCorrectionTests();"
      ]),
      ...(focusedRecall || focusedSecondary || focusedPersistence ? [] : [
        "await runSecondaryMemorySupportActivityTests();",
        "await runPersonalMemoryToolContractScenarios();",
        "await runPersonalMemoryPathSafetyScenarios();",
        "await runPersonalMemoryWriteValidation();",
        "await runAgentSelfMigrationScenarios();",
        "await runDreamGrowthScenarios();",
        "await runDreamLedgerScenarios();",
        "await withPersonalMemoryFixture(async (fixture) => {",
        "  const fixed = await fixture.repository.loadFixedContext({ memoryMode: 'normal' });",
        "  assert.equal(fixed.agent, ''); assert.ok(fixed.user && fixed.memory);",
        "  assert.match(fixture.repository.layout.agent, /AGENT\\.md$/u);",
        "  assert.match(fixture.repository.layout.user, /USER\\.md$/u);",
        "  assert.match(fixture.repository.layout.memory, /MEMORY\\.md$/u);",
        "  assert.equal(Object.hasOwn(fixed, 'personalityState'), false);",
        "});",
        "const constitutionPrompt = buildEchoInkSystemConstitutionPrompt();",
        "assert.match(constitutionPrompt, /产品身份与使命/u);",
        "assert.match(constitutionPrompt, /不得虚构事实、来源、引用、执行过程、Tool 结果或写入成功/u);",
        "assert.doesNotMatch(constitutionPrompt, /targetId|nextCursor|outcome=created/u);"
      ]),
      focusedSecondary || focusedPersistence
        ? 'console.log("Focused secondary Memory acceptance: PASS");'
        : focusedRecall
        ? 'console.log("Recall and correction Personal Memory acceptance: PASS");'
        : 'console.log("Current file-based Personal Memory acceptance: PASS");'
    ].join("\n"),
    resolveDir: rootDir,
    sourcefile: "personal-memory-test-entry.ts",
    loader: "ts"
  },
  bundle: true,
  loader: {
    ".md": "text",
    ".svg": "dataurl",
    ".webp": "dataurl"
  },
  platform: "node",
  target: "node22",
  format: "esm",
  banner: { js: `import { createRequire as createMemoryTestRequire } from "node:module"; const require = createMemoryTestRequire(${JSON.stringify(path.join(rootDir, "package.json"))});` },
  plugins: [runtimeDependencyPlugin, {
    name: "personal-memory-obsidian-stub",
    setup(build) {
      build.onResolve({ filter: /^obsidian$/ }, () => ({ path: obsidianShimPath }));
    }
  }],
  external: [
    "@earendil-works/pi-agent-core",
    "@earendil-works/pi-ai",
    "@earendil-works/pi-coding-agent",
    "yaml"
  ],
  outfile: outputFile,
  logLevel: "silent"
});

const result = spawnSync(process.execPath, [outputFile], {
  cwd: rootDir,
  env: { ...process.env, PI_OFFLINE: "1" },
  stdio: "inherit"
});

if (result.status !== 0) process.exit(result.status ?? 1);
if (focusedRecall || focusedSecondary || focusedPersistence) process.exit(0);

const identityPathsResult = spawnSync(process.execPath, [path.join(rootDir, "src/tests/agent-identity-paths-tests.mjs")], {
  cwd: rootDir,
  env: { ...process.env, PI_OFFLINE: "1" },
  stdio: "inherit"
});
process.exit(identityPathsResult.status ?? 1);
