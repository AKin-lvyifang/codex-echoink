import path from "node:path";
import { execFileSync } from "node:child_process";
import { mkdir, realpath, mkdtemp, rm } from "node:fs/promises";
import { homedir } from "node:os";
import { parseArgs } from "node:util";
import { pathToFileURL } from "node:url";
import esbuild from "esbuild";
import { desktopNodeTestAliases, desktopNodeTestBanner } from "../desktop-node-test-host.mjs";

const { values, positionals } = parseArgs({ allowPositionals: true, options: {
  live: { type: "boolean" }, fixture: { type: "string", default: "synthetic" }, judge: { type: "string", default: "fake" },
  "no-relations": { type: "boolean" }, source: { type: "string" }, save: { type: "string" }, compare: { type: "string" }, "labels-b": { type: "string" }
} });
if (values.fixture !== "synthetic" || values.judge !== "fake" || positionals.length > 1)
  throw new Error("Only synthetic fixtures with offline fake decisions are supported");
for (const name of [values.save, values.compare, values["labels-b"]])
  if (name && !/^[a-zA-Z0-9_-]+$/u.test(name)) throw new Error("Use a simple result name");
const base = path.join(homedir(), "EchoInk-TestVaults", "测试仓库-外接个人记忆库验收");
const root = path.resolve(process.env.ECHOINK_TEST_ROOT || path.join(base, "external-memory"));
const wikiBase = path.join(homedir(), "EchoInk-TestVaults", "测试仓库-外接个人记忆库Wiki验收");
if (![base, wikiBase].some(dir => root.startsWith(dir + path.sep))) throw new Error("Choose an isolated acceptance subdirectory");
await mkdir(root, { recursive: true });
if (await realpath(root) !== root) throw new Error("Use a direct acceptance directory");
process.env.TMPDIR = root;
process.env.PI_OFFLINE = "1";
const command = positionals[0] ?? "replay";
if (!["replay","regression","standing","qa","live-check","dashboard"].includes(command)) throw new Error("Unknown external-memory test");
if (values.live && (command !== "replay" || !root.startsWith(base + path.sep) ||
    Object.keys(values).some(key => !["live","fixture","judge"].includes(key))))
  throw new Error("Live replay only supports the merged synthetic run");
// Only the production modules come from Git. Every version uses the same offline host, questions and judge.
const git = (...args) => execFileSync("git", args, { encoding: "utf8", maxBuffer: 8 * 1024 * 1024 });
const dir = await mkdtemp(path.join(root, "runner-"));
async function bundle(entry, source) {
  if (source && !["635e0f68", "42cbb2ef", "e9c64ad3", "181d5c75", "53f1eec2"].includes(source)) throw new Error("Unknown historical source");
  const changed = new Set(source ? git("diff", "--name-only", source, "--", "src").split("\n") : []);
  const output = path.join(dir, entry + ".mjs");
  await esbuild.build({
    plugins: source ? [{ name: "historical-source", setup(build) {
      build.onLoad({ filter: /\.ts$/ }, args => {
        const file = path.relative(process.cwd(), args.path).split(path.sep).join("/");
        if (!changed.has(file)) return;
        return { contents: git("show", source + ":" + file), loader: "ts" };
      });
    } }] : [],
    entryPoints: [`scripts/external-memory/${entry}.mjs`], outfile: output, bundle: true, platform: "node",
    target: "node22", external: ["jsdom"], format: "esm", alias: desktopNodeTestAliases, loader: { ".md": "text", ".webp": "dataurl" },
    banner: { js: desktopNodeTestBanner.js + "\nglobalThis.window = globalThis;" }
  });
  return import(pathToFileURL(output));
}
try {
  const transport = values.live ? globalThis.fetch : undefined;
  let outbound = 0;
  globalThis.fetch = () => { outbound++; throw new Error("External network disabled"); };
  if (values.live || command === "live-check") {
    const runner = await bundle("live");
    await runner.run(root, transport);
  } else {
    const runner = await bundle(command, values.source);
    await runner.run(root, values, async source => (await bundle("host", source)).withHost);
  }
  if (outbound) throw new Error("Unexpected network attempt");
} finally {
  await rm(dir, { recursive: true, force: true });
}
