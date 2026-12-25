import { build } from "esbuild";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { desktopNodeTestAliases, desktopNodeTestBanner } from "./desktop-node-test-host.mjs";

const directory = await mkdtemp(path.join(tmpdir(), "echoink-life-insights-"));
try {
  const outfile = path.join(directory, "life-insights.mjs");
  await build({ entryPoints: ["src/tests/life-insights.ts"], outfile, bundle: true, platform: "node", format: "esm", target: "node22",
    banner: desktopNodeTestBanner, alias: desktopNodeTestAliases, loader: { ".md": "text", ".svg": "dataurl" } });
  await (await import(pathToFileURL(outfile).href)).run();
} finally { await rm(directory, { recursive: true, force: true }); }
