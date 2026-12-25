import esbuild from "esbuild";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { desktopNodeTestAliases, desktopNodeTestBanner } from "./desktop-node-test-host.mjs";

const dir = await mkdtemp(path.join(tmpdir(), "echoink-agent-settings-"));
try {
  const outfile = path.join(dir, "test.mjs");
  await esbuild.build({ entryPoints: ["src/tests/agent-settings-tools.ts"], outfile, sourcemap: "inline", bundle: true, platform: "node", target: "node22",
    format: "esm", banner: desktopNodeTestBanner, loader: { ".md": "text", ".svg": "dataurl", ".webp": "dataurl", ".txt": "text" },
    plugins: [{ name: "offline-host", setup(build) {
      build.onResolve({ filter: /^[^./]/ }, ({ path: id }) => {
        if (id === "obsidian") return { path: desktopNodeTestAliases.obsidian };
        const url = import.meta.resolve(id);
        return { path: url.startsWith("node:") ? url : fileURLToPath(url), external: true };
      });
    } }] });
  await (await import(pathToFileURL(outfile).href)).runAgentSettingsTests(dir);
} finally { await rm(dir, { recursive: true, force: true }); }
