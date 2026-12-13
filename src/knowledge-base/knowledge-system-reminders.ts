import type { App, TFile } from "obsidian";
import { fileSummaryBatches } from "./file-summary-batches";
import type { VaultFileChange } from "../platform/vault-events";
import { pathInKnowledgeDirectory, type KnowledgeFolderBindings } from "./folder-bindings";
import { catalogFromDomainMemberships, maintenanceDomainMembership, type MaintenanceDomainMembership } from "./maintenance-domain-catalog";
import { readMaintenanceDomainBlocks, indexMaintenanceDomainMapPaths } from "./maintenance-domain-map";
import {
  readMaintenanceFrontmatter,
  patchKnowledgeProperties,
  type MaintenanceFrontmatterPropertyReader,
  type KnowledgePropertyValue,
} from "./maintenance-source-frontmatter";
import { treeMapPendingCount } from "./maintenance-tree-map";
import { boundWikiMarkdownFiles, isBoundWikiPath } from "./wiki-files";

export interface KnowledgeSystemReminder {
  domain: string;
  mapPath: string;
  mode: "list" | "tree";
  count: number;
  threshold: number;
}
const label = (mode: "list" | "tree") => (mode === "tree" ? "待归位" : "清单");
export function systemReminderKeys(domain: string, mode: "list" | "tree") {
  return {
    count: `上次体系提醒-${domain}-${label(mode)}`,
    deferred: `暂缓体系提醒-${domain}-${label(mode)}`,
  };
}
export function knowledgeSystemReminder(
  content: string,
  domain: string,
  mapPath: string,
  mode: "list" | "tree",
  count: number,
): KnowledgeSystemReminder | null {
  const keys = systemReminderKeys(domain, mode);
  const { read } = readMaintenanceFrontmatter(content);
  return reminderFromFields(domain, mapPath, mode, count, reminderField(read, keys.count), reminderField(read, keys.deferred));
}

type ReminderField = number | boolean | null;

function reminderField(read: MaintenanceFrontmatterPropertyReader, key: string): ReminderField | undefined {
  const property = read(key);
  if (!property.present) return undefined;
  if (property.error) return null;
  return typeof property.value === "number" || typeof property.value === "boolean" ? property.value : null;
}

function reminderFromFields(
  domain: string,
  mapPath: string,
  mode: "list" | "tree",
  count: number,
  last?: ReminderField,
  deferred?: ReminderField
): KnowledgeSystemReminder | null {
  if (
    (last !== undefined && (typeof last !== "number" || !Number.isSafeInteger(last) || last < 0)) ||
    (deferred !== undefined && typeof deferred !== "boolean")
  )
    throw new Error("体系提醒属性类型不兼容，保留原值。");
  const threshold = mode === "tree" ? 10 : 15;
  if (count < threshold || (deferred === true && count < (last ?? 0) + 10))
    return null;
  return { domain, mapPath, mode, count, threshold };
}
export function reminderProperties(
  reminder: KnowledgeSystemReminder,
  deferred = false,
): Record<string, KnowledgePropertyValue> {
  const keys = systemReminderKeys(reminder.domain, reminder.mode);
  return { [keys.count]: reminder.count, [keys.deferred]: deferred };
}
export function deferKnowledgeSystemReminder(
  content: string,
  reminder: KnowledgeSystemReminder,
): string {
  return patchKnowledgeProperties(content, reminderProperties(reminder, true));
}
export function knowledgeSystemReminderText(
  reminder: KnowledgeSystemReminder,
  english = false,
): string {
  return english
    ? `${reminder.domain}: ${reminder.count} ${reminder.mode === "tree" ? "unplaced notes; ready to reorganize" : "notes; ready to organize"}`
    : reminder.mode === "tree"
      ? `${reminder.domain}已有 ${reminder.count} 条待归位，可以重新梳理。`
      : `${reminder.domain}已有 ${reminder.count} 条知识，可以梳理体系。`;
}
export function collectKnowledgeSystemReminders(
  documents: readonly { path: string; content: string }[],
  wikiRoot = "",
): KnowledgeSystemReminder[] {
  return remindersFromDocuments(documents.map(({ path, content }) => summarizeWikiReminder(path, content)), wikiRoot);
}

interface WikiReminderDocument extends MaintenanceDomainMembership {
  readonly startsManagedMap: boolean;
  readonly blocks: readonly { domain: string; mode: "list" | "tree"; pending: number }[];
  readonly markerError?: string;
  readonly malformedFrontmatter: boolean;
  readonly reminderFields: ReadonlyMap<string, ReminderField>;
}

function summarizeWikiReminder(path: string, content: string): WikiReminderDocument {
  const frontmatter = readMaintenanceFrontmatter(content);
  const reminderFields = new Map<string, ReminderField>();
  for (const key of frontmatter.keys) if (key.startsWith("上次体系提醒-") || key.startsWith("暂缓体系提醒-")) {
    const field = reminderField(frontmatter.read, key);
    if (field !== undefined) reminderFields.set(key, field);
  }
  const startsManagedMap = content.includes("<!-- echoink-domain-map:BEGIN");
  const base = { ...maintenanceDomainMembership(path, content, frontmatter.read), startsManagedMap, malformedFrontmatter: frontmatter.malformed, reminderFields };
  if (!content.includes("<!-- echoink-domain-map:")) return { ...base, blocks: [] };
  try {
    const blocks = readMaintenanceDomainBlocks(content).map(block => ({
      domain: block.domain,
      mode: block.mode ?? "list" as const,
      pending: block.mode === "tree" ? treeMapPendingCount(content.slice(block.start, block.end)) : 0
    }));
    return { ...base, blocks };
  } catch (error) {
    return { ...base, blocks: [], markerError: error instanceof Error ? error.message : String(error) };
  }
}

function reminderFromDocument(document: WikiReminderDocument | undefined, domain: string, path: string, mode: "list" | "tree", count: number) {
  const keys = systemReminderKeys(domain, mode);
  const field = (key: string) => document?.malformedFrontmatter ? null : document?.reminderFields.get(key);
  return reminderFromFields(domain, path, mode, count, field(keys.count), field(keys.deferred));
}

function remindersFromDocuments(documents: readonly WikiReminderDocument[], wikiRoot: string): KnowledgeSystemReminder[] {
  const catalog = catalogFromDomainMemberships(documents);
  const counts = new Map(catalog.domains.map(item => [item.domain, item.count]));
  const result: KnowledgeSystemReminder[] = [];
  const owners = new Set<string>();
  const pathsByDomain = new Map<string, string[]>();
  const byPath = new Map<string, WikiReminderDocument>();
  let markerError: string | undefined;
  for (const document of documents) {
    if (!byPath.has(document.path)) byPath.set(document.path, document);
    if (document.domain) {
      const paths = pathsByDomain.get(document.domain);
      if (paths) paths.push(document.path);
      else pathsByDomain.set(document.domain, [document.path]);
    }
    markerError ??= document.markerError;
    if (!document.startsManagedMap) continue;
    if (document.markerError) throw new Error(document.markerError);
    for (const block of document.blocks) {
      owners.add(block.domain);
      const count = block.mode === "tree" ? block.pending : counts.get(block.domain) ?? 0;
      const reminder = reminderFromDocument(document, block.domain, document.path, block.mode, count);
      if (reminder) result.push(reminder);
    }
  }
  const missing = catalog.domains.filter(item => !owners.has(item.domain));
  if (!missing.length) return result;
  // The legacy lookup also validates isolated markers when an unowned domain needs a map.
  if (markerError) throw new Error(markerError);
  const lookup = indexMaintenanceDomainMapPaths(documents.map(document => ({
    path: document.path,
    domains: document.blocks.map(block => block.domain)
  })), wikiRoot);
  for (const item of missing) {
    const mapPath = lookup(item.domain, pathsByDomain.get(item.domain) ?? []);
    const reminder = reminderFromDocument(byPath.get(mapPath), item.domain, mapPath, "list", item.count);
    if (reminder) result.push(reminder);
  }
  return result;
}
type WikiVault = Pick<App["vault"], "getMarkdownFiles"> & Partial<Pick<App["vault"], "read" | "cachedRead">>;
type WikiFile = { file: TFile; path: string };
type WikiStamp = TFile["stat"] | undefined;
type WikiRead = { stamp: WikiStamp; invalidated: boolean; result: Promise<WikiReminderDocument> };
type WikiCacheEntry = { stamp: WikiStamp; size: number; document: WikiReminderDocument };
const WIKI_CACHE_LIMIT = 8_192;
const WIKI_METADATA_BUDGET = 4 * 1024 * 1024;

/** The caller forwards native Vault events and disposes this reader with its view service. */
export class KnowledgeSystemReminderReader {
  private readonly documents = new Map<string, WikiCacheEntry>();
  private readonly reads = new Map<string, WikiRead>();
  private inventory: { signature: string; files: readonly WikiFile[] } | undefined;
  private bindings: KnowledgeFolderBindings | undefined;
  private retainedSize = 0;
  private revision = 0;
  private disposed = false;

  constructor(private readonly vault: WikiVault) {}

  handleVaultChange(event: VaultFileChange): void {
    const bindings = this.bindings;
    if (this.disposed || !bindings) return;
    const targets = event.kind === "rename" ? [event.oldPath, event.path] : [event.path];
    const affected = targets.filter(target => {
      if (this.documents.has(target) || this.reads.has(target)) return true;
      if (event.isFile) return /\.(?:md|markdown)$/iu.test(target) && isBoundWikiPath(bindings, target);
      return isBoundWikiPath(bindings, target)
        || bindings.roles.wiki.enabled && bindings.roles.wiki.readPaths.some(root => pathInKnowledgeDirectory(root, target));
    });
    if (!affected.length) return;
    this.revision++;
    if (event.kind !== "modify" || !event.isFile) this.inventory = undefined;
    for (const target of affected) {
      this.invalidate(target);
      if (!event.isFile) {
        const prefix = `${target}/`;
        for (const path of this.documents.keys()) if (path.startsWith(prefix)) this.removeCached(path);
        for (const path of this.reads.keys()) if (path.startsWith(prefix)) this.invalidate(path);
      }
    }
  }

  async load(bindings: KnowledgeFolderBindings, layoutReady = true): Promise<KnowledgeSystemReminder[]> {
    this.bindings = bindings;
    for (let attempt = 0; attempt < 3 && !this.disposed; attempt++) {
      const revision = this.revision;
      const files = this.wikiFiles(bindings, layoutReady);
      const documents: WikiReminderDocument[] = [];
      const current = () => revision === this.revision && !this.disposed;
      const read = async (entry: WikiFile) => {
        if (entry.file.path === entry.path) return this.readDocument(entry);
        this.inventory = undefined;
        return null;
      };
      for await (const batch of fileSummaryBatches(files, read, current)) {
        if (!current() || !batch.every(document => document !== null)) break;
        documents.push(...batch);
      }
      if (documents.length === files.length && current()) {
        return remindersFromDocuments(documents, bindings.roles.wiki.writePath ?? "");
      }
    }
    // A sync burst already queued another workbench refresh. Skip this
    // optional reminder rather than publishing mixed revisions or an error.
    return [];
  }

  dispose(): void {
    this.disposed = true;
    this.documents.clear();
    this.reads.clear();
    this.inventory = undefined;
    this.bindings = undefined;
    this.retainedSize = 0;
  }

  private wikiFiles(bindings: KnowledgeFolderBindings, layoutReady: boolean): readonly WikiFile[] {
    const signature = JSON.stringify(Object.entries(bindings.roles).filter(([, role]) => role.enabled)
      .map(([role, binding]) => [role, binding.readPaths]));
    if (layoutReady && this.inventory?.signature === signature) return this.inventory.files;
    const files = boundWikiMarkdownFiles(this.vault, bindings).map(file => ({ file, path: file.path }));
    const paths = new Set(files.map(file => file.path));
    for (const path of this.documents.keys()) if (!paths.has(path)) this.removeCached(path);
    const namesSize = files.reduce((sum, { path }) => sum + path.length * 2, 0);
    this.inventory = layoutReady && files.length <= WIKI_CACHE_LIMIT && namesSize <= WIKI_METADATA_BUDGET ? { signature, files } : undefined;
    return files;
  }

  private async readDocument({ file, path }: WikiFile): Promise<WikiReminderDocument | null> {
    const stamp = file.stat ? { ...file.stat } : undefined;
    const cached = this.documents.get(path);
    if (cached && sameWikiStamp(cached.stamp, stamp)) return cached.document;
    this.removeCached(path);
    let reading = this.reads.get(path);
    if (!reading || !sameWikiStamp(reading.stamp, stamp)) {
      this.invalidate(path);
      // Native non-cached reads also cover notifications that preserve all file stats.
      // Publish the in-flight read before an adapter can synchronously emit
      // a replacement event for this path.
      const result = Promise.resolve().then(async () => {
        const markdown = await (this.vault.read?.(file) ?? this.vault.cachedRead?.(file));
        if (markdown === undefined) throw new Error("Wiki 正文暂不可读取。");
        return summarizeWikiReminder(path, markdown);
      });
      reading = { stamp, invalidated: false, result };
      this.reads.set(path, reading);
    }
    try {
      const document = await reading.result;
      if (reading.invalidated || this.disposed || file.path !== path || !sameWikiStamp(stamp, file.stat)) return null;
      if (stamp && this.reads.get(path) === reading && this.bindings && isBoundWikiPath(this.bindings, path)) {
        const size = wikiSummarySize(document);
        if (this.documents.size < WIKI_CACHE_LIMIT && this.retainedSize + size <= WIKI_METADATA_BUDGET) {
          this.documents.set(path, { stamp, size, document });
          this.retainedSize += size;
        }
      }
      return document;
    } catch (error) {
      if (reading.invalidated) return null;
      throw error;
    } finally {
      if (this.reads.get(path) === reading) this.reads.delete(path);
    }
  }

  private removeCached(path: string): void {
    const cached = this.documents.get(path);
    if (cached) this.retainedSize -= cached.size;
    this.documents.delete(path);
  }

  private invalidate(path: string): void {
    this.removeCached(path);
    const reading = this.reads.get(path);
    if (reading) reading.invalidated = true;
    this.reads.delete(path);
  }
}

function sameWikiStamp(a: WikiStamp, b: WikiStamp): boolean {
  return a === b || !!a && !!b && a.mtime === b.mtime && a.ctime === b.ctime && a.size === b.size;
}

function wikiSummarySize(document: WikiReminderDocument): number {
  let size = 192 + (document.path.length + (document.domain?.length ?? 0) + (document.markerError?.length ?? 0)) * 2;
  for (const block of document.blocks) size += 64 + block.domain.length * 2;
  for (const key of document.reminderFields.keys()) size += 64 + key.length * 2;
  return size;
}

/** A one-shot read for callers that do not manage Vault change events. */
export async function loadKnowledgeSystemReminders(app: Pick<App, "vault">, bindings: KnowledgeFolderBindings): Promise<KnowledgeSystemReminder[]> {
  const reader = new KnowledgeSystemReminderReader(app.vault);
  try { return await reader.load(bindings); }
  finally { reader.dispose(); }
}
