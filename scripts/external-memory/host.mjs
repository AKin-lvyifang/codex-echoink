import assert from "node:assert/strict";
import { mkdir, writeFile, readFile } from "node:fs/promises";
import path from "node:path";
import { TFile } from "obsidian";
import { withPersonalMemoryFixture } from "../../src/tests/personal-memory-fixture";
import { EchoInkMcpReadTools } from "../../src/mcp-server/tools";
import { DecisionClient } from "../../src/membership/decision-client";
import { collectChatKnowledgeCandidates } from "../../src/knowledge-base/chat-knowledge-candidates";
import { KnowledgeAgentIndex } from "../../src/knowledge-base/knowledge-agent-index";
import { VaultBodySearch } from "../../src/knowledge-base/vault-body-search";
import { createConceptExplorerPort } from "../../src/knowledge-base/obsidian-concept-explorer";
import { emptyKnowledgeFolderBindings, registerKnowledgeFolderBindings } from "../../src/knowledge-base/root-paths";
import { documents, memories } from "./synthetic.mjs";
import { probability } from "./fake-judge.mjs";

export const delay = 8;
export function withHost(callback, docs = documents, records = memories, judge = probability, expandRelations = true) {
  return withPersonalMemoryFixture(async fixture => {
    const { vaultPath, repository } = fixture;
    const ids = new Map(), files = new Map(), aliases = new Map();
    const settings = emptyKnowledgeFolderBindings();
    for (const role of ["wiki", "raw"]) {
      Object.assign(settings.roles[role], { enabled: true, readPaths: [role] });
      await mkdir(path.join(vaultPath, role));
    }
    for (const note of docs) {
      ids.set(note.path, note.id);
      aliases.set(note.path, note.aliases);
      await writeFile(path.join(vaultPath, note.path), note.content);
      files.set(note.path, Object.assign(new TFile(), { path: note.path, basename: path.basename(note.path, ".md"),
        extension: "md", stat: { mtime: 1, ctime: 1, size: Buffer.byteLength(note.content) } }));
    }
    for (const { id, title, content } of records) {
      const result = await repository.write({ operation: "create", kind: "view", title, content, recallWhen: title,
        basis: "explicit" }, fixture.runtime({ userEntryId: id }));
      ids.set(result.record.id, id);
    }
    const app = {
      vault: { getMarkdownFiles: () => [...files.values()], getAbstractFileByPath: name => files.get(name) ?? null,
        read: file => readFile(path.join(vaultPath, file.path), "utf8") },
      metadataCache: { getFileCache: file => ({ frontmatter: { aliases: aliases.get(file.path) } }), getFirstLinkpathDest: () => null },
      workspace: { getActiveFile: () => null, getLastOpenFiles: () => [] }
    };
    const release = registerKnowledgeFolderBindings(vaultPath, () => settings);
    const body = new VaultBodySearch(app, () => settings, { journalSettings: () => ({ folder: "journal", format: "YYYY-MM-DD", formatHistory: [] }) });
    const index = new KnowledgeAgentIndex({ vaultPath, storageRootPath: path.join(vaultPath, "index"), bodySearch: body });
    const requests = [], candidates = new Map();
    const links = new Map();
    const scoreItem = (input, item) => judge(input, item, input.notes ? links.get(item.id) : undefined);
    const access = { enabled: true, knowledge: true, memory: true, pro: true };
    const decisions = new DecisionClient({ state: () => ({ enabled: true }), token: () => "offline",
      fetch: async (url, method, input) => {
        assert.equal(method, "POST");
        assert.match(url, /^\/api\/decisions\/(memory|knowledge)$/u);
        requests.push(input);
        await new Promise(resolve => setTimeout(resolve, delay));
        return { status: 200, json: { threshold: input.memories ? 0.9 : 0.65,
          probabilities: Object.fromEntries((input.memories ?? input.notes).map(item => [item.id, scoreItem(input, item)])) } };
      } });
    const ports = { access: () => access, memory: async () => fixture,
      knowledge: { ...createConceptExplorerPort(app, index, body), search: input => index.search(input),
        scopeKey: () => body.scopeKey(), allowsPath: name => body.allowsPath(name) },
      context: { body, decisions: () => decisions, noteCandidates: async (question, recent, signal) => {
        const result = await collectChatKnowledgeCandidates({ vaultPath, agentIndex: index, question, recent, signal, expandRelations, timeBudgetMs: 8000 });
        links.clear();
        for (const { wiki, note, safeLead } of result.candidates) {
          const via = wiki?.via;
          if (via?.type === "约束" && safeLead) links.set(note.id, { lead: safeLead, line: `\n${via.type}：${via.reason}` });
        }
        candidates.set(question, result.candidates.map(item => ids.get(item.hit.vaultRelativePath)));
        return result;
      } } };
    const tools = new EchoInkMcpReadTools(ports);
    try { return await callback({ fixture, app, access, ports, tools, ids, requests, candidates, index, body, scoreItem }); }
    finally { tools.invalidateContext(); release(); body.dispose(); }
  }, { watchExternalChanges: false });
}
