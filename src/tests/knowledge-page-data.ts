import assert from "node:assert/strict";
import { runKnowledgeMapDataTests } from "./knowledge-map-data";
import * as fsp from "node:fs/promises";
import * as path from "node:path";
import type { App, CachedMetadata, Pos, TFile } from "obsidian";
import { aggregateKnowledgePageActivity, loadKnowledgePageData, type KnowledgePageHost } from "../home/knowledge-page-data";
import { emptyKnowledgeFolderBindings } from "../knowledge-base/folder-bindings";
import { rawDigestFingerprint } from "../knowledge-base/raw-digest";
import { registerKnowledgeFolderBindings } from "../knowledge-base/root-paths";
import { extractMachineSourceMarkers } from "../knowledge-base/knowledge-maintenance-protocol";
import { KnowledgeLinkHealthService } from "../knowledge-base/link-health";
import { scanKnowledgeStructure } from "../knowledge-base/knowledge-structure-scan";
import { loadKnowledgeSourceHealth } from "../knowledge-base/source-health";
import type { KnowledgeBaseDashboardSnapshot } from "../knowledge-base/dashboard";
import type { KnowledgeMaintenanceRecord } from "../knowledge-base/maintenance-record";
import type { KnowledgeBaseMaintenanceHistoryEntry, KnowledgeBaseSettings } from "../settings/settings";

const at = (value: string): number => new Date(value).getTime();
const entry = (runId: string, date: string, overrides: Partial<KnowledgeBaseMaintenanceHistoryEntry> = {}): KnowledgeBaseMaintenanceHistoryEntry => ({ runId, date: date.slice(0, 10), at: at(date), status: "success", mode: "maintain", reportPath: "", ...overrides });
const marker = (source: string, revision = `sha256:${"a".repeat(64)}`): string => `<!-- echoink-source: ${JSON.stringify({ path: source, revision })} -->`;

async function runKnowledgeLinkRefreshTests(): Promise<void> {
  const bindings = emptyKnowledgeFolderBindings();
  Object.assign(bindings.roles.wiki, { enabled: true, readPaths: ["wiki"] });
  Object.assign(bindings.roles.raw, { enabled: true, readPaths: ["wiki/sources"] });
  const files = ["wiki/b.md", "outside/match.md", "wiki/c.md", "wiki/a.md", "wiki/ignore.md",
    "wiki/.hidden.md", "wiki/index.md", "wiki/sources/source.md", "wiki/merged.md", "wiki/diary.md", "wiki/map.md"]
    .map(path => ({ path }) as TFile);
  const position = (offset: number): Pos => {
    const point = { offset, line: 0, col: offset };
    return { start: point, end: point };
  };
  const link = (text: string, offset: number) => ({ link: text, original: `[[${text}]]`, position: position(offset) });
  const property = (text: string) => ({ link: text, original: `[[${text}]]`, key: "refs" });
  const heading = (text: string, level: number, offset: number) => ({ heading: text, level, position: position(offset) });
  const a: CachedMetadata = { links: [link("match", 0)] };
  const caches = new Map<string, CachedMetadata>([
    ["wiki/b.md", {
      links: [link("missing#part", 1), link("missing#part", 2), link("ignored", 3), link("a", 15), link("c", 31)],
      embeds: [link("image.png", 32)],
      frontmatterLinks: [property("a"), property("missing-property")],
      headings: [heading("来源", 2, 10), heading("相关条目", 3, 11), heading("相关条目", 2, 30)],
      frontmatter: { "体检忽略": ["死链：ignored"] },
    }],
    ["wiki/c.md", { links: [link("b", 31)], headings: [heading("Related", 2, 10), heading("Reset", 1, 31)] }],
    ["wiki/a.md", a],
    ["wiki/ignore.md", { frontmatter: { "体检忽略": ["孤立页"] } }],
    ["wiki/merged.md", { frontmatter: { "已合并到": "" } }],
    ["wiki/diary.md", { frontmatter: { "echoink-english-diary": "" } }],
    ["wiki/map.md", { sections: [{ type: "html", position: position(4) }], headings: [heading("Map", 2, 0)] }],
  ]);
  const callbacks = new Map<string, () => void>();
  const targets = new Map([ ["a", "wiki/a.md"], ["b", "wiki/b.md"], ["c", "wiki/c.md"], ["match", "outside/match.md"] ]);
  const metadataReads: string[] = [];
  let resolutions = 0;
  const metadataCache = {
    resolvedLinks: Object.fromEntries(files.filter(file => file.path !== "wiki/a.md").map(file => [file.path, {}])),
    getFileCache(file: TFile) { metadataReads.push(file.path); return caches.get(file.path) ?? null; },
    getFirstLinkpathDest(text: string) { resolutions++; return files.find(file => file.path === targets.get(text)) ?? null; },
    on(event: string, callback: () => void) { callbacks.set(event, callback); return event; },
    offref(event: string) { callbacks.delete(event); },
  };
  const workspace = { layoutReady: true };
  const app = { vault: { getMarkdownFiles: () => files }, metadataCache, workspace } as unknown as App;
  const scan = scanKnowledgeStructure(app, bindings);
  assert.deepEqual(scan.files.map(({ path }) => path), ["wiki/b.md", "wiki/c.md", "wiki/a.md", "wiki/ignore.md"]);
  assert.deepEqual(scan.findings, [
    { kind: "broken", path: "wiki/b.md", original: "[[missing#part]]", target: "missing", ignoreKey: "死链：missing" },
    { kind: "broken", path: "wiki/b.md", original: "[[image.png]]", target: "image.png", ignoreKey: "死链：image.png" },
    { kind: "broken", path: "wiki/b.md", original: "[[missing-property]]", target: "missing-property", ignoreKey: "死链：missing-property" },
    { kind: "oneWay", path: "wiki/b.md", target: "wiki/c.md", ignoreKey: "单向相关条目：wiki/c.md" },
    { kind: "isolated", path: "wiki/a.md", ignoreKey: "孤立页" },
  ]);
  assert.equal(new Set(metadataReads).size, metadataReads.length, "one metadata read per Wiki");
  assert.ok(!metadataReads.some(path => /outside|sources|hidden/u.test(path)), "excluded paths do not read metadata");

  const service = new KnowledgeLinkHealthService(app);
  try {
    resolutions = 0;
    const pending = await service.load(bindings);
    assert.equal(pending.state, "unknown", "initial resolution graph is incomplete");
    assert.deepEqual(pending.candidatePaths, ["wiki/a.md", "wiki/b.md", "wiki/c.md", "wiki/ignore.md"]);
    assert.deepEqual(pending.isolatedPaths, []);
    assert.equal(resolutions, 0, "unknown link health does not resolve individual links");
    metadataCache.resolvedLinks["wiki/a.md"] = {};
    assert.deepEqual((await service.load(bindings)).isolatedPaths, ["wiki/a.md"]);

    // An external rename can change an unchanged Wiki's short-name destination.
    targets.set("match", "wiki/b.md");
    assert.deepEqual((await service.load(bindings)).isolatedPaths, []);
    // Changed metadata may be reused in place by the host, even when the file stamp is unchanged.
    a.headings = [heading("Sources", 2, 0)];
    callbacks.get("changed")?.();
    assert.equal((await service.load(bindings)).state, "unknown");
    callbacks.get("resolved")?.();
    assert.deepEqual((await service.load(bindings)).isolatedPaths, ["wiki/a.md"]);

    callbacks.get("deleted")?.();
    assert.equal((await service.load(bindings)).state, "unknown");
    callbacks.get("resolved")?.();
    workspace.layoutReady = false;
    assert.equal((await service.load(bindings)).state, "unknown");
    workspace.layoutReady = true;
    caches.delete("wiki/a.md");
    assert.equal((await service.load(bindings)).state, "unknown", "one candidate is still missing metadata");
    bindings.roles.wiki.readPaths = ["unbound"];
    assert.deepEqual(await service.load(bindings), { state: "ready", candidatePaths: [], isolatedPaths: [] });
  } finally { service.dispose(); }
  assert.equal(callbacks.size, 0, "closing the service releases all metadata listeners");
}

export async function runKnowledgePageDataTests(testRoot: string): Promise<void> {
  runKnowledgeMapDataTests();
  await runKnowledgeLinkRefreshTests();
  // The production calendar uses local days/weeks. Keep fixture wall times local too,
  // so Sunday stays Sunday on both the main computer and the company computer.
  const now = at("2026-01-04T18:00:00"); // Sunday: this week begins in the previous year.
  const monday = at("2025-12-29T00:00:00");
  const history = [
    entry("completed", "2025-12-29T00:00:00", { resultStatus: "completed" }),
    entry("noop", "2026-01-01T10:00:00", { resultStatus: "noop" }),
    entry("partial", "2026-01-01T10:00:00", { resultStatus: "partial" }),
    entry("failed", "2026-01-01T10:00:00", { status: "failed", resultStatus: "failed" }),
    entry("uncertain", "2026-01-01T10:00:00", { resultStatus: "write_uncertain" }),
    entry("cancel", "2026-01-01T10:00:00", { status: "canceled", resultStatus: "cancelled" }),
    entry("legacy", "2026-01-02T10:00:00"),
    entry("legacy-date", "2026-01-03T10:00:00", { at: 0 }),
    entry("dateless", "2026-01-03T10:00:00", { at: 0, date: "" }),
    entry("invalid-date", "2026-01-03T10:00:00", { at: 0, date: "2026-02-30" }),
    entry("future", "2026-01-05T10:00:00"),
    entry("old", "2024-01-01T10:00:00"),
    entry("legacy-partial", "2026-01-02T10:00:00", { completion: "partial" })
  ];
  const data = aggregateKnowledgePageActivity([
    { path: "wiki/start.md", mtime: now, birthtime: monday },
    { path: "wiki/start.md", mtime: now, birthtime: monday },
    { path: "wiki/sunday.md", mtime: now, birthtime: monday - 1 },
    { path: "wiki/edited.md", mtime: now, birthtime: at("2024-01-01T00:00:00") },
    { path: "wiki/unknown.md", mtime: now, birthtime: null }
  ], [...history, history[0]], now);
  assert.equal(data.weekly.weekStart, monday);
  assert.equal(data.weekly.added, 1, "birthtime only; edits, unknown timestamps and overlaps do not create additions");
  assert.equal(data.weekly.organized, 4, "only completed/noop and reliable legacy successes count once");
  assert.equal(data.weekly.unknownCreatedAtCount, 1);
  assert.deepEqual(data.activityDays.find(day => day.date === "2025-12-29"), { date: "2025-12-29", added: 1, organized: 1, total: 2 });
  assert.ok(data.activityDays.some(day => day.date === "2024-01-01"), "old event years remain available to range selectors");
  assert.equal(aggregateKnowledgePageActivity([], [], at("2026-03-09T00:30:00")).weekly.weekStart, at("2026-03-09T00:00:00"), "week boundary survives daylight saving time");
  for (const mode of ["maintain", "reingest", "inbox", "lint", "outputs", "unknown"] as const) {
    const qualifies = ["maintain", "reingest", "inbox", "outputs"].includes(mode);
    for (const resultStatus of [undefined, "completed", "noop"] as const) {
      const modeData = aggregateKnowledgePageActivity([], [entry(`mode-${mode}-${resultStatus}`, "2026-01-01T10:00:00", { mode, resultStatus })], now);
      assert.equal(modeData.weekly.organized, qualifies ? 1 : 0, `${mode}/${resultStatus ?? "legacy-success"}: only proven organization modes count`);
      assert.equal(modeData.activityDays.reduce((total, day) => total + day.organized, 0), qualifies ? 1 : 0, "heatmap and weekly figures use the same mode boundary");
    }
  }

  const vaultPath = path.join(testRoot, "vault");
  await fsp.mkdir(vaultPath);
  const write = async (relative: string, text = "synthetic"): Promise<void> => { await fsp.mkdir(path.dirname(path.join(vaultPath, relative)), { recursive: true }); await fsp.writeFile(path.join(vaultPath, relative), text); };
  let bindings = emptyKnowledgeFolderBindings();
  for (const [role, roots] of Object.entries({ raw: ["sources", "sources/nested"], wiki: ["wiki", "wiki/sub"], projects: ["projects", "projects/a"], inbox: ["inbox", "lost-inbox"] })) {
    bindings.roles[role as "raw" | "wiki" | "projects" | "inbox"] = { enabled: true, readPaths: roots, writePath: roots[0], allowedSubdirectories: [], compatibilityReadScopes: true };
  }
  const unregister = registerKnowledgeFolderBindings(vaultPath, () => bindings);
  let linkService: KnowledgeLinkHealthService | null = null;
  try {
    await write("sources/existing.md", "source revision has changed");
    await write("sources/nested/one.pdf");
    await write("sources/not-supported.exe");
    await write("wiki/missing.md", marker("sources/missing.md"));
    await write("wiki/changed.md", marker("sources/existing.md"));
    await write("wiki/old.md", "[[sources/ordinary-missing.md]]");
    await write("wiki/invalid.md", marker("../outside.md") + marker("sources/invalid.md", "bad-revision"));
    await write("wiki/unbound.md", marker("old-sources/missing.md"));
    await write("wiki/sub/linked.md");
    await write("wiki-prefix/excluded.md");
    await write("outside/incoming.md", "[[wiki/sub/linked]]");
    await write("projects/a/child.md");
    await fsp.mkdir(path.join(vaultPath, "projects/a/deep"));
    await fsp.mkdir(path.join(vaultPath, "projects/b"));
    await write("inbox/idea.md");
    assert.deepEqual([...extractMachineSourceMarkers(marker("sources/missing.md") + "\n[[sources/manual.md]]").keys()], ["sources/missing.md"], "machine evidence is distinct from hand-written links");
    const sources = await loadKnowledgeSourceHealth(vaultPath, bindings, ["wiki/missing.md", "wiki/changed.md", "wiki/old.md", "wiki/invalid.md", "wiki/unbound.md", "wiki/read-failed.md"]);
    assert.deepEqual(sources.missing, [{ path: "wiki/missing.md", sourcePaths: ["sources/missing.md"] }]);
    assert.equal(sources.unknownCount, 4, "no marker, invalid/unbound marker and read failure remain unknown");
    const strictCases = [
      { name: "extra-field", invalid: true, content: `<!-- echoink-source: ${JSON.stringify({ path: "sources/missing.md", revision: `sha256:${"a".repeat(64)}`, extra: true })} -->` },
      { name: "conflicting-revisions", invalid: true, content: `${marker("sources/missing.md")}\n${marker("sources/missing.md", `sha256:${"b".repeat(64)}`)}` },
      { name: "mixed-malformed", invalid: true, content: `${marker("sources/missing.md")}\n<!-- echoink-source: not-json -->` },
      { name: "mixed-invalid-json", invalid: true, content: `${marker("sources/missing.md")}\n<!-- echoink-source: {"path": } -->` },
      { name: "no-marker", invalid: false, content: "# Legacy note without machine evidence" },
      { name: "ordinary-link", invalid: false, content: "[[sources/missing.md]]" }
    ];
    const wikiRoots = bindings.roles.wiki.readPaths;
    bindings.roles.wiki.readPaths = [...wikiRoots, "strict-cases"];
    try {
      for (const testCase of strictCases) {
        const relative = `strict-cases/${testCase.name}.md`;
        await write(relative, testCase.content);
        if (testCase.invalid) assert.throws(() => extractMachineSourceMarkers(testCase.content), /knowledge_candidate_source_marker/u, "formal parser rejects the entire invalid marker set");
        else assert.equal(extractMachineSourceMarkers(testCase.content).size, 0, "human links alone are not machine evidence");
        const checked = await loadKnowledgeSourceHealth(vaultPath, bindings, [relative]);
        assert.deepEqual(checked, { state: "unknown", missing: [], unknownCount: 1, checkedCount: 0 }, `${testCase.name} cannot become a missing-source problem`);
      }
    } finally { bindings.roles.wiki.readPaths = wikiRoots; }
    await fsp.symlink(path.join(vaultPath, "sources/existing.md"), path.join(vaultPath, "sources/symlink.md"));
    await write("wiki/symlink.md", marker("sources/symlink.md"));
    assert.equal((await loadKnowledgeSourceHealth(vaultPath, bindings, ["wiki/symlink.md"])).missing.length, 0, "unsafe targets are unknown rather than missing");

    const filePaths = ["wiki/missing.md", "wiki/changed.md", "wiki/old.md", "wiki/invalid.md", "wiki/unbound.md", "wiki/sub/linked.md", "wiki/symlink.md", "projects/a/child.md", "outside/incoming.md"];
    const graph = Object.fromEntries(filePaths.map(file => [file, {} as Record<string, number>]));
    graph["outside/incoming.md"] = { "wiki/sub/linked.md": 1 };
    graph["wiki/old.md"] = { "wiki/old.md": 1, "sources/nested/one.pdf": 1 };
    const app = { vault: { adapter: { getBasePath: () => vaultPath }, getMarkdownFiles: () => filePaths.map(file => ({ path: file })) },
      metadataCache: { resolvedLinks: graph, on: () => ({}), offref() {}, getFileCache: () => ({}) }, workspace: { layoutReady: true } } as unknown as App;
    linkService = new KnowledgeLinkHealthService(app);
    const sharedLinks = await linkService.load(bindings);
    assert.ok(sharedLinks.isolatedPaths.includes("wiki/sub/linked.md"), "outside, source and project links do not connect Wiki knowledge");
    assert.ok(sharedLinks.isolatedPaths.includes("wiki/old.md"), "self and attachment links do not count");
    const health = { score: 73, status: "risk", assessment: "limited" } as KnowledgeBaseDashboardSnapshot["health"];
    const privateFailure = { schemaVersion: 1, recordId: "private", runId: "override", at: Date.now(), date: "2026-10-18", cancelled: false,
      result: { status: "failed", issues: [] }, sources: [], summary: "failed" } as unknown as KnowledgeMaintenanceRecord;
    const host: KnowledgePageHost = { app, settings: { knowledgeBase: { folderBindings: bindings, maintenanceHistory: [entry("override", new Date().toISOString())] } as KnowledgeBaseSettings },
      settingsKnowledgeBindings: () => bindings,
      getKnowledgeSurfaceService: () => ({ getHealthSnapshot: () => health, getMaintenanceRecords: async () => [privateFailure] }) };
    const snapshot = await loadKnowledgePageData(host, Date.now() + 1000);
    assert.strictEqual(snapshot.health, health, "health projection preserves the dashboard score and assessment");
    assert.ok(!("links" in snapshot) && !("sources" in snapshot), "Removed issue pages no longer request legacy link/source projections");
    assert.equal(snapshot.weekly.organized, 0, "private failure supersedes the successful settings copy");
    assert.equal(snapshot.directories.find(directory => directory.role === "raw")?.count, null, "Removed folder cards no longer count raw files");
    assert.equal(snapshot.directories.find(directory => directory.role === "wiki")?.count, 7, "scope matches directory boundaries");
    assert.equal(snapshot.directories.find(directory => directory.role === "projects")?.count, null, "Removed folder cards no longer traverse projects");
    const inbox = snapshot.directories.find(directory => directory.role === "inbox")!;
    assert.equal(inbox.state, "partial"); assert.equal(inbox.count, 1); assert.equal(inbox.roots[1].count, null, "missing roots never become zero");
    assert.equal(snapshot.weekly.added, 7, "real file birthtime reaches the current week's figures");
    assert.equal(snapshot.inboxPendingCount, null, "a missing root makes the pending total unknown");
    bindings.roles.inbox.readPaths = ["inbox"];
    bindings.onboardingGuidePath = "inbox/guide.md";
    for (const special of ["index.md", "folder/base.base.md", "drawing.excalidraw.md", "guide.md"]) await write(`inbox/${special}`);
    await write("inbox/complete.md", "---\n提炼状态: 已提炼\n---\n已整理");
    const readInbox = () => loadKnowledgePageData(host, Date.now() + 1000);
    const pending = await readInbox();
    assert.equal(pending.inboxPendingCount, 1);
    assert.equal(pending.directories.find(directory => directory.role === "inbox")?.count, 6, "the file total includes all six notes");
    const receipt: KnowledgeMaintenanceRecord["sources"][number] = {
      path: "inbox/idea.md", fingerprint: rawDigestFingerprint("inbox/idea.md", Buffer.from("synthetic")), status: "processed", readOnly: true, evidencePaths: ["wiki/old.md"]
    };
    privateFailure.sources = [receipt];
    assert.equal((await readInbox()).inboxPendingCount, 0, "a read-only receipt completes the original without writing its properties");
    assert.equal(await fsp.readFile(path.join(vaultPath, receipt.path), "utf8"), "synthetic");
    await write(receipt.path, "changed body");
    assert.equal((await readInbox()).inboxPendingCount, 1);
    privateFailure.sources = [{ path: receipt.path, status: "failed", fingerprint: receipt.fingerprint, evidencePaths: ["wiki/old.md"] }];
    assert.equal((await readInbox()).inboxPendingCount, 1, "writing Wiki output cannot substitute for successful source finalization");
    await fsp.symlink("idea.md", path.join(vaultPath, "inbox", "unread.md"));
    assert.equal((await readInbox()).inboxPendingCount, null, "a partially read directory does not display a zero");
    await fsp.unlink(path.join(vaultPath, "inbox", "unread.md"));
    const failed = await loadKnowledgePageData({ ...host, getKnowledgeSurfaceService: () => ({ getHealthSnapshot: () => { throw new Error("health unavailable"); }, getMaintenanceRecords: async () => { throw new Error("history unavailable"); } }) });
    assert.equal(failed.health, null); assert.equal(failed.weekly.organized, null); assert.equal(failed.weekly.added, 7);
    assert.ok(failed.errors.health && failed.errors.history);
    assert.equal(failed.inboxPendingCount, null, "failed evidence reads leave the Inbox status unknown");
    assert.ok(failed.errors.activity, "unavailable authoritative history cannot appear as a complete activity heatmap");
    bindings.roles.raw.readPaths = ["removed-source-root"];
    assert.equal((await loadKnowledgeSourceHealth(vaultPath, bindings, ["wiki/missing.md"])).missing.length, 0, "unbinding a source cannot manufacture a missing-file alert");

    bindings = emptyKnowledgeFolderBindings();
    for (const enabled of [false, true]) {
      bindings.roles.wiki.enabled = enabled;
      const empty = await loadKnowledgePageData(host);
      assert.equal(empty.weekly.added, 0);
      assert.equal(empty.errors.activity, undefined, "unconfigured knowledge is an empty page, not a retryable read error");
    }
    bindings.roles.wiki = { enabled: true, readPaths: ["bulk", "bulk/deep"], writePath: "bulk", allowedSubdirectories: [], compatibilityReadScopes: true };
    await Promise.all(Array.from({ length: 1000 }, (_, index) => write(`bulk/deep/note-${index}.md`, `# Synthetic ${index}`)));
    let turns = 0;
    const timer = setInterval(() => { turns++; }, 0);
    const started = performance.now();
    let bulk: Awaited<ReturnType<typeof loadKnowledgePageData>>;
    try { bulk = await loadKnowledgePageData(host, Date.now() + 1000); }
    finally { clearInterval(timer); }
    assert.equal(bulk.directories.find(directory => directory.role === "wiki")?.count, 1000);
    assert.equal(bulk.weekly.added, 1000);
    assert.equal(bulk.activityDays.reduce((total, day) => total + day.added, 0), 1000);
    assert.ok(turns >= 10, "large real-file scans yield to the event loop");
    assert.ok(!("sources" in bulk));
    console.log(`P8 data: calendar/status/dedupe/source boundaries and independent errors passed; 1000 real files in ${Math.round(performance.now() - started)}ms, ${turns} event-loop turns.`);
  } finally { linkService?.dispose(); unregister(); }
}
