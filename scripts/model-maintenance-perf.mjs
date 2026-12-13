import { usePerfBaseline } from "./perf-baseline.mjs";
import { build } from "esbuild";
import { mkdtemp, rm } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { desktopNodeTestAliases, desktopNodeTestBanner } from "./desktop-node-test-host.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const baseline = process.argv[2]?.match(/^--baseline=([a-f0-9]{40})$/u)?.[1];
if (process.argv.length > 3 || (process.argv[2] && !baseline)) throw new Error("Use --baseline=<commit> to measure the original tool.");
const directory = await mkdtemp(path.join(tmpdir(), "echoink-model-maintenance-"));
try {
  const out = path.join(directory, "measure.mjs");
  await build({
    stdin: { resolveDir: root, loader: "ts", contents: `
      import assert from "node:assert/strict";
      import { createPiKnowledgeMaintenanceToolSecurity } from "./src/harness/pi-native/pi-knowledge-maintenance-tool";
      ${baseline ? "" : 'import { assertMaintenanceToolArguments } from "./src/tests/pi-native/phase3-maintenance-service"; await assertMaintenanceToolArguments();'}
      const sourcePaths = Array.from({ length: 20 }, (_, i) => "raw/fixture-" + i + ".md");
      const revision = "sha256:" + "f".repeat(64);
      const input = { stage: "decompose", sourcePaths, decompositions: sourcePaths.map(sourcePath => ({
        sourcePath, summary: "A synthetic chapter summary", units: Array.from({ length: 30 }, (_, index) => ({
          id: "unit-" + index, type: "概念", domain: "Topic", title: "Title", aliases: [], points: ["A point"],
          evidence: [{ sourcePath, sourceRevision: revision, quote: "A confirmed short quote" }]
        }))
      })) };
      const argsForExecute = structuredClone(input), trials = 120;
      const start = performance.now();
      for (let i = 0; i < trials; i++) {
        const security = createPiKnowledgeMaintenanceToolSecurity({
          currentRunIdentity: () => ({ vaultId: "fixture", conversationId: "thread", piSessionId: "pi", productRunId: "run" }),
          currentCommand: () => ({ mode: "maintain", request: "", scope: { mode: "batch", sourcePaths },
            preference: { profileVersion: "1", state: "default", revision, providerResourceText: "Fixture" } }),
          egress: { assertAllowed() {} }
        });
        assert.equal(await security.handleToolCall({ toolName: "knowledge_maintain", toolCallId: "tool", input }), undefined);
        assert.equal(security.consume("tool", argsForExecute).p1.decompositions.length, 20);
      }
      console.log(JSON.stringify({ implementation: ${JSON.stringify(baseline ?? "working tree")}, trials, unitsPerTrial: 600, elapsedMs: Math.round(performance.now() - start) }));
    ` },
    ...{ outfile: out, format: "esm", platform: "node", bundle: true, logLevel: "silent", target: "node22" },
    banner: desktopNodeTestBanner, loader: { ".md": "text", ".svg": "text", ".webp": "dataurl" }, external: ["electron"],
    plugins: [{ name: "maintenance-fixture", setup(context) {
      context.onResolve({ filter: /^obsidian$/ }, () => ({ path: desktopNodeTestAliases.obsidian }));
      context.onResolve({ filter: /^(?:@earendil-works\/pi-(?:agent-core|coding-agent|ai)(?:\/.*)?|yaml|jsdom)$/ }, args =>
        ({ path: fileURLToPath(import.meta.resolve(args.path)), external: true }));
      usePerfBaseline(context, baseline, /pi-knowledge-maintenance-tool\.ts$/);
    } }]
  });
  const child = spawnSync(process.execPath, [out], { cwd: root, stdio: "inherit", env: { ...process.env, PI_OFFLINE: "1", TMPDIR: directory } });
  process.exitCode = child.status ?? 1;
} finally { await rm(directory, { recursive: true, force: true }); }
