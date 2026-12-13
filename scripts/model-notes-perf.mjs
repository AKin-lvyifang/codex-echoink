import { usePerfBaseline } from "./perf-baseline.mjs";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";
import { desktopNodeTestAliases, desktopNodeTestBanner } from "./desktop-node-test-host.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const baseline = process.argv.find(arg => arg.startsWith("--baseline="))?.slice("--baseline=".length);
if (baseline !== undefined && !/^[a-f\d]{7,40}$/iu.test(baseline)) throw new Error("Use --baseline=<commit-sha>.");
const directory = await mkdtemp(path.join(tmpdir(), "echoink-model-notes-"));
try {
  const outfile = path.join(directory, "notes-fixture.mjs");
  const contents = baseline ? `
    export { parseDiaryGeneration } from "./src/english-diary/prompt";
    export { parseDiaryCandidates } from "./src/diary-organizer/validation";
  ` : `
    import { runEnglishDiaryServiceTests } from "./src/tests/english-diary-service";
    import { runDiaryOrganizerTests } from "./src/tests/diary-organizer";
    await runEnglishDiaryServiceTests();
    await runDiaryOrganizerTests();
  `;
  await build({
    stdin: { contents, resolveDir: root }, outfile, bundle: true, platform: "node", format: "esm", target: "node22",
    alias: desktopNodeTestAliases, banner: desktopNodeTestBanner, loader: { ".md": "text", ".svg": "dataurl", ".webp": "dataurl" },
    plugins: baseline ? [{ name: "original-note-parsers", setup(plugin) {
      usePerfBaseline(plugin, baseline, /\/(english-diary\/prompt|diary-organizer\/validation)\.ts$/);
    } }] : []
  });
  const fixture = await import(pathToFileURL(outfile).href);
  if (baseline) {
    const source = "明天去还书", blocks = [{ id: "block", text: source, start: 0, end: source.length }];
    const privacy = { rules: [{ blockId: "block", mode: "translate" }] };
    assert.throws(() => fixture.parseDiaryGeneration(JSON.stringify({ blocks: [{ id: "block", english: "Return the books tomorrow" }] }), source, blocks, privacy), { code: "english_diary_invalid_result" });
    assert.throws(() => fixture.parseDiaryCandidates(JSON.stringify({ candidates: { type: "TODO", quote: source, text: "还书" } })), /缺少 candidates/u);
    assert.throws(() => fixture.parseDiaryCandidates(JSON.stringify({ candidates: [null, { type: "todo", quote: source, text: "还书" }] })), /整理结果无效/u);
    console.log(`Baseline ${baseline} rejected complete translation without extras, single-candidate reply and mixed extraction.`);
  }
} finally { await rm(directory, { recursive: true, force: true }); }
