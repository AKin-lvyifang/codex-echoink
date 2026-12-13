import { usePerfBaseline } from "./perf-baseline.mjs";
import { spawnSync } from "node:child_process";
import { mkdtemp, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { desktopNodeTestAliases, desktopNodeTestBanner } from "./desktop-node-test-host.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const options = process.argv.slice(2);
const check = options.includes("--check");
const baseline = options.find(option => option.startsWith("--baseline="))?.slice(11);
if (options.some(option => option !== "--check" && !/^--baseline=[a-f0-9]{40}$/u.test(option)) || (check && baseline)) {
  throw new Error("Use --check for the task suite or --baseline=<commit> to measure the original sidebar.");
}
const temporary = await realpath(await mkdtemp(path.join(tmpdir(), "echoink-task-preview-")));
try {
  const output = path.join(temporary, "tasks.mjs");
  const runner = check ? "runAgentTaskTests" : "runTaskPreviewPerf";
  const files = new Set(["src/ui/codex-view.ts", "src/ui/codex-view/task-list.ts", "src/agents/task-presentation.ts"]);
  await build({
    stdin: {
      contents: `import { ${runner} } from "./src/tests/agent-tasks"; await ${runner}(process.env.ECHOINK_TASK_TEST_ROOT, ${JSON.stringify(baseline ?? null)});`,
      resolveDir: root, loader: "ts"
    },
    bundle: true, platform: "node", target: "node22", format: "esm", outfile: output, sourcemap: "inline", logLevel: "silent",
    loader: { ".md": "text", ".txt": "text", ".svg": "dataurl", ".webp": "dataurl" },
    banner: desktopNodeTestBanner,
    plugins: [{ name: "task-preview-fixture", setup(context) {
      context.onResolve({ filter: /^obsidian$/ }, () => ({ path: desktopNodeTestAliases.obsidian }));
      context.onResolve({ filter: /provider-brand-icons$/ }, () => ({ path: path.join(root, "src/tests/composer-provider-brand-shim.ts") }));
      context.onResolve({ filter: /^[^./]/ }, args => {
        if (args.path === "electron") return { path: args.path, external: true };
        const resolved = import.meta.resolve(args.path);
        return { path: resolved.startsWith("node:") ? resolved : fileURLToPath(resolved), external: true };
      });
      usePerfBaseline(context, baseline, files, (contents, file) => {
        if (file.endsWith("/task-list.ts")) {
          // Current regression imports must link but only the original renderer
          // and lifecycle are executed by the comparison.
          contents += "\nexport function updateTaskCardSummary(){} export function restoreAgentTaskListPosition(){} export function disposeAgentTaskListWindow(){}";
        }
        return contents;
      });
    } }]
  });
  const result = spawnSync(process.execPath, ["--enable-source-maps", output], {
    cwd: root, stdio: "inherit", env: { ...process.env, PI_OFFLINE: "1", TMPDIR: temporary, ECHOINK_TASK_TEST_ROOT: temporary }
  });
  process.exitCode = result.status ?? 1;
} finally { await rm(temporary, { recursive: true, force: true }); }
