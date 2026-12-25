import { parseMaintenanceInitialActivity } from "../../knowledge-base/maintenance-activity";
import { TASK_INTERRUPTION_REASONS, type TaskInterruptionRecord } from "../../agents/task-resume";
import type { AgentRunSnapshot } from "../../agents/types";
import { normalizePiWorkspacePermission } from "./pi-workspace-access";
import { getDesktopUtil } from "../../platform/desktop-runtime";
import { getDesktopFsPromises } from "../../platform/desktop-filesystem";
import { getDesktopPath } from "../../platform/desktop-paths";
import { loadProductRunIndex, saveProductRunIndex, type ProductRunIndexEntry } from "./product-run-index";

import type {
  PiConversationCatalogEntry,
  PiConversationMemoryMode,
  PiKnowledgeObservation,
  PiMemoryRecallObservation,
  PiProductRunRecord,
  PiProductRunState,
  PiProductRunTerminalState
} from "./contracts";
import {
  PI_NATIVE_FILE_SCHEMA_VERSION,
  PiNativeFileStoreError,
  atomicWriteJsonFile,
  ensurePiNativeVaultFileLayout,
  isNodeErrorWithCode,
  piNativeVaultFileLayout,
  readJsonFileIfPresent,
  requireExactKeys,
  requireNonEmptyString,
  requirePlainObject,
  requireTimestamp,
  serializePiNativeFileWrite,
  stablePathToken,
  type PiNativeVaultFileLayout
} from "./file-store-utils";

const { isDeepStrictEqual } = getDesktopUtil();

const { readdir, stat } = getDesktopFsPromises();
const path = getDesktopPath();
const RUN_FILE_BATCH_SIZE = 16;
const RUN_CACHE_LIMIT = 32;

const PRODUCT_RUN_STATES = new Set<PiProductRunState>([
  "accepted",
  "running",
  "agent_settled",
  "finalizing",
  "product_run_settled"
]);
const PRODUCT_RUN_TERMINAL_STATES = new Set<PiProductRunTerminalState>([
  "completed",
  "failed",
  "cancelled"
]);
const MEMORY_MODES = new Set<PiConversationMemoryMode>([
  "normal",
  "no_memory"
]);
const STATE_RANK: Record<PiProductRunState, number> = {
  accepted: 0,
  running: 1,
  agent_settled: 2,
  finalizing: 3,
  product_run_settled: 4
};

interface ProductRunDocumentV1 {
  schemaVersion: typeof PI_NATIVE_FILE_SCHEMA_VERSION;
  vaultId: string;
  run: PiProductRunRecord;
}

interface LoadedProductRunFile {
  run: PiProductRunRecord;
  fileStamp: string;
}

interface RunInventoryIssue {
  entry?: ProductRunIndexEntry;
  error: PiNativeFileStoreError;
}

export interface PiConversationCatalogBindingReader {
  get(
    conversationId: string
  ): Promise<Readonly<PiConversationCatalogEntry> | null>;
}

export interface FileProductRunStoreOptions {
  /** Must be the same common root used by FileConversationCatalog. */
  storageRootPath: string;
  vaultId: string;
  catalog: PiConversationCatalogBindingReader;
  now?: () => number;
  metadataCachePath?: string;
}

export type PiProductRunUpdate = Partial<Pick<
  PiProductRunRecord,
  | "assistantEntryId"
  | "toolCallIds"
  | "state"
  | "terminalState"
  | "activeLeafId"
  | "agentSettledAt"
  | "settledAt"
  | "error"
  | "memoryRecall"
  | "knowledge"
  | "maintenance"
  | "maintenanceActivity"
  | "interruption"
>> & {
  updatedAt?: number;
};

/** File-per-run store containing only Pi Entry / Tool pointers and terminal state. */
export class FileProductRunStore {
  readonly vaultId: string;
  readonly storageRootPath: string;
  readonly vaultRootPath: string;
  readonly rootPath: string;

  private readonly layout: PiNativeVaultFileLayout;
  private readonly catalog: PiConversationCatalogBindingReader;
  private readonly now: () => number;
  private readonly metadataCachePath?: string;
  private readonly metadata = new Map<string, ProductRunIndexEntry>();
  private readonly runCache = new Map<string, LoadedProductRunFile>();
  private preparation: Promise<void> | null = null;
  private cacheLoad: Promise<void> | null = null;
  private inventoryFlight: { scan: Promise<unknown>; issues: RunInventoryIssue[] } | null = null;
  private cacheWrite: Promise<void> | null = null;
  private inventoryChecked = false;
  private metadataDirty = false;
  private inventoryRevision = 0;

  constructor(options: FileProductRunStoreOptions) {
    this.vaultId = requireNonEmptyString(options.vaultId, "vaultId");
    this.layout = piNativeVaultFileLayout(
      options.storageRootPath,
      this.vaultId
    );
    this.storageRootPath = this.layout.storageRootPath;
    this.vaultRootPath = this.layout.vaultRootPath;
    this.rootPath = this.layout.productRunsRootPath;
    this.catalog = options.catalog;
    this.now = options.now ?? Date.now;
    this.metadataCachePath = options.metadataCachePath;
  }

  /** Prepare the local store without forcing every conversation's history to load. */
  async prepare(prepareLayout = ensurePiNativeVaultFileLayout): Promise<void> {
    this.preparation ??= Promise.all([prepareLayout(this.layout), this.loadMetadataCache()]).then(() => undefined).catch(error => {
      this.preparation = null;
      throw error;
    });
    await this.preparation;
  }

  async initialize(): Promise<void> {
    await this.prepare();
    if (!this.inventoryChecked) {
      try { await this.scanMatchingRuns(() => false, cloneProductRun, false); }
      catch (error) { this.inventoryChecked = false; throw error; }
    }
    await this.flushMetadataCache();
  }

  async flushMetadataCache(): Promise<void> {
    const file = this.metadataCachePath;
    if (!file) return;
    if (this.inventoryFlight) await this.inventoryFlight.scan.catch(() => undefined);
    if (this.cacheWrite) await this.cacheWrite;
    if (!this.inventoryChecked || !this.metadataDirty) return;
    this.metadataDirty = false;
    // No update rewrites the snapshot. It is saved after restoration or at disposal.
    const write = serializePiNativeFileWrite(file, () => saveProductRunIndex(file, this.metadata.values())).catch(() => {
      this.metadataDirty = true;
    });
    this.cacheWrite = write;
    try { await write; }
    finally { if (this.cacheWrite === write) this.cacheWrite = null; }
  }

  private async loadMetadataCache(): Promise<void> {
    const file = this.metadataCachePath;
    if (!file) return;
    this.cacheLoad ??= loadProductRunIndex(file).then(entries => {
      for (const entry of entries) if (!this.metadata.has(entry.fileName)) {
        this.metadata.set(entry.fileName, entry);
        this.inventoryRevision++;
      }
    });
    await this.cacheLoad;
  }

  async create(
    input: Readonly<PiProductRunRecord>
  ): Promise<Readonly<PiProductRunRecord>> {
    await this.prepare();
    const candidate = normalizeProductRun(input);
    return await serializePiNativeFileWrite(
      this.storageRootPath,
      async () => {
        await ensurePiNativeVaultFileLayout(this.layout);
        const binding = await this.requireCatalogBinding(candidate);
        if (binding.status === "deleted") {
          throw new PiNativeFileStoreError(
            "invalid-transition",
            `已删除的 Conversation ${candidate.conversationId} 不能创建 ProductRun`
          );
        }
        const existing = await this.read(candidate.productRunId);
        if (existing) {
          if (!isDeepStrictEqual(existing, candidate)) {
            throw new PiNativeFileStoreError(
              "mapping-conflict",
              `productRunId ${candidate.productRunId} 已由另一条 ProductRun 占用`
            );
          }
          return cloneProductRun(existing);
        }
        const readback = await this.writeRun(candidate);
        return cloneProductRun(readback);
      }
    );
  }

  async update(
    productRunId: string,
    update: Readonly<PiProductRunUpdate>
  ): Promise<Readonly<PiProductRunRecord>> {
    await this.prepare();
    const normalizedRunId = requireNonEmptyString(
      productRunId,
      "productRunId"
    );
    assertUpdateKeys(update);
    return await serializePiNativeFileWrite(
      this.storageRootPath,
      async () => {
        const existing = await this.read(normalizedRunId);
        if (!existing) {
          throw new PiNativeFileStoreError(
            "not-found",
            `ProductRun ${normalizedRunId} 不存在`
          );
        }
        await this.requireCatalogBinding(existing);
        if (
          existing.state === "product_run_settled"
          && hasTerminalMutation(existing, update)
        ) {
          throw new PiNativeFileStoreError(
            "invalid-transition",
            `已结算的 ProductRun ${normalizedRunId} 不可改写`
          );
        }
        const updatedAt = requireTimestamp(
          update.updatedAt ?? this.now(),
          "productRun.updatedAt"
        );
        if (updatedAt < existing.updatedAt) {
          throw new PiNativeFileStoreError(
            "invalid-input",
            `ProductRun ${normalizedRunId} 的 updatedAt 不得回退`
          );
        }
        const candidate = normalizeProductRun({
          ...cloneProductRun(existing),
          ...definedUpdate(update),
          updatedAt,
          toolCallIds: update.toolCallIds
            ? [...update.toolCallIds]
            : [...existing.toolCallIds]
        });
        assertStateProgression(existing, candidate);
        const readback = await this.writeRun(candidate);
        return cloneProductRun(readback);
      }
    );
  }

  /** Initial maintenance activity shares this run; its own clock never advances run lifecycle time. */
  async setMaintenanceActivity(productRunId: string, activity: NonNullable<PiProductRunRecord["maintenanceActivity"]>): Promise<void> {
    await this.prepare();
    const id = requireNonEmptyString(productRunId, "productRunId");
    const normalized = parseMaintenanceInitialActivity(activity);
    await serializePiNativeFileWrite(this.storageRootPath, async () => {
      const existing = await this.read(id);
      if (!existing || existing.state === "product_run_settled") return;
      await this.requireCatalogBinding(existing);
      await this.writeRun(normalizeProductRun({ ...cloneProductRun(existing), maintenanceActivity: normalized }));
    });
  }

  async read(
    productRunId: string
  ): Promise<Readonly<PiProductRunRecord> | null> {
    await this.prepare();
    const normalizedRunId = requireNonEmptyString(
      productRunId,
      "productRunId"
    );
    const name = this.runFileName(normalizedRunId);
    const entry = this.metadata.get(name);

    // A file created outside this process may not be present in the warm
    // index yet. Probe only its deterministic path; never rescan every file
    // for a point lookup.
    const loaded = await this.loadProductRunFile(
      path.join(this.rootPath, name),
      `ProductRun ${normalizedRunId}`,
      this.runCache.get(name)
    );
    if (!loaded) {
      if (entry && this.metadata.get(name) === entry) this.removeIndexedRun(name);
      return null;
    }
    if (loaded.run.productRunId !== normalizedRunId) {
      throw new PiNativeFileStoreError(
        "store-corrupt",
        `ProductRun ${normalizedRunId} 的文件名与记录身份不匹配`
      );
    }
    if (this.metadata.get(name) === entry) this.rememberRun(name, loaded);
    return cloneProductRun(loaded.run);
  }

  async list(
    conversationId?: string
  ): Promise<Readonly<PiProductRunRecord>[]> {
    await this.prepare();
    const key = conversationId === undefined
      ? undefined
      : stablePathToken(requireNonEmptyString(conversationId, "conversationId"));
    const select = (entry: ProductRunIndexEntry) => key === undefined || entry.conversationKey === key;
    if (!this.inventoryChecked) return await this.scanMatchingRuns(select, cloneProductRun);
    await this.synchronizeMetadataIndex();
    return await this.readIndexedMatches(select, cloneProductRun);
  }

  /** Only verify positive hints here. Unknown and old runs are checked by the final reader. */
  async recentlyActiveConversations(ids: ReadonlySet<string>, cutoff: number, live: () => boolean): Promise<ReadonlySet<string>> {
    const recent = new Set<string>();
    if (!ids.size || !live()) return recent;
    await this.prepare();
    if (!live()) return recent;
    const pending = new Map([...ids].map(id => [stablePathToken(id), id]));
    const possible: string[] = [];
    for (const entry of this.metadata.values()) {
      if (pending.has(entry.conversationKey) && entry.updatedAt !== undefined && entry.updatedAt >= cutoff) possible.push(entry.fileName);
    }
    await scanRunFiles(possible, async name => {
      const entry = this.metadata.get(name);
      if (!entry || !live()) return;
      const id = pending.get(entry.conversationKey);
      if (!id) return;
      const current = await this.readArchiveRunActivity(entry);
      if (current?.conversationKey === entry.conversationKey && (current.updatedAt ?? 0) >= cutoff) {
        recent.add(id);
        pending.delete(entry.conversationKey);
      }
    });
    return recent;
  }

  /** One scan shares a directory inventory, never the decision to archive.
   * Refresh selected files outside the write queue. latest() also sees
   * in-process writes published between that refresh and the catalog edit. */
  archiveActivityReader() {
    let directoryStamp: string | undefined;
    let revision = -1;
    const filesByConversation = new Map<string, string[]>();
    const filesFor = (id: string) => {
      if (revision !== this.inventoryRevision) {
        filesByConversation.clear();
        for (const { conversationKey, fileName } of this.metadata.values()) {
          const files = filesByConversation.get(conversationKey);
          if (files) files.push(fileName);
          else filesByConversation.set(conversationKey, [fileName]);
        }
        revision = this.inventoryRevision;
      }
      return filesByConversation.get(stablePathToken(id)) ?? [];
    };
    const activity = {
      latest: (id: string) => {
        let latest = 0;
        for (const name of filesFor(id)) {
          const entry = this.metadata.get(name);
          if (entry) latest = Math.max(latest, entry.updatedAt ?? Infinity);
        }
        return latest;
      }
    };
    return async (ids: readonly string[], live: () => boolean) => {
      await this.prepare();
      for (let attempt = 0; attempt < 2 && live(); attempt++) {
        const before = await productRunFileStampIfPresent(this.rootPath);
        if (!this.inventoryChecked) await this.scanMatchingRuns(() => false, cloneProductRun);
        else if (before === null || before !== directoryStamp) await this.synchronizeMetadataIndex();
        // Existing files may change without modifying the directory itself.
        await scanRunFiles(ids.flatMap(filesFor), async name => {
          const entry = this.metadata.get(name);
          if (entry && live()) await this.readArchiveRunActivity(entry);
        });
        const after = await productRunFileStampIfPresent(this.rootPath);
        if (before === after) {
          directoryStamp = before ?? undefined;
          return activity;
        }
        // A rename can replace a known file without changing its name.
        // Retry the selected stamps too, not just the directory listing.
        directoryStamp = undefined;
      }
      // Still changing. Leave this group to the next maintenance pass.
      return { latest: (_id: string) => Infinity };
    };
  }

  private async readArchiveRunActivity(entry: ProductRunIndexEntry): Promise<ProductRunIndexEntry | null> {
    const fileStamp = await productRunFileStampIfPresent(path.join(this.rootPath, entry.fileName));
    if (fileStamp === null) {
      if (this.metadata.get(entry.fileName) === entry) this.removeIndexedRun(entry.fileName);
      return null;
    }
    if (entry.fileStamp === fileStamp && entry.updatedAt !== undefined) return entry;
    return (await this.readIndexedRun(entry, fileStamp))?.entry ?? null;
  }

  /** Inspection does not create storage directories or modify run records. */
  async listReadOnly(conversationId?: string): Promise<Readonly<PiProductRunRecord>[]> {
    const key = conversationId === undefined ? undefined : stablePathToken(requireNonEmptyString(conversationId, "conversationId"));
    return await this.scanMatchingRuns(entry => key === undefined || entry.conversationKey === key, cloneProductRun);
  }

  async listInitialMaintenanceRuns(visible: ReadonlySet<string>): Promise<Pick<PiProductRunRecord, "productRunId" | "conversationId" | "createdAt" | "maintenanceActivity">[]> {
    const keys = new Set([...visible].map(stablePathToken));
    const runs = await this.scanMatchingRuns(
      entry => entry.initialActivity && keys.has(entry.conversationKey),
      run => ({
        productRunId: run.productRunId,
        conversationId: run.conversationId,
        createdAt: run.createdAt,
        maintenanceActivity: structuredClone(run.maintenanceActivity)
      })
    );
    await this.flushMetadataCache();
    return runs;
  }

  /** A provenance lookup must not initialize or scan the historical run index. */
  async readReadOnly(productRunId: string): Promise<Readonly<PiProductRunRecord> | null> {
    const id = requireNonEmptyString(productRunId, "productRunId");
    const loaded = await this.loadProductRunFile(this.runFilePath(id), `ProductRun ${id}`);
    if (!loaded) return null;
    if (loaded.run.productRunId !== id) throw new PiNativeFileStoreError("store-corrupt", "ProductRun file identity mismatch");
    return cloneProductRun(loaded.run);
  }

  private runFilePath(productRunId: string): string {
    return path.join(
      this.rootPath,
      `${stablePathToken(productRunId)}.json`
    );
  }

  /**
   * Discover only added or removed files between warm calls. Existing files
   * keep their metadata entry; `readIndexedRun` checks their stamp before a
   * cached body is reused.
   */
  private async synchronizeMetadataIndex(): Promise<void> {
    const { names, known } = await this.reconcileFileNames();
    await scanRunFiles(names.filter(name => !known.has(name)), async name => {
      const loaded = await this.loadProductRunFile(path.join(this.rootPath, name), `ProductRun file ${name}`);
      if (!loaded) return;
      const entry = this.runMetadata(loaded.run, loaded.fileStamp, name);
      if (!this.metadata.has(name)) this.indexRun(entry);
    });
  }

  private async listRunFileNames(): Promise<string[]> {
    try {
      return (await readdir(this.rootPath)).filter(name => name.endsWith(".json")).sort();
    } catch (error) {
      if (isNodeErrorWithCode(error, "ENOENT")) return [];
      throw error;
    }
  }

  private async reconcileFileNames(): Promise<{ names: string[]; known: Map<string, ProductRunIndexEntry> }> {
    const known = new Map(this.metadata);
    const names = await this.listRunFileNames();
    const existing = new Set(names);
    for (const [name, entry] of known) {
      if (!existing.has(name) && this.metadata.get(name) === entry) this.removeIndexedRun(name);
    }
    return { names, known };
  }

  /** Check every stamp so an external edit or corrupt file is still observed. */
  private async scanMatchingRuns<T extends Pick<PiProductRunRecord, "createdAt" | "productRunId">>(
    select: (entry: ProductRunIndexEntry) => boolean,
    project: (run: PiProductRunRecord) => T,
    tolerateUnrelatedCorruption = true
  ): Promise<T[]> {
    const pending = this.inventoryFlight;
    if (pending) {
      await pending.scan;
      assertInventorySelection(pending.issues, select, tolerateUnrelatedCorruption);
      // Requests that overlapped the initial scan share its inventory. Check
      // their selected files again so an in-flight replacement stays visible.
      return await this.readIndexedMatches(select, project);
    }
    if (this.inventoryChecked) return await this.readMatchingRuns(select, project, tolerateUnrelatedCorruption);
    const issues: RunInventoryIssue[] = [];
    const scan = this.readMatchingRuns(select, project, tolerateUnrelatedCorruption, issues);
    const flight = { scan, issues };
    this.inventoryFlight = flight;
    try {
      const runs = await scan;
      assertInventorySelection(issues, select, tolerateUnrelatedCorruption);
      return runs;
    } finally {
      if (this.inventoryFlight === flight) this.inventoryFlight = null;
    }
  }

  private async readIndexedMatches<T extends Pick<PiProductRunRecord, "createdAt" | "productRunId">>(
    select: (entry: ProductRunIndexEntry) => boolean,
    project: (run: PiProductRunRecord) => T
  ): Promise<T[]> {
    const runs: T[] = [];
    for (const entry of [...this.metadata.values()].filter(select)) {
      const current = await this.readIndexedRun(entry);
      if (current && select(current.entry)) runs.push(project(current.run));
    }
    return runs.sort(compareProductRunIndexEntries);
  }

  private async readMatchingRuns<T extends Pick<PiProductRunRecord, "createdAt" | "productRunId">>(
    select: (entry: ProductRunIndexEntry) => boolean,
    project: (run: PiProductRunRecord) => T,
    tolerateUnrelatedCorruption: boolean,
    inventoryIssues?: RunInventoryIssue[]
  ): Promise<T[]> {
    await this.loadMetadataCache();
    const { names, known } = await this.reconcileFileNames();
    const runs: T[] = [];
    await scanRunFiles(names, async name => {
      const previous = known.get(name), filePath = path.join(this.rootPath, name);
      const fileStamp = await productRunFileStampIfPresent(filePath);
      if (fileStamp === null) {
        if (previous && this.metadata.get(name) === previous) this.removeIndexedRun(name);
        return;
      }
      const unchanged = previous?.fileStamp === fileStamp ? previous : undefined;
      if (unchanged && !select(unchanged)) return;
      try {
        const cached = unchanged && this.runCache.get(name);
        const loaded = await this.loadProductRunFile(filePath, `ProductRun file ${name}`, cached, fileStamp);
        if (!loaded) return;
        const entry = loaded === cached && unchanged ? unchanged : this.runMetadata(loaded.run, loaded.fileStamp, name);
        const current = this.metadata.get(name) === previous;
        if (current) this.indexRun(entry);
        if (select(entry)) {
          runs.push(project(loaded.run));
          if (current) this.cacheRun(name, loaded);
        }
      } catch (error) {
        if (error instanceof PiNativeFileStoreError && error.code === "store-corrupt") {
          if (inventoryIssues) { inventoryIssues.push({ entry: previous, error }); return; }
          if (tolerateUnrelatedCorruption && previous && !select(previous)) return;
        }
        throw error;
      }
    });
    this.inventoryChecked = true;
    return runs.sort(compareProductRunIndexEntries);
  }

  private async readIndexedRun(
    entry: ProductRunIndexEntry,
    fileStamp?: string
  ): Promise<{ run: PiProductRunRecord; entry: ProductRunIndexEntry } | null> {
    const name = entry.fileName;
    const loaded = await this.loadProductRunFile(
      path.join(this.rootPath, name),
      `ProductRun file ${name}`,
      this.runCache.get(name),
      fileStamp
    );
    if (!loaded) {
      if (this.metadata.get(name) === entry) this.removeIndexedRun(name);
      return null;
    }
    const next = this.runMetadata(loaded.run, loaded.fileStamp, name);
    if (this.metadata.get(name) === entry) {
      this.indexRun(next);
      this.cacheRun(name, loaded);
    }
    return { run: loaded.run, entry: next };
  }

  private async loadProductRunFile(
    filePath: string,
    label: string,
    cached?: LoadedProductRunFile,
    fileStamp?: string
  ): Promise<LoadedProductRunFile | null> {
    const stamp = fileStamp ?? await productRunFileStampIfPresent(filePath);
    if (stamp === null) return null;
    if (cached?.fileStamp === stamp) return cached;
    const value = await readJsonFileIfPresent(filePath, label);
    if (value === null) return null;
    return {
      run: parseProductRunDocument(value, this.vaultId).run,
      fileStamp: stamp
    };
  }

  private rememberRun(name: string, loaded: LoadedProductRunFile): void {
    this.indexRun(this.runMetadata(loaded.run, loaded.fileStamp, name));
    this.cacheRun(name, loaded);
  }

  private cacheRun(name: string, loaded: LoadedProductRunFile): void {
    this.runCache.delete(name);
    this.runCache.set(name, loaded);
    const oldest = this.runCache.keys().next();
    if (this.runCache.size > RUN_CACHE_LIMIT && !oldest.done) this.runCache.delete(oldest.value);
  }

  private runMetadata(run: PiProductRunRecord, fileStamp?: string, name?: string): ProductRunIndexEntry {
    const fileName = this.runFileName(run.productRunId);
    if (name !== undefined && name !== fileName) {
      throw new PiNativeFileStoreError("store-corrupt", `ProductRun file ${name} 的文件名与记录身份不匹配`);
    }
    const activity = run.maintenanceActivity;
    return {
      fileName,
      conversationKey: stablePathToken(run.conversationId),
      fileStamp,
      updatedAt: run.updatedAt,
      initialActivity: !!activity && !activity.recordId && (activity.progress.status !== "completed" || (activity.progress.batch?.total ?? 1) > 1)
    };
  }

  private indexRun(next: ProductRunIndexEntry): void {
    const name = next.fileName, previous = this.metadata.get(name);
    if (this.runCache.get(name)?.fileStamp !== next.fileStamp) this.runCache.delete(name);
    if (previous && previous.fileStamp === next.fileStamp && previous.conversationKey === next.conversationKey
      && previous.initialActivity === next.initialActivity && previous.updatedAt === next.updatedAt) return;
    if (previous?.conversationKey !== next.conversationKey) this.inventoryRevision++;
    this.metadataDirty = true;
    this.metadata.set(name, next);
  }

  private removeIndexedRun(name: string): void {
    if (this.metadata.delete(name)) {
      this.metadataDirty = true;
      this.inventoryRevision++;
    }
    this.runCache.delete(name);
  }

  private runFileName(productRunId: string): string {
    return `${stablePathToken(productRunId)}.json`;
  }

  private async requireCatalogBinding(
    run: Pick<PiProductRunRecord, "conversationId" | "piSessionId">
  ): Promise<Readonly<PiConversationCatalogEntry>> {
    const entry = await this.catalog.get(run.conversationId);
    if (!entry) {
      throw new PiNativeFileStoreError(
        "not-found",
        `ProductRun 引用的 Conversation ${run.conversationId} 不存在`
      );
    }
    if (
      entry.vaultId !== this.vaultId
      || entry.piSessionId !== run.piSessionId
    ) {
      throw new PiNativeFileStoreError(
        "mapping-conflict",
        `ProductRun 的 Conversation / Vault / Pi Session 绑定不匹配`
      );
    }
    return entry;
  }

  private async writeRun(
    run: PiProductRunRecord
  ): Promise<PiProductRunRecord> {
    const document: ProductRunDocumentV1 = {
      schemaVersion: PI_NATIVE_FILE_SCHEMA_VERSION,
      vaultId: this.vaultId,
      run: cloneProductRun(run)
    };
    const readback = await atomicWriteJsonFile(
      this.runFilePath(run.productRunId),
      document,
      `ProductRun ${run.productRunId}`,
      (value) => parseProductRunDocument(value, this.vaultId)
    );
    if (!isDeepStrictEqual(readback.run, run)) {
      throw new PiNativeFileStoreError(
        "readback-diverged",
        `ProductRun ${run.productRunId} 语义回读不一致`
      );
    }
    // Another process can replace the file after atomic publication. Index the
    // identity now and let the first disk read associate its body with a stamp.
    this.indexRun(this.runMetadata(readback.run));
    return readback.run;
  }
}

function compareProductRunIndexEntries(
  left: Pick<PiProductRunRecord, "createdAt" | "productRunId">,
  right: Pick<PiProductRunRecord, "createdAt" | "productRunId">
): number {
  return left.createdAt - right.createdAt
    || left.productRunId.localeCompare(right.productRunId);
}

function assertInventorySelection(
  issues: readonly RunInventoryIssue[],
  select: (entry: ProductRunIndexEntry) => boolean,
  tolerateUnrelatedCorruption: boolean
): void {
  const failed = issues.find(issue => !tolerateUnrelatedCorruption || !issue.entry || select(issue.entry));
  if (failed) throw failed.error;
}

async function productRunFileStamp(filePath: string): Promise<string> {
  const details = await stat(filePath, { bigint: true });
  return [details.dev, details.ino, details.mtimeNs, details.ctimeNs, details.size].join(":");
}

async function productRunFileStampIfPresent(filePath: string): Promise<string | null> {
  try { return await productRunFileStamp(filePath); }
  catch (error) { if (isNodeErrorWithCode(error, "ENOENT")) return null; throw error; }
}

async function scanRunFiles(names: readonly string[], visit: (name: string) => Promise<void>): Promise<void> {
  for (let index = 0; index < names.length; index += RUN_FILE_BATCH_SIZE) {
    const batch = await Promise.allSettled(names.slice(index, index + RUN_FILE_BATCH_SIZE).map(visit));
    for (const result of batch) if (result.status === "rejected") throw result.reason;
  }
}

function parseProductRunDocument(
  value: unknown,
  expectedVaultId: string
): ProductRunDocumentV1 {
  try {
    const object = requirePlainObject(value, "ProductRun document");
    requireExactKeys(
      object,
      ["schemaVersion", "vaultId", "run"],
      [],
      "ProductRun document"
    );
    if (object.schemaVersion !== PI_NATIVE_FILE_SCHEMA_VERSION) {
      throw new Error(`不支持 schemaVersion ${String(object.schemaVersion)}`);
    }
    if (object.vaultId !== expectedVaultId) {
      throw new Error("Vault identity 与目录不匹配");
    }
    return {
      schemaVersion: PI_NATIVE_FILE_SCHEMA_VERSION,
      vaultId: expectedVaultId,
      run: normalizeProductRun(object.run)
    };
  } catch (error) {
    if (
      error instanceof PiNativeFileStoreError
      && error.code === "store-corrupt"
    ) {
      throw error;
    }
    throw new PiNativeFileStoreError(
      "store-corrupt",
      `ProductRun document 校验失败：${error instanceof Error ? error.message : String(error)}`
    );
  }
}

function normalizeProductRun(value: unknown): PiProductRunRecord {
  const object = requirePlainObject(value, "ProductRun record");
  requireExactKeys(
    object,
    [
      "productRunId",
      "conversationId",
      "piSessionId",
      "userEntryId",
      "toolCallIds",
      "memoryMode",
      "state",
      "activeLeafId",
      "createdAt",
      "updatedAt"
    ],
    [
      "assistantEntryId",
      "permission",
      "terminalState",
      "agentSettledAt",
      "settledAt",
      "error",
      "memoryRecall",
      "knowledge",
      "maintenance",
      "maintenanceActivity",
      "agentSnapshot",
      "interruption"
    ],
    "ProductRun record"
  );
  if (!Array.isArray(object.toolCallIds)) {
    throw new PiNativeFileStoreError(
      "invalid-input",
      "productRun.toolCallIds 必须是数组"
    );
  }
  const toolCallIds = object.toolCallIds.map((toolCallId, index) =>
    requireNonEmptyString(toolCallId, `productRun.toolCallIds[${index}]`)
  );
  if (new Set(toolCallIds).size !== toolCallIds.length) {
    throw new PiNativeFileStoreError(
      "mapping-conflict",
      "productRun.toolCallIds 不得重复"
    );
  }
  const state = requireProductRunState(object.state);
  const createdAt = requireTimestamp(object.createdAt, "productRun.createdAt");
  const updatedAt = requireTimestamp(object.updatedAt, "productRun.updatedAt");
  if (updatedAt < createdAt) {
    throw new PiNativeFileStoreError(
      "invalid-input",
      "ProductRun updatedAt 不得早于 createdAt"
    );
  }
  const agentSettledAt = optionalTimestamp(
    object.agentSettledAt,
    "productRun.agentSettledAt"
  );
  const settledAt = optionalTimestamp(
    object.settledAt,
    "productRun.settledAt"
  );
  const terminalState = object.terminalState === undefined
    ? undefined
    : requireTerminalState(object.terminalState);
  if (STATE_RANK[state] >= STATE_RANK.agent_settled && agentSettledAt === undefined) {
    throw new PiNativeFileStoreError(
      "invalid-transition",
      `${state} 状态必须保存 agentSettledAt`
    );
  }
  if (
    state === "product_run_settled"
    && (terminalState === undefined || settledAt === undefined)
  ) {
    throw new PiNativeFileStoreError(
      "invalid-transition",
      "product_run_settled 必须同时保存 terminalState 与 settledAt"
    );
  }
  if (settledAt !== undefined && state !== "product_run_settled") {
    throw new PiNativeFileStoreError(
      "invalid-transition",
      "settledAt 只能在 product_run_settled 状态保存"
    );
  }
  if (
    agentSettledAt !== undefined
    && (agentSettledAt < createdAt || agentSettledAt > updatedAt)
  ) {
    throw new PiNativeFileStoreError(
      "invalid-input",
      "agentSettledAt 必须位于 ProductRun 生命周期内"
    );
  }
  if (
    settledAt !== undefined
    && (
      settledAt < (agentSettledAt ?? createdAt)
      || settledAt > updatedAt
    )
  ) {
    throw new PiNativeFileStoreError(
      "invalid-input",
      "settledAt 必须位于 agent settled 之后且不晚于 updatedAt"
    );
  }
  const activeLeafId = object.activeLeafId === null
    ? null
    : requireNonEmptyString(object.activeLeafId, "productRun.activeLeafId");
  const assistantEntryId = object.assistantEntryId === undefined
    ? undefined
    : requireNonEmptyString(
      object.assistantEntryId,
      "productRun.assistantEntryId"
    );
  const error = object.error === undefined
    ? undefined
    : requireNonEmptyString(object.error, "productRun.error");
  const memoryRecall = object.memoryRecall === undefined
    ? undefined
    : requireMemoryRecallObservation(object.memoryRecall);
  const knowledge = object.knowledge === undefined
    ? undefined
    : requireKnowledgeObservation(object.knowledge);
  return {
    productRunId: requireNonEmptyString(
      object.productRunId,
      "productRun.productRunId"
    ),
    conversationId: requireNonEmptyString(
      object.conversationId,
      "productRun.conversationId"
    ),
    piSessionId: requireNonEmptyString(
      object.piSessionId,
      "productRun.piSessionId"
    ),
    userEntryId: requireNonEmptyString(
      object.userEntryId,
      "productRun.userEntryId"
    ),
    ...(assistantEntryId ? { assistantEntryId } : {}),
    ...(object.agentSnapshot === undefined ? {} : { agentSnapshot: requireAgentRunSnapshot(object.agentSnapshot) }),
    toolCallIds,
    memoryMode: requireMemoryMode(object.memoryMode),
    ...(object.permission === undefined ? {} : { permission: normalizePiWorkspacePermission(object.permission) }),
    state,
    ...(terminalState ? { terminalState } : {}),
    activeLeafId,
    ...(agentSettledAt !== undefined ? { agentSettledAt } : {}),
    ...(settledAt !== undefined ? { settledAt } : {}),
    ...(error ? { error } : {}),
    ...(memoryRecall ? { memoryRecall } : {}),
    ...(knowledge ? { knowledge } : {}),
    ...(object.maintenanceActivity === undefined ? {} : { maintenanceActivity: parseMaintenanceInitialActivity(object.maintenanceActivity) }),
    ...(object.maintenance === undefined ? {} : { maintenance: requireMaintenanceOutcome(object.maintenance) }),
    ...(object.interruption === undefined ? {} : { interruption: requireInterruption(object.interruption) }),
    createdAt,
    updatedAt
  };
}

function definedUpdate(update: Readonly<PiProductRunUpdate>): PiProductRunUpdate {
  const output: PiProductRunUpdate = {};
  if (update.assistantEntryId !== undefined) {
    output.assistantEntryId = update.assistantEntryId;
  }
  if (update.toolCallIds !== undefined) output.toolCallIds = [...update.toolCallIds];
  if (update.state !== undefined) output.state = update.state;
  if (update.terminalState !== undefined) output.terminalState = update.terminalState;
  if (update.activeLeafId !== undefined) output.activeLeafId = update.activeLeafId;
  if (update.agentSettledAt !== undefined) output.agentSettledAt = update.agentSettledAt;
  if (update.settledAt !== undefined) output.settledAt = update.settledAt;
  if (update.error !== undefined) output.error = update.error;
  if (update.interruption !== undefined) output.interruption = requireInterruption(update.interruption);
  if (update.memoryRecall !== undefined) {
    output.memoryRecall = { ...update.memoryRecall };
  }
  if (update.maintenanceActivity !== undefined) output.maintenanceActivity = parseMaintenanceInitialActivity(update.maintenanceActivity);
  if (update.maintenance !== undefined) output.maintenance = requireMaintenanceOutcome(update.maintenance);
  if (update.knowledge !== undefined) {
    output.knowledge = { ...update.knowledge };
  }
  return output;
}

function assertUpdateKeys(update: Readonly<PiProductRunUpdate>): void {
  const allowed = new Set([
    "assistantEntryId",
    "toolCallIds",
    "state",
    "terminalState",
    "activeLeafId",
    "agentSettledAt",
    "settledAt",
    "error",
    "memoryRecall",
    "knowledge",
    "maintenance",
    "maintenanceActivity",
    "interruption",
    "updatedAt"
  ]);
  for (const key of Object.keys(update)) {
    if (!allowed.has(key)) {
      throw new PiNativeFileStoreError(
        "invalid-input",
        `ProductRun update 不允许字段 ${key}`
      );
    }
  }
}

function assertStateProgression(
  existing: PiProductRunRecord,
  candidate: PiProductRunRecord
): void {
  if (STATE_RANK[candidate.state] < STATE_RANK[existing.state]) {
    throw new PiNativeFileStoreError(
      "invalid-transition",
      `ProductRun 状态不得从 ${existing.state} 回退到 ${candidate.state}`
    );
  }
  if (
    existing.agentSettledAt !== undefined
    && candidate.agentSettledAt !== existing.agentSettledAt
  ) {
    throw new PiNativeFileStoreError(
      "invalid-transition",
      "ProductRun 的 agentSettledAt 不可改写"
    );
  }
  if (
    existing.terminalState !== undefined
    && candidate.terminalState !== existing.terminalState
  ) {
    throw new PiNativeFileStoreError(
      "invalid-transition",
      "ProductRun 的 terminalState 不可改写"
    );
  }
  if (
    existing.memoryRecall !== undefined
    && !isDeepStrictEqual(existing.memoryRecall, candidate.memoryRecall)
  ) {
    throw new PiNativeFileStoreError(
      "invalid-transition",
      "ProductRun 的 Memory Recall 统计不可改写"
    );
  }
}

function hasTerminalMutation(
  existing: PiProductRunRecord,
  update: Readonly<PiProductRunUpdate>
): boolean {
  const candidate = {
    ...cloneProductRun(existing),
    ...definedUpdate(update),
    updatedAt: update.updatedAt ?? existing.updatedAt,
    toolCallIds: update.toolCallIds
      ? [...update.toolCallIds]
      : [...existing.toolCallIds]
  };
  return !isDeepStrictEqual(candidate, existing);
}

function requireProductRunState(value: unknown): PiProductRunState {
  if (
    typeof value !== "string"
    || !PRODUCT_RUN_STATES.has(value as PiProductRunState)
  ) {
    throw new PiNativeFileStoreError(
      "invalid-input",
      `不支持的 ProductRun state ${String(value)}`
    );
  }
  return value as PiProductRunState;
}

function requireTerminalState(value: unknown): PiProductRunTerminalState {
  if (
    typeof value !== "string"
    || !PRODUCT_RUN_TERMINAL_STATES.has(value as PiProductRunTerminalState)
  ) {
    throw new PiNativeFileStoreError(
      "invalid-input",
      `不支持的 ProductRun terminalState ${String(value)}`
    );
  }
  return value as PiProductRunTerminalState;
}

function requireMemoryMode(value: unknown): PiConversationMemoryMode {
  if (
    typeof value !== "string"
    || !MEMORY_MODES.has(value as PiConversationMemoryMode)
  ) {
    throw new PiNativeFileStoreError(
      "invalid-input",
      `不支持的 ProductRun memoryMode ${String(value)}`
    );
  }
  return value as PiConversationMemoryMode;
}

function requireMemoryRecallObservation(value: unknown): PiMemoryRecallObservation {
  const object = requirePlainObject(value, "productRun.memoryRecall");
  requireExactKeys(object, [
    "result",
    "stage",
    "elapsedMs",
    "scanned",
    "candidates",
    "injected",
    "remaining",
    "exhausted"
  ], [], "productRun.memoryRecall");
  if (
    !["completed", "skipped_no_memory", "failed"].includes(String(object.result))
    || !["loading", "catalog", "matching", "budgeting", "assembling"].includes(String(object.stage))
    || !Number.isSafeInteger(object.elapsedMs) || (object.elapsedMs as number) < 0
    || !Number.isSafeInteger(object.scanned) || (object.scanned as number) < 0
    || !Number.isSafeInteger(object.candidates) || (object.candidates as number) < 0
    || !Number.isSafeInteger(object.injected) || (object.injected as number) < 0
    || !Number.isSafeInteger(object.remaining) || (object.remaining as number) < 0
    || typeof object.exhausted !== "boolean"
    || (object.candidates as number) > (object.scanned as number)
    || (object.injected as number) > (object.candidates as number)
  ) {
    throw new PiNativeFileStoreError("invalid-input", "ProductRun Memory Recall 统计无效");
  }
  return Object.freeze({
    result: object.result as PiMemoryRecallObservation["result"],
    stage: object.stage as PiMemoryRecallObservation["stage"],
    elapsedMs: object.elapsedMs as number,
    scanned: object.scanned as number,
    candidates: object.candidates as number,
    injected: object.injected as number,
    remaining: object.remaining as number,
    exhausted: object.exhausted
  });
}

function requireMaintenanceOutcome(value: unknown): NonNullable<PiProductRunRecord["maintenance"]> {
  const object = requirePlainObject(value, "productRun.maintenance");
  requireExactKeys(object, ["analysisOnly", "processedSourcePaths", "pendingSourcePaths", "warnings"], [], "productRun.maintenance");
  if (typeof object.analysisOnly !== "boolean") throw new Error("Invalid maintenance analysis mode");
  const strings = (field: string): readonly string[] => {
    const values = object[field];
    if (!Array.isArray(values) || values.some((entry) => typeof entry !== "string")) throw new Error(`Invalid maintenance ${field}`);
    return Object.freeze([...(values as string[])]);
  };
  return Object.freeze({ analysisOnly: object.analysisOnly, processedSourcePaths: strings("processedSourcePaths"), pendingSourcePaths: strings("pendingSourcePaths"), warnings: strings("warnings") });
}

function requireKnowledgeObservation(value: unknown): PiKnowledgeObservation {
  const object = requirePlainObject(value, "productRun.knowledge");
  requireExactKeys(object, [
    "workflow",
    "localRetrievalElapsedMs",
    "candidates",
    "returned",
    "remaining",
    "hasMore",
    "exhausted",
    "continuationCount",
    "knowledgeReadCount",
    "memoryRecallUsed",
    "memorySearchUsed",
    "memoryReadUsed",
    "conflictOrFreshnessTriggered"
  ], [
    "modelFirstTextLatencyMs",
    "protocolVersion",
    "preferenceProfileVersion",
    "preferenceState"
  ], "productRun.knowledge");
  const workflow = object.workflow;
  const numericFields = [
    "localRetrievalElapsedMs",
    "candidates",
    "returned",
    "remaining",
    "continuationCount",
    "knowledgeReadCount"
  ] as const;
  const booleanFields = [
    "hasMore",
    "exhausted",
    "memoryRecallUsed",
    "memorySearchUsed",
    "memoryReadUsed",
    "conflictOrFreshnessTriggered"
  ] as const;
  if (
    ![
      "chat",
      "ask",
      "maintain",
      "maintain_preview",
      "maintain_confirm"
    ].includes(String(workflow))
    || numericFields.some((field) =>
      !Number.isSafeInteger(object[field]) || (object[field] as number) < 0
    )
    || booleanFields.some((field) => typeof object[field] !== "boolean")
    || (object.returned as number) > (object.candidates as number)
    || (object.returned as number) + (object.remaining as number)
      > (object.candidates as number)
    || object.hasMore === object.exhausted
    || (
      object.modelFirstTextLatencyMs !== undefined
      && (
        !Number.isSafeInteger(object.modelFirstTextLatencyMs)
        || (object.modelFirstTextLatencyMs as number) < 0
      )
    )
    || (
      object.preferenceState !== undefined
      && object.preferenceState !== "default"
      && object.preferenceState !== "custom"
    )
    || (
      object.protocolVersion !== undefined
      && (
        typeof object.protocolVersion !== "string"
        || !safeVersionToken(object.protocolVersion)
      )
    )
    || (
      object.preferenceProfileVersion !== undefined
      && (
        typeof object.preferenceProfileVersion !== "string"
        || !safeVersionToken(object.preferenceProfileVersion)
      )
    )
    || (
      object.preferenceState !== undefined
      && object.preferenceProfileVersion === undefined
    )
  ) {
    throw new PiNativeFileStoreError(
      "invalid-input",
      "ProductRun Knowledge 诊断统计无效"
    );
  }
  return Object.freeze({
    workflow: workflow as PiKnowledgeObservation["workflow"],
    localRetrievalElapsedMs: object.localRetrievalElapsedMs as number,
    candidates: object.candidates as number,
    returned: object.returned as number,
    remaining: object.remaining as number,
    hasMore: object.hasMore as boolean,
    exhausted: object.exhausted as boolean,
    continuationCount: object.continuationCount as number,
    knowledgeReadCount: object.knowledgeReadCount as number,
    memoryRecallUsed: object.memoryRecallUsed as boolean,
    memorySearchUsed: object.memorySearchUsed as boolean,
    memoryReadUsed: object.memoryReadUsed as boolean,
    conflictOrFreshnessTriggered:
      object.conflictOrFreshnessTriggered as boolean,
    ...(object.modelFirstTextLatencyMs === undefined
      ? {}
      : { modelFirstTextLatencyMs: object.modelFirstTextLatencyMs as number }),
    ...(object.protocolVersion === undefined
      ? {}
      : { protocolVersion: object.protocolVersion }),
    ...(object.preferenceProfileVersion === undefined
      ? {}
      : { preferenceProfileVersion: object.preferenceProfileVersion }),
    ...(object.preferenceState === undefined
      ? {}
      : { preferenceState: object.preferenceState })
  });
}

function safeVersionToken(value: string): boolean {
  return /^[A-Za-z0-9][A-Za-z0-9._:-]{0,159}$/u.test(value);
}

function optionalTimestamp(value: unknown, label: string): number | undefined {
  return value === undefined ? undefined : requireTimestamp(value, label);
}

function cloneProductRun(run: Readonly<PiProductRunRecord>): PiProductRunRecord {
  return {
    ...(run.agentSnapshot ? { agentSnapshot: requireAgentRunSnapshot(run.agentSnapshot) } : {}),
    productRunId: run.productRunId,
    conversationId: run.conversationId,
    piSessionId: run.piSessionId,
    userEntryId: run.userEntryId,
    ...(run.assistantEntryId ? { assistantEntryId: run.assistantEntryId } : {}),
    toolCallIds: [...run.toolCallIds],
    memoryMode: run.memoryMode,
    ...(run.permission === undefined ? {} : { permission: run.permission }),
    state: run.state,
    ...(run.terminalState ? { terminalState: run.terminalState } : {}),
    activeLeafId: run.activeLeafId,
    ...(run.agentSettledAt !== undefined
      ? { agentSettledAt: run.agentSettledAt }
      : {}),
    ...(run.settledAt !== undefined ? { settledAt: run.settledAt } : {}),
    ...(run.error ? { error: run.error } : {}),
    ...(run.memoryRecall ? { memoryRecall: { ...run.memoryRecall } } : {}),
    ...(run.knowledge ? { knowledge: { ...run.knowledge } } : {}),
    ...(run.maintenanceActivity ? { maintenanceActivity: parseMaintenanceInitialActivity(run.maintenanceActivity) } : {}),
    ...(run.maintenance ? { maintenance: requireMaintenanceOutcome(run.maintenance) } : {}),
    ...(run.interruption ? { interruption: requireInterruption(run.interruption) } : {}),
    createdAt: run.createdAt,
    updatedAt: run.updatedAt
  };
}

function requireAgentRunSnapshot(value: unknown): AgentRunSnapshot {
  const raw = requirePlainObject(value, "agentSnapshot");
  requireExactKeys(raw, ["agentId", "name", "position", "styleId"], ["positionDescription", "capabilityIds", "disabledCapabilityIds", "persona", "knowledgeInstructions", "expertId", "expertPackageVersion"], "agentSnapshot");
  if (typeof raw.position !== "string" || !["execution", "analysis", "companion", "creative"].includes(raw.styleId as string)) {
    throw new PiNativeFileStoreError("invalid-input", "Agent run snapshot identity invalid");
  }
  const optional: Partial<AgentRunSnapshot> = {};
  if (raw.positionDescription !== undefined) {
    if (typeof raw.positionDescription !== "string") throw new PiNativeFileStoreError("invalid-input", "Agent run snapshot position description invalid");
    Object.assign(optional, { positionDescription: raw.positionDescription });
  }
  for (const key of ["expertId", "expertPackageVersion"] as const) {
    if (raw[key] !== undefined) Object.assign(optional, { [key]: requireNonEmptyString(raw[key], `agentSnapshot.${key}`) });
  }
  if (raw.knowledgeInstructions !== undefined) {
    if (raw.expertId !== undefined || raw.expertPackageVersion !== undefined || typeof raw.knowledgeInstructions !== "string"
      || Array.from(raw.knowledgeInstructions).length > 4000) throw new PiNativeFileStoreError("invalid-input", "Agent job knowledge invalid");
    Object.assign(optional, { knowledgeInstructions: raw.knowledgeInstructions });
  }
  if (raw.persona !== undefined) {
    if (typeof raw.persona !== "string" || Array.from(raw.persona).length > 4000) throw new PiNativeFileStoreError("invalid-input", "Agent run snapshot persona invalid");
    // Expert snapshots retain public references only; their private text belongs
    // exclusively to the transient request context, never this durable record.
    if (raw.expertId !== undefined || raw.expertPackageVersion !== undefined) throw new PiNativeFileStoreError("invalid-input", "Expert run snapshot must not contain persona text");
    Object.assign(optional, { persona: raw.persona });
  }
  for (const key of ["capabilityIds", "disabledCapabilityIds"] as const) {
    if (raw[key] === undefined) continue;
    if (!Array.isArray(raw[key])) throw new PiNativeFileStoreError("invalid-input", "Agent run snapshot capabilities invalid");
    Object.assign(optional, { [key]: raw[key].map((id, index) => requireNonEmptyString(id, `agentSnapshot.${key}[${index}]`)) });
  }
  return { agentId: requireNonEmptyString(raw.agentId, "agentSnapshot.agentId"), name: requireNonEmptyString(raw.name, "agentSnapshot.name"), position: raw.position, styleId: raw.styleId as AgentRunSnapshot["styleId"], ...optional };
}

function requireInterruption(value: unknown): TaskInterruptionRecord {
  const raw = requirePlainObject(value, "productRun.interruption");
  requireExactKeys(raw, ["at", "reason", "stage"], ["detail", "retryAttempts", "toolCallTextFailure", "providerSettingsId", "modelId"], "productRun.interruption");
  if (!TASK_INTERRUPTION_REASONS.includes(raw.reason as TaskInterruptionRecord["reason"])) throw new Error("Invalid task interruption reason");
  if (typeof raw.stage !== "string" || raw.stage.length > 500) throw new Error("Invalid task interruption stage");
  if (raw.detail !== undefined && (typeof raw.detail !== "string" || raw.detail.length > 2000)) throw new Error("Invalid task interruption detail");
  if (raw.retryAttempts !== undefined && (typeof raw.retryAttempts !== "number" || !Number.isSafeInteger(raw.retryAttempts) || raw.retryAttempts < 1)) throw new Error("Invalid task interruption retry count");
  if (raw.toolCallTextFailure !== undefined && raw.toolCallTextFailure !== "model_tool_call_text_disabled" && raw.toolCallTextFailure !== "model_tool_call_text_incompatible") throw new Error("Invalid tool call text failure");
  for (const key of ["providerSettingsId", "modelId"] as const) if (raw[key] !== undefined && (typeof raw[key] !== "string" || !raw[key].trim() || raw[key].length > 500)) throw new Error("Invalid tool call recovery target");
  return { at: requireTimestamp(raw.at, "productRun.interruption.at"), reason: raw.reason as TaskInterruptionRecord["reason"], stage: raw.stage, ...(raw.detail ? { detail: raw.detail } : {}), ...(raw.retryAttempts !== undefined ? { retryAttempts: raw.retryAttempts } : {}),
    ...(raw.toolCallTextFailure ? { toolCallTextFailure: raw.toolCallTextFailure } : {}),
    ...(typeof raw.providerSettingsId === "string" ? { providerSettingsId: raw.providerSettingsId } : {}), ...(typeof raw.modelId === "string" ? { modelId: raw.modelId } : {}) };
}
