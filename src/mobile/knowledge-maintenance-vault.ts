import type { App, TFile } from "obsidian";
import { classifyKnowledgePath, knowledgeFolderConflicts, pathInKnowledgeDirectory, type KnowledgeFolderBindings } from "../knowledge-base/folder-bindings";
import { patchMaintenanceSourceFrontmatter, SourceFrontmatterUnsafeError } from "../knowledge-base/maintenance-source-frontmatter";
import { isMaintenanceSourceCandidate } from "../knowledge-base/raw-digest-core";
import { isGeneralKnowledgeWiki, isKnowledgeMap, knowledgeWikiProperties } from "../knowledge-base/knowledge-wiki-policy";
import { Phase3MaintenanceError } from "../knowledge-base/maintenance-error";
import type { MaintenanceSourceFields, MaintenanceWritingItem } from "../knowledge-base/maintenance-p1-contract";
import { sha256Hex } from "../utils/sha256";
import { assertMobileNoteEditors } from "./note-editor-revision";
import { knowledgePagePosix, strictKnowledgePagePath } from "./knowledge-page-paths";
import type { MobileMaintenanceBatch, MobileMaintenanceJournal } from "./knowledge-maintenance-journal";

export const maintenanceRevision = (text: string): string => `sha256:${sha256Hex(text)}`;
export const maintenancePath = (path: string): string => {
  if (path.length > 490 || path !== path.trim() || /[:#^|[\]\p{Cc}]/u.test(path)) throw new Error("笔记路径无效。");
  return strictKnowledgePagePath(path);
};
const pathAllowed = (path: string): boolean => {
  try { maintenancePath(path); return true; } catch { return false; }
};
export const MOBILE_SOURCE_MAX = 24_000;

export class MobileMaintenanceReview extends Phase3MaintenanceError {
  constructor(readonly path?: string) {
    super("recovery_blocked", path ? `笔记已变化或写入待核对：${path}` : "知识目录已变化，请核对后继续。", path);
  }
}

export class MobileMaintenanceVault {
  constructor(readonly app: App, readonly bindings: KnowledgeFolderBindings) {}

  sourceAllowed(path: string): boolean {
    const role = classifyKnowledgePath(this.bindings, path);
    return (role === "raw" || role === "inbox") && this.writable(path, role)
      && isMaintenanceSourceCandidate(path, this.bindings.onboardingGuidePath);
  }

  wikiAllowed(path: string): boolean {
    return /\.md$/iu.test(path) && this.writable(path, "wiki") && !isKnowledgeMap(path);
  }

  private writable(path: string, role: "raw" | "inbox" | "wiki"): boolean {
    const binding = this.bindings.roles[role], root = binding.writePath;
    return pathAllowed(path) && !!root && binding.enabled && binding.readPaths.includes(root)
      && !this.bindings.migrationIssues.some(issue => issue.startsWith(`${role}：`))
      && pathInKnowledgeDirectory(path, root) && classifyKnowledgePath(this.bindings, path) === role
      && !knowledgeFolderConflicts(this.bindings).some(conflict => pathInKnowledgeDirectory(path, conflict.path));
  }

  async read(path: string): Promise<string | null> {
    maintenancePath(path);
    const { adapter } = this.app.vault;
    const stat = await adapter.stat(path);
    if (!stat) return null;
    if (stat.type !== "file") throw new MobileMaintenanceReview(path);
    return adapter.read(path);
  }

  async pending(path: string, processed: (text: string) => boolean): Promise<string | null> {
    if (!this.sourceAllowed(path)) return null;
    const file = this.app.vault.getFileByPath(path);
    if (!file || file.stat.size > MOBILE_SOURCE_MAX * 3) return null;
    const text = await this.read(path);
    if (text === null || text.length > MOBILE_SOURCE_MAX || processed(text)) return null;
    try { patchMaintenanceSourceFrontmatter(text, { status: "已提炼", summary: "摘要", targetPaths: [] }); }
    catch (error) { if (error instanceof SourceFrontmatterUnsafeError) return null; throw error; }
    return text;
  }

  async target(path: string): Promise<string> {
    if (!this.wikiAllowed(path)) throw new MobileMaintenanceReview(path);
    const parent = knowledgePagePosix.dirname(path);
    if (!this.app.vault.getFolderByPath(parent) || (await this.app.vault.adapter.stat(parent))?.type !== "folder") throw new MobileMaintenanceReview(path);
    const before = await this.read(path);
    if (before !== null && (isKnowledgeMap(path, before) || !isGeneralKnowledgeWiki(knowledgeWikiProperties(before)))) throw new MobileMaintenanceReview(path);
    return path;
  }

  expectedSourceRevision(batch: MobileMaintenanceBatch, path: string): string | undefined {
    const receipt = Object.values(batch.writes).find(write => write.path === path && write.readback);
    return receipt?.after ?? batch.sources[path];
  }

  validateSource(batch: MobileMaintenanceBatch, path: string, text: string | null): void {
    if (text === null || !this.sourceAllowed(path) || maintenanceRevision(text) !== this.expectedSourceRevision(batch, path)) throw new MobileMaintenanceReview(path);
    assertMobileNoteEditors(this.app, path, text);
  }

  async receipt(batch: MobileMaintenanceBatch, call: string, path: string, after?: string, before?: string | null): Promise<{ path: string; contentRevision: string } | null> {
    const intent = batch.writes[call];
    if (!intent) return null;
    if (intent.path !== path || after !== undefined && (intent.after !== after || intent.before !== before)) throw new MobileMaintenanceReview(path);
    if (intent.readback) return { path, contentRevision: intent.after };
    const current = await this.read(path);
    if ((current === null ? null : maintenanceRevision(current)) !== intent.before) throw new MobileMaintenanceReview(path);
    return null;
  }

  private async createNote(path: string, content: string, call: string, guard: () => void): Promise<void> {
    const { vault } = this.app, { adapter } = vault, parent = knowledgePagePosix.dirname(path);
    // Keep incomplete creation bytes out of the note path. A cold retry owns
    // this same private staging file through its already-persisted write intent.
    const staged = `${parent}/.echoink-maintenance-${sha256Hex(call).slice(0, 32)}.tmp`;
    try {
      await adapter.write(staged, content);
      if (await adapter.read(staged) !== content || await adapter.exists(path) || vault.getAbstractFileByPath(path)
        || !vault.getFolderByPath(parent)) throw new MobileMaintenanceReview(path);
      guard();
      await adapter.rename(staged, path);
    } finally {
      // If the process exits during staging, a retry reuses the same private path.
      if (await adapter.exists(staged).catch(() => false)) await adapter.remove(staged).catch(() => {});
    }
  }

  async commit(batch: MobileMaintenanceBatch, journal: MobileMaintenanceJournal, call: string, item: MaintenanceWritingItem,
    content: string, fields: MaintenanceSourceFields | undefined, check: () => void): Promise<boolean> {
    const path = item.targetPath, { vault } = this.app;
    if (fields) {
      if (!this.sourceAllowed(path) || item.sourcePaths.length !== 1 || item.sourcePaths[0] !== path) throw new MobileMaintenanceReview(path);
    } else await this.target(path);
    const expected = item.expectedTarget.kind === "file" ? item.expectedTarget.contentRevision : null;
    const result = maintenanceRevision(content);
    if (await this.receipt(batch, call, path, result, expected)) return true;
    const sources: { file: TFile; source: string; text: string; mtime: number; size: number }[] = [];
    for (const source of Object.keys(batch.sources)) {
      const file = vault.getFileByPath(source);
      if (!file) throw new MobileMaintenanceReview(source);
      const { mtime, size } = file.stat;
      const text = await this.read(source);
      if (text === null) throw new MobileMaintenanceReview(source);
      this.validateSource(batch, source, text);
      sources.push({ file, source, text, mtime, size });
    }
    const guard = () => {
      check();
      for (const { file, source, text, mtime, size } of sources) {
        if (vault.getFileByPath(source) !== file || file.path !== source || file.stat.mtime !== mtime || file.stat.size !== size) throw new MobileMaintenanceReview(source);
        assertMobileNoteEditors(this.app, source, text);
      }
    };
    guard();
    batch.writes[call] = { path, before: expected, after: result, readback: false };
    await journal.update(batch);

    try {
      if (expected === null) {
        if (fields || await this.read(path) !== null || vault.getAbstractFileByPath(path)
          || !vault.getFolderByPath(knowledgePagePosix.dirname(path))) throw new MobileMaintenanceReview(path);
        guard();
        await this.createNote(path, content, call, guard);
      } else {
        const file = vault.getFileByPath(path);
        if (!file) throw new MobileMaintenanceReview(path);
        await vault.process(file, current => {
          guard();
          if (file.path !== path || maintenanceRevision(current) !== expected) throw new MobileMaintenanceReview(path);
          assertMobileNoteEditors(this.app, path, current);
          if (fields && patchMaintenanceSourceFrontmatter(current, fields) !== content) throw new MobileMaintenanceReview(path);
          return content;
        });
      }
    } catch (error) {
      if (error instanceof MobileMaintenanceReview) throw error;
      const current = await this.read(path).catch(() => { throw new MobileMaintenanceReview(path); });
      if ((current === null ? null : maintenanceRevision(current)) !== expected) throw new MobileMaintenanceReview(path);
      throw error;
    }
    // Finish the receipt even if the app moved to the background during a host write.
    const written = await this.read(path);
    if (written === null || maintenanceRevision(written) !== result) throw new Phase3MaintenanceError("recovery_blocked", "写入结果待核对。", path);
    batch.writes[call].readback = true;
    await journal.update(batch);
    return true;
  }
}
