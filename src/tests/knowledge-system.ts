import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { TFile, TFolder, type App } from "obsidian";
import {
  patchKnowledgeProperties,
  readMaintenanceFrontmatter,
  readMaintenanceFrontmatterProperty,
} from "../knowledge-base/maintenance-source-frontmatter";
import { maintenanceVisibleClassification } from "../knowledge-base/maintenance-p2-planning";
import { maintenanceDomainCatalog } from "../knowledge-base/maintenance-domain-catalog";
import { assertMaintenanceWikiTags } from "../knowledge-base/maintenance-tag-policy";
import {
  knowledgeWikiProperties,
  isGeneralKnowledgeWiki,
} from "../knowledge-base/knowledge-wiki-policy";
import {
  planMaintenanceDomainMaps,
  maintenanceDomainMapModeMarker,
} from "../knowledge-base/maintenance-domain-map";
import { KnowledgeAgentIndex } from "../knowledge-base/knowledge-agent-index";
import { VaultBodySearch } from "../knowledge-base/vault-body-search";
import { KnowledgeLinkHealthService } from "../knowledge-base/link-health";
import { emptyKnowledgeFolderBindings } from "../knowledge-base/folder-bindings";
import { boundWikiMarkdownFiles } from "../knowledge-base/wiki-files";
import { collectKnowledgeSystemReminders, KnowledgeSystemReminderReader, loadKnowledgeSystemReminders } from "../knowledge-base/knowledge-system-reminders";
import {
  knowledgeAnalysisCorpus,
  knowledgeFrameworkPrompt,
  validateKnowledgeDomainAnalysis,
} from "../knowledge-base/knowledge-system-analysis";

export async function runKnowledgeSystemTests(root: string): Promise<void> {
  await assertWorkbenchWikiReminders();
  const before =
    '﻿---\r\ncustom: 0021 # untouched\r\n领域: 旧领域 # domain comment\r\n待核实: false\r\n不是重复:\r\n  - "[[甲]]" # item' +
    ' comment\r\ntags: ["user-tag"]\r\n---\r\n# 正文\r\n用户原文 #我的标签\r\n';
  const patched = patchKnowledgeProperties(before, {
    领域: "新领域",
    待核实: true,
    不是重复: ["[[乙]]"],
    类型: "概念",
  });
  assert.ok(patched.startsWith("\uFEFF---\r\ncustom: 0021 # untouched\r\n"));
  for (const exact of [
    "# domain comment",
    "# item comment",
    'tags: ["user-tag"]\r\n',
    "# 正文\r\n用户原文 #我的标签\r\n",
  ])
    assert.ok(patched.includes(exact));
  assert.deepEqual(readMaintenanceFrontmatterProperty(patched, "不是重复").value, ["[[乙]]"]);
  assert.equal(patchKnowledgeProperties(patched, { 领域: "新领域" }), patched);
  const removed = patchKnowledgeProperties(patched, { 待核实: null });
  assert.equal(readMaintenanceFrontmatterProperty(removed, "待核实").present, false);
  assert.ok(removed.includes('tags: ["user-tag"]\r\n'));
  for (const yaml of [
    "领域: [自定义]",
    "领域:",
    "领域: {a: b}",
    "领域: &a 原值",
    "领域: 旧\n领域: 重复",
  ])
    assert.throws(() => patchKnowledgeProperties(`---\n${yaml}\n---\n原文`, { 领域: "新" }));
  assert.equal(
    maintenanceVisibleClassification("---\n领域: [甲]\n类型: 自定义\n---\n").domainPresent,
    true,
  );
  assert.equal(maintenanceVisibleClassification("---\n领域: [甲]\n---\n").domain, undefined);
  assert.throws(() => assertMaintenanceWikiTags("---\ntags: []\n---\n正文"), /标签/u);
  assert.throws(() => assertMaintenanceWikiTags("正文 #用户标签"), /标签/u);
  assert.throws(() => assertMaintenanceWikiTags("正文", "正文 #旧标签"), /标签/u);
  assertMaintenanceWikiTags("正文\n```md\n#代码示例\n```\n`#示例`\n[[甲#标题]]");
  assertMaintenanceWikiTags(patched, before);
  const catalog = maintenanceDomainCatalog([
    { path: "wiki/甲.md", content: "---\n领域: 学习\n---\n甲" },
    { path: "wiki/乙.md", content: "---\n领域: [错误]\n---\n乙" },
    { path: "wiki/旧.md", content: '---\n领域: 学习\n已合并到: "[[甲]]"\n---\n旧' },
  ]);
  assert.deepEqual(catalog, {
    domains: [{ domain: "学习", count: 1 }],
    incompatible: ["wiki/乙.md"],
  });
  assert.equal(
    isGeneralKnowledgeWiki(knowledgeWikiProperties("---\nechoink-english-diary: true\n---\n")),
    false,
  );
  const entries = [{ path: "wiki/甲.md", title: "甲", domain: "学习", type: "概念" as const }];
  const draft = planMaintenanceDomainMaps({ wikiRoot: "wiki", entries, existing: [] })[0];
  assert.ok(draft.content.includes(maintenanceDomainMapModeMarker("list")));
  assert.deepEqual(
    planMaintenanceDomainMaps({
      wikiRoot: "wiki",
      entries,
      existing: [
        {
          path: draft.targetPath,
          title: "地图",
          aliases: [],
          contentRevision: "x",
          content: draft.content.replace("MODE list", "MODE tree"),
        },
      ],
    })[0].treeDomains,
    ["学习"],
  );
  assert.deepEqual(knowledgeWikiProperties("---\ninvalid: [\n---\n"), {
    merged: false,
    specialized: false,
  });
  const bindings = emptyKnowledgeFolderBindings();
  Object.assign(bindings.roles.wiki, {
    enabled: true,
    readPaths: ["wiki"],
    writePath: "wiki",
    searchEnabled: true,
  });
  const bodies = new Map([
    ["wiki/甲.md", "---\n领域: 学习\n---\n# 甲\n系统测试词 active"],
    ["wiki/乙.md", "# 乙\n系统测试词 connected"],
    ["wiki/旧.md", '---\n已合并到: "[[甲]]"\n---\n# 旧\n系统测试词 merged'],
    ["wiki/index.md", "# 索引\n[[甲]]"],
    ["raw/原文.md", "# 来源\n[[甲]]"],
    ["projects/项目.md", "# 项目\n[[甲]]"],
  ]);
  const vault = path.join(root, "vault");
  for (const [relative, text] of bodies) {
    await mkdir(path.dirname(path.join(vault, relative)), { recursive: true });
    await writeFile(path.join(vault, relative), text);
  }
  const index = new KnowledgeAgentIndex({
    vaultPath: vault,
    storageRootPath: path.join(root, "index"),
  });
  await index.refresh();
  assert.ok(
    !(await index.search({ query: "系统测试词", kinds: ["wiki"] })).hits.some(
      (hit) => hit.vaultRelativePath === "wiki/旧.md",
    ),
  );
  const scans = [];
  for await (const doc of index.scanLinkingDocuments()) scans.push(doc.path);
  assert.ok(!scans.includes("wiki/旧.md"));
  assert.ok(
    (await index.read({ vaultRelativePath: "wiki/旧.md" })).content.includes("merged"),
    "explicit reading stays available",
  );
  const files = [...bodies].map(([name, body]) =>
    Object.assign(new TFile(), {
      path: name,
      basename: path.basename(name, ".md"),
      extension: "md",
      stat: { mtime: 1, ctime: 1, size: body.length },
    }),
  );
  const graph = Object.fromEntries(files.map((file) => [file.path, {}]));
  graph["wiki/index.md"] = { "wiki/甲.md": 1 };
  graph["raw/原文.md"] = { "wiki/甲.md": 1 };
  graph["projects/项目.md"] = { "wiki/甲.md": 1 };
  const app = {
    vault: {
      getMarkdownFiles: () => files,
      getAbstractFileByPath: (name: string) => files.find((file) => file.path === name),
      read: async (file: TFile) => bodies.get(file.path)!,
      cachedRead: async (file: TFile) => bodies.get(file.path)!,
    },
    metadataCache: {
      on: () => ({}),
      offref() {},
      resolvedLinks: graph,
      getFirstLinkpathDest: (link: string) => files.find(file => file.path === link) ?? null,
      getFileCache: (file: TFile) => ({
        links: Object.keys(graph[file.path]).map(link => ({ link, original: `[[${link}]]`,
          position: { start: { offset: 0 }, end: { offset: 1 } } })),
        frontmatter: file.path === "wiki/旧.md" ? { 已合并到: "[[甲]]" } : {},
      }),
    },
    workspace: { layoutReady: true, getActiveFile: () => null, getLastOpenFiles: () => [] },
  } as unknown as App;
  const search = new VaultBodySearch(app, () => bindings);
  assert.ok(
    !(await search.search({ query: "系统测试词", kinds: ["wiki"] })).hits.some(
      (hit) => hit.vaultRelativePath === "wiki/旧.md",
    ),
  );
  assert.ok((await search.read({ vaultRelativePath: "wiki/旧.md" })).content.includes("merged"));
  const health = new KnowledgeLinkHealthService(app);
  assert.deepEqual(
    (await health.load(bindings)).isolatedPaths,
    ["wiki/乙.md", "wiki/甲.md"].sort(),
  );
  graph["wiki/乙.md"] = { "wiki/甲.md": 1 };
  assert.deepEqual((await health.load(bindings)).isolatedPaths, []);
  health.dispose();
  search.dispose();
  const docs = [
    { path: "wiki/甲.md", content: "---\n领域: 学习\n---\n完整正文末尾", revision: "v1" },
  ];
  const corpus = knowledgeAnalysisCorpus(docs);
  assert.ok(knowledgeFrameworkPrompt(corpus, "学习").includes("完整正文末尾"));
  const framework = {
    title: "框架",
    rationale: "组织理由",
    branches: [
      { title: "分支", rationale: "正文依据", entries: [{ path: "wiki/甲.md", why: "全文依据" }] },
    ],
    unplaced: [],
    gaps: [],
  };
  validateKnowledgeDomainAnalysis(
    { domain: "学习", frameworks: [framework, framework] },
    docs,
    "学习",
  );
  assert.throws(
    () =>
      validateKnowledgeDomainAnalysis(
        { domain: "学习", frameworks: [framework, { ...framework, branches: [] }] },
        docs,
        "学习",
      ),
    /完整/u,
  );
  const gap = (title: string) => ({ title, reason: "源文未覆盖", evidencePaths: ["wiki/甲.md"] });
  assert.throws(
    () =>
      validateKnowledgeDomainAnalysis(
        {
          domain: "学习",
          frameworks: [
            { ...framework, gaps: [gap("一"), gap("二")] },
            { ...framework, gaps: [gap("三"), gap("四")] },
          ],
        },
        docs,
        "学习",
      ),
    /每个领域/u,
  );
  console.log(
    "PASS knowledge system: precise properties, incompatible classification, user tags, mode ownersh" +
      "ip, active Wiki in both retrieval paths, Wiki-only isolation, complete read-only proposals.",
  );
}

async function assertWorkbenchWikiReminders(): Promise<void> {
  const bindings = emptyKnowledgeFolderBindings();
  Object.assign(bindings.roles.wiki, { enabled: true, readPaths: ["Wiki"], writePath: "Wiki" });
  Object.assign(bindings.roles.raw, { enabled: true, readPaths: ["Wiki/Raw"] });
  const domainText = (domain: string) => `---\n领域: ${domain}\n---\n正文\n`;
  const fixture = new Map<string, { file: TFile; body: string }>();
  const put = (path: string, body: string): TFile => {
    const known = fixture.get(path);
    const file = known?.file ?? Object.assign(new TFile(path), { extension: path.split(".").at(-1), stat: { mtime: 1, ctime: 1, size: Buffer.byteLength(body) } });
    fixture.set(path, { file, body });
    return file;
  };
  for (let index = 1; index <= 15; index++) put(`Wiki/Study/${index}.md`, domainText("学习"));
  const target = "Wiki/Study/1.md";
  const map = put("Wiki/Study/index.md", "# 旧索引");
  put("Wiki/index.md", "# 根索引");
  const hidden = put("Wiki/Raw/file.md", domainText("跳过"));
  const unrelated = put("Wiki-Two/other.md", domainText("外部"));
  const readPaths: string[] = [];
  let scans = 0, fail: string | undefined;
  let intercept: ((path: string) => Promise<void>) | undefined;
  const vault = {
    getMarkdownFiles() { scans++; return [...fixture.values()].map(item => item.file).filter(file => file.extension === "md"); },
    async read(file: TFile) {
      const path = file.path;
      readPaths.push(path);
      const found = fixture.get(path);
      if (!found || path === fail) throw new Error("synthetic read failure");
      await intercept?.(path);
      return found.body;
    },
  };
  const reader = new KnowledgeSystemReminderReader(vault);
  const modify = (file: TFile) => reader.handleVaultChange({ kind: "modify", file, path: file.path, isFile: true });
  try {
    const matching = boundWikiMarkdownFiles(vault, bindings);
    assert.deepEqual(matching.map(file => file.path), [...fixture.keys()].filter(path => path.startsWith("Wiki/") && !path.startsWith("Wiki/Raw/")));
    const noBinding = structuredClone(bindings); noBinding.roles.wiki.readPaths = [];
    assert.deepEqual(boundWikiMarkdownFiles(vault, noBinding), []);
    assert.equal(scans, 1, "an empty configuration never enumerates the Vault");

    const initial = await reader.load(bindings);
    assert.deepEqual(initial, [{ domain: "学习", mapPath: map.path, mode: "list", count: 15, threshold: 15 }]);
    const coldScans = scans;
    readPaths.length = 0;
    modify(unrelated); modify(hidden);
    const attachment = put("Wiki/Study/attachment.png", "unrelated");
    reader.handleVaultChange({ kind: "create", file: attachment, path: attachment.path, isFile: true });
    assert.deepEqual(await reader.load(bindings), initial);
    assert.equal(scans, coldScans, "unrelated changes don't invalidate the Wiki listing");
    assert.deepEqual(readPaths, [], "an unchanged Wiki doesn't read another body");

    let startReading!: () => void, releaseRead!: () => void;
    const started = new Promise<void>(resolve => { startReading = resolve; });
    const release = new Promise<void>(resolve => { releaseRead = resolve; });
    intercept = async path => {
      if (path !== target) return;
      intercept = undefined;
      startReading();
      await release;
    };
    const file = fixture.get(target)!.file;
    modify(file);
    const original = reader.load(bindings), concurrent = reader.load(bindings);
    await started;
    await Promise.resolve();
    assert.deepEqual(readPaths, [target], "parallel refreshes share one in-flight read");
    put(target, domainText("写作"));
    modify(file);
    releaseRead();
    assert.deepEqual(await Promise.all([original, concurrent]), [[], []], "both reads observe the changed body with identical stat fields");
    assert.deepEqual(readPaths, [target, target], "the invalidated read is retried exactly once");

    put(target, domainText("学习"));
    modify(file);
    fail = target;
    await assert.rejects(reader.load(bindings), /synthetic read failure/u);
    fail = undefined;
    readPaths.length = 0;
    assert.deepEqual(await reader.load(bindings), initial);
    assert.deepEqual(readPaths, [target], "a read failure does not poison the cache or discard unchanged summaries");

    modify(file);
    intercept = async path => { if (path === target) modify(file); };
    assert.deepEqual(await reader.load(bindings), [], "continuous sync skips one optional reminder without an error");
    intercept = undefined;
    assert.deepEqual(await reader.load(bindings), initial, "the next quiet refresh recovers the reminder");

    readPaths.length = 0;
    const added = put("Wiki/Study/added.md", domainText("学习"));
    reader.handleVaultChange({ kind: "create", file: added, path: added.path, isFile: true });
    assert.deepEqual(await reader.load(bindings), [{ ...initial[0], count: 16 }]);
    assert.deepEqual(readPaths, [added.path]);
    fixture.delete(added.path);
    reader.handleVaultChange({ kind: "delete", file: added, path: added.path, isFile: true });
    assert.deepEqual(await reader.load(bindings), initial);
    assert.deepEqual(readPaths, [added.path], "the removed note leaves without any body reads");

    const renamed = "Wiki/Research";
    for (const [path, entry] of [...fixture]) if (path.startsWith("Wiki/Study/")) {
      fixture.delete(path);
      const destination = path.replace("Wiki/Study", renamed);
      Object.assign(entry.file, { path: destination });
      fixture.set(destination, entry);
    }
    const folder = Object.assign(new TFolder(), { path: renamed });
    reader.handleVaultChange({ kind: "rename", file: folder, path: renamed, oldPath: "Wiki/Study", isFile: false });
    const moved = await reader.load(bindings);
    assert.deepEqual(moved, [{ ...initial[0], mapPath: `${renamed}/index.md` }]);
    assert.ok(readPaths.includes(`${renamed}/1.md`));
    readPaths.length = 0;
    bindings.roles.wiki.readPaths = ["Wiki/Empty"];
    assert.deepEqual(await reader.load(bindings), []);
    assert.deepEqual(readPaths, [], "rebinding to an empty scope drops the previous index and all body reads");
    bindings.roles.wiki.readPaths = [renamed];
    bindings.roles.wiki.writePath = renamed;
    assert.deepEqual(await reader.load(bindings), moved);
    assert.ok(readPaths.every(path => path.startsWith(`${renamed}/`)));

    // The one-shot API also supports a host with no folder or event APIs.
    assert.deepEqual(await loadKnowledgeSystemReminders({ vault } as unknown as App, bindings), moved);
  } finally {
    reader.dispose();
  }

  const notes = Array.from({ length: 15 }, (_, index) => ({ path: `Wiki/Inner/${index}.md`, content: domainText("学习") }));
  const root = { path: "Wiki/index.md", content: '# 旧索引\n' };
  const inner = { path: "Wiki/Inner/index.md", content: "# 子目录索引" };
  const merged = { path: "Wiki/Elsewhere/merged.md", content: "---\n领域: 学习\n已合并到: 其他\n---\n" };
  assert.equal(collectKnowledgeSystemReminders([...notes, root, inner])[0].mapPath, inner.path);
  assert.equal(collectKnowledgeSystemReminders([...notes, root, inner, merged])[0].mapPath, root.path,
    "legacy directory selection still considers every classified page, while the count excludes merged pages");
  const named = { path: "Wiki/学习索引.md", content: '---\n"上次体系提醒-学习-清单": 6\n"暂缓体系提醒-学习-清单": true\n---\n' };
  assert.deepEqual(collectKnowledgeSystemReminders([...notes, root, named]), []);
  assert.equal(collectKnowledgeSystemReminders([...notes, root, { ...named, content: named.content.replace(": 6", ": 5") }])[0].mapPath, named.path);
  assert.throws(() => collectKnowledgeSystemReminders([...notes, named, { ...named, path: "Wiki/Elsewhere/学习索引.md" }]), /多个同名索引/u);
  assert.throws(() => collectKnowledgeSystemReminders([...notes, inner, { ...inner, path: "Wiki/Inner/INDEX.md" }]), /目录索引不唯一/u);
  assert.throws(() => collectKnowledgeSystemReminders([notes[0], { ...named, content: named.content.replace(": true", ": [true]") }]), /提醒属性类型不兼容/u,
    "malformed deferred fields are still reported below the reminder threshold");
  const stray = { path: "Wiki/malformed.md", content: "<!-- echoink-domain-map:MODE tree -->" };
  assert.deepEqual(collectKnowledgeSystemReminders([stray]), []);
  assert.throws(() => collectKnowledgeSystemReminders([...notes, stray]), /模式标记/u);

  const properties = '---\n"领域": 学习\n空项:\n属性: &a 字符串\n---\n';
  const parsed = readMaintenanceFrontmatter(properties);
  for (const key of [...parsed.keys, "缺失"]) assert.deepEqual(parsed.read(key), readMaintenanceFrontmatterProperty(properties, key));

  const largeBody = "UNRETAINED_WIKI_BODY ".repeat(70_000);
  let activeReads = 0, peakReads = 0, readingLarge = false;
  const cacheVault = {
    getMarkdownFiles: () => Array.from({ length: 8_200 }, (_, index) =>
      Object.assign(new TFile(`Wiki/${index}.md`), { stat: { mtime: 1, ctime: 1, size: index ? 1 : largeBody.length } })),
    async cachedRead(file: TFile) {
      const large = file.path === "Wiki/0.md";
      if (large) readingLarge = true;
      peakReads = Math.max(peakReads, ++activeReads);
      if (readingLarge) assert.equal(activeReads, 1, "a large document is read separately");
      await Promise.resolve();
      activeReads--;
      if (large) readingLarge = false;
      return large ? largeBody : "x";
    },
  };
  const capped = new KnowledgeSystemReminderReader(cacheVault);
  const capBindings = emptyKnowledgeFolderBindings();
  Object.assign(capBindings.roles.wiki, { enabled: true, readPaths: ["Wiki"] });
  await capped.load(capBindings);
  assert.ok(peakReads > 1 && peakReads <= 6, "small-file reads overlap without loading an entire Vault at once");
  const state = capped as unknown as { documents: Map<string, unknown>; inventory: unknown; retainedSize: number };
  assert.equal(state.documents.size, 8_192);
  assert.equal(state.inventory, undefined, "the cached file list follows the same entry bound");
  assert.ok(state.retainedSize <= 4 * 1024 * 1024);
  assert.doesNotMatch(JSON.stringify(state.documents.get("Wiki/0.md")), /UNRETAINED_WIKI_BODY/u);
  capped.dispose();
  assert.equal(state.documents.size, 0);
  let closedReads = 0;
  const closing = new KnowledgeSystemReminderReader({
    getMarkdownFiles: () => cacheVault.getMarkdownFiles().slice(1, 21),
    async read() {
      closedReads++;
      if (closedReads === 1) closing.dispose();
      return domainText("学习");
    }
  });
  assert.deepEqual(await closing.load(capBindings), []);
  assert.ok(closedReads > 0 && closedReads <= 6, "disposing mid-read never starts the next group");
  console.log("PASS Workbench Wiki reminders: legacy path/conflict rules, dynamic properties, scope changes, concurrent same-stat reads, retry, and bounded metadata.");
}
