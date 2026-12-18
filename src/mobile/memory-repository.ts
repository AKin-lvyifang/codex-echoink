import { prepareMemoryTurnSearch, summarize, summarizeSource } from '../harness/memory/memory-turn-snapshot';
import { parseSecondaryRecord, serializeSecondaryRecord, indexableSecondaryRecords, applySecondaryHit, assertSecondaryPathIdentity, assertUniqueSecondaryIds, SecondaryIdentityError } from '../harness/memory/secondary-memory-core';
import { planMemoryAssociations } from '../harness/memory/memory-association-plan';
import { planDreamCorrections, planUndoDreamCorrection } from '../harness/memory/dream-mutation-plan';
import { defaultDreamState, parseDreamState, DREAM_STATE_RELATIVE_PATH } from '../harness/memory/dream-state-core';
import type { DataAdapter } from "obsidian";
import type { PersonalMemoryKind, PersonalMemoryRecord } from "../harness/memory/personal-memory-contracts";
import { PERSONAL_MEMORY_SCHEMA } from "../harness/memory/personal-memory-contracts";
import { CanonicalMemoryFormatError, canonicalMemoryMetadata, canonicalMemoryPath, canonicalSourceMap, parseCanonicalMemoryRecord, serializeCanonicalMemoryRecord,
  type CanonicalMemoryManifest } from "../harness/memory/personal-memory-core";
import { buildSearchIndexV3 } from "../harness/memory/search-index-core";
import { renderPersonalMemoryOverview } from "../harness/memory/personal-memory-core";
import { emptyUserProfileState, parseUserProfileState, migrateLegacyUserProfileState, reconcileProfileSources, profileSlotDefinition, type UserProfileState } from "../harness/memory/user-profile-core";
import { renderUserMarkdown } from "../harness/memory/cognitive-projection";
import { invalidatedMemoryProductRunIds, productRunIdFromExperienceProfileSourceId } from "../harness/memory/dream-source-group";
import { sha256Hex } from "../utils/sha256";
import { MemoryActivityStore, MEMORY_ACTIVITY_PATH } from "../harness/memory/memory-activity-store";
import { assertMemoryPinLimit } from "../harness/memory/memory-relevance";
import { mobileAtomicFilePort } from "./finance-store";
import { MobileDataConflictError, type MobileStore } from "./store";
import { newVaultId, legacyPathVaultId } from "../storage/vault-identity";
import { preparePortableVaultData } from "../storage/vault-data-migration";
import { mobileVaultMigrationIO } from "./vault-data-migration";

const ROOT = ".echoink/", BASE = "shared-user/", MANIFEST = `${BASE}.runtime/manifest.json`, PROFILE = `${BASE}user-profile-state.json`;
const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;
const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
const lanes = new WeakMap<DataAdapter, Promise<unknown>>();
export const memoryConflict = () => new MobileDataConflictError("记忆内容已变化，请重新读取后再保存；编辑草稿已保留。");
const invalid = () => new MobileDataConflictError("记忆资料损坏或版本不支持，原文件已保留，未用空库覆盖。");
const safe = (path: string) => {
  if (!path.startsWith(BASE) || path.split("/").some(part => !part || part === "." || part === "..") || path.includes("\\") || [...path].some(char => char.charCodeAt(0) < 32)) throw invalid(); return path;
};
export interface MobileCanonicalSnapshot {
  manifest: CanonicalMemoryManifest; secondary: import("../harness/memory/personal-memory-contracts").SecondaryMemoryRecord[]; records: PersonalMemoryRecord[]; profile: UserProfileState; user: string; originals: Map<string, string | null>;
}
interface JournalEntry { relativePath: string; existed: boolean; backupFile?: string; installedHash: string | null }
interface Journal { schemaVersion: 1; transactionId: string; owner: string; operation: string; baseRevision: number; targetRevision: number; entries: JournalEntry[] }
/** Desktop files and global revision, with a Vault DataAdapter instead of Node/fs/watchers. */
export class MobileMemoryRepository {
  private readonly root: string;
  constructor(readonly adapter: DataAdapter, readonly owner: string, private now = Date.now, private mutationIssue?: string | (() => string | undefined), private storageRoot = "") {
    this.root = storageRoot ? `${storageRoot}/${ROOT}` : ROOT;
  }
  private activityFlight?: Promise<MemoryActivityStore>;
  activity(): Promise<MemoryActivityStore> {
    return this.activityFlight ??= this.portableIdentity().then(vaultId => new MemoryActivityStore(vaultId, mobileAtomicFilePort(this.adapter, `${this.root}${MEMORY_ACTIVITY_PATH}`)));
  }
  async memoryActivity() { return (await this.activity()).snapshot(this.now()); }
  async recordRecalledMemories(ids: readonly string[], turnId: string) { try { return (await this.activity()).record(ids, turnId, this.now()); } catch { return false; } }
  async restoreMemoryActivity(id: string) { return (await this.activity()).restore(id, this.now()); }
  private identityFlight?: Promise<string>;
  /** Both adapters run the same inventory, merge and rollback protocol. */
  private portableIdentity(): Promise<string> {
    return this.identityFlight ??= (async () => {
      const io = mobileVaultMigrationIO(this.adapter);
      const saved = await io.read(this.storageRoot ? `${this.storageRoot}/vault-identity.json` : "vault-identity.json");
      if (this.issue() && saved !== null) return (JSON.parse(saved) as { vaultId: string }).vaultId;
      this.assertWritable();
      const basePath = (this.adapter as DataAdapter & { getBasePath?(): string }).getBasePath?.();
      const result = await preparePortableVaultData({ io, root: this.storageRoot, legacyMemoryRoot: ".echoink",
        fallbackVaultId: basePath ? legacyPathVaultId(basePath) : newVaultId(),
        recoverTransactions: async () => {
          await this.recover();
          if (this.storageRoot && await this.adapter.exists(".echoink/shared-user")) {
            const old = new MobileMemoryRepository(this.adapter, this.owner, this.now, this.mutationIssue);
            await old.recover();
          }
        }
      });
      return result.identity.vaultId;
    })().catch(error => { this.identityFlight = undefined; throw error instanceof MobileDataConflictError ? error : new MobileDataConflictError(error instanceof Error ? error.message : String(error)); });
  }
  private issue(): string | undefined { return typeof this.mutationIssue === "function" ? this.mutationIssue() : this.mutationIssue; }
  private assertWritable(): void { const issue = this.issue(); if (issue) throw new MobileDataConflictError(issue); }
  private enqueue<T>(run: () => Promise<T>): Promise<T> {
    const pending = (lanes.get(this.adapter) ?? Promise.resolve()).catch(() => {}).then(run).catch(error => {
      if (error instanceof CanonicalMemoryFormatError) throw invalid();
      throw error;
    });
    lanes.set(this.adapter, pending); return pending;
  }
  private read(path: string): Promise<string | null> { return mobileAtomicFilePort(this.adapter, `${this.root}${safe(path)}`).read(true); }
  private async mkdir(path: string) { let parent = ""; for (const part of `${this.root}${path}`.split("/")) { parent = parent ? `${parent}/${part}` : part; if (!await this.adapter.exists(parent)) await this.adapter.mkdir(parent); } }
  private async replace(path: string, content: string | null, expected: string | null) {
    this.assertWritable();
    if (content === null) { if (await this.read(path) !== expected) throw memoryConflict(); if (expected !== null) await this.adapter.remove(`${this.root}${safe(path)}`); }
    else try { await mobileAtomicFilePort(this.adapter, `${this.root}${safe(path)}`).write(content, expected); }
    catch (error) {
      // The shared atomic file port uses its finance conflict text for Memory too.
      if (error instanceof Error && error.message === "财务资料已变化，请重新打开账本后再编辑；原资料已保留。") throw memoryConflict();
      throw error;
    }
  }
  private async cleanup(directory: string) { this.assertWritable(); await this.adapter.rmdir(`${this.root}${directory}`, true); }
  private async assertNoDesktopTransaction(): Promise<void> {
    const directory = `${BASE}.runtime/transactions`;
    if (!await this.adapter.exists(`${this.root}${directory}`)) return;
    for (const folder of (await this.adapter.list(`${this.root}${directory}`)).folders) {
      const relative = folder.slice(this.root.length), state = (await this.read(`${relative}/state`))?.trim();
      if (relative.split("/").at(-1)?.startsWith("txn_mobile_") || state !== "committed") throw new MobileDataConflictError("桌面或旧版移动记忆事务尚未完成，未读取、恢复或覆盖其中资料。");
    }
  }
  private async recover(): Promise<void> {
    await this.assertNoDesktopTransaction();
    const directory = `${BASE}.runtime/mobile-transactions`;
    if (!await this.adapter.exists(`${this.root}${directory}`)) return;
    const listed = await this.adapter.list(`${this.root}${directory}`);
    const recoveries: { relative: string; entries: { path: string; before: string | null; current: string | null }[] }[] = [];
    for (const folder of listed.folders) {
      const relative = folder.slice(this.root.length), raw = await this.read(`${relative}/plan.json`);
      if (!raw) {
        if (relative.split("/").at(-1)?.startsWith(`txn_mobile_${sha256Hex(this.owner).slice(0, 12)}_`)) { recoveries.push({ relative, entries: [] }); continue; }
        throw new MobileDataConflictError("记忆事务尚未准备完成，请稍后重新读取。");
      }
      let value: unknown; try { value = JSON.parse(raw); } catch { throw invalid(); }
      if (!object(value) || value.schemaVersion !== 1 || value.owner !== this.owner || !Array.isArray(value.entries)) throw new MobileDataConflictError("另一个记忆事务尚未完成，请先完成或恢复原事务。");
      for (const entry of value.entries as unknown[]) if (!object(entry) || typeof entry.relativePath !== "string" || typeof entry.existed !== "boolean"
        || (entry.installedHash !== null && (typeof entry.installedHash !== "string" || !/^[a-f0-9]{64}$/u.test(entry.installedHash)))
        || entry.existed && (typeof entry.backupFile !== "string" || !/^backup\/[0-9]+\.bak$/u.test(entry.backupFile))) throw invalid();
      const plan = value as unknown as Journal;
      const state = (await this.read(`${relative}/state`))?.trim();
      const entries: (typeof recoveries)[number]["entries"] = [];
      if (state !== "committed") {
        for (const entry of [...plan.entries].reverse()) {
          safe(entry.relativePath);
          const before = entry.existed && entry.backupFile ? await this.read(`${relative}/${entry.backupFile}`) : null;
          if (entry.existed && before === null) throw invalid();
          const current = await this.read(entry.relativePath);
          if (current !== before && (current === null ? null : sha256Hex(current)) !== entry.installedHash) throw new MobileDataConflictError("记忆恢复时发现其他修改，原资料与事务备份均已保留。");
          entries.push({ path: entry.relativePath, before, current });
        }
      }
      recoveries.push({ relative, entries });
    }
    // Inspect every pending transaction before restoring or deleting anything.
    // A conflict in a later entry/folder must preserve all original evidence.
    for (const recovery of recoveries) {
      this.assertWritable();
      for (const entry of recovery.entries) {
        if (entry.current !== entry.before) await this.replace(entry.path, entry.before, entry.current);
        else if (entry.before !== null && !await this.adapter.exists(`${this.root}${entry.path}`)) {
          this.assertWritable(); await mobileAtomicFilePort(this.adapter, `${this.root}${entry.path}`).read();
        }
      }
      await this.cleanup(recovery.relative);
    }
  }
  private async transaction(baseRevision: number, targetRevision: number, changes: Map<string, string | null>, expected: Map<string, string | null>, operation: string, guard: () => void = () => {}) {
    this.assertWritable();
    guard();
    for (const [path, bytes] of expected) if (await this.read(path) !== bytes) throw memoryConflict();
    await this.assertNoDesktopTransaction();
    const id = `txn_mobile_${sha256Hex(this.owner).slice(0, 12)}_${crypto.randomUUID().replaceAll("-", "")}`, directory = `${BASE}.runtime/mobile-transactions/${id}`;
    const entries: JournalEntry[] = [];
    await this.mkdir(`${directory}/backup`);
    try { for (const [path, content] of changes) {
      safe(path); const before = await this.read(path), wanted = expected.get(path);
      if (expected.has(path) && before !== wanted) throw memoryConflict(); expected.set(path, before);
      const backupFile = before === null ? undefined : `backup/${entries.length}.bak`;
      if (backupFile) await this.adapter.write(`${this.root}${directory}/${backupFile}`, before!);
      entries.push({ relativePath: path, existed: before !== null, ...(backupFile ? { backupFile } : {}), installedHash: content === null ? null : sha256Hex(content) });
    }
    const plan: Journal = { schemaVersion: 1, transactionId: id, owner: this.owner, operation, baseRevision, targetRevision, entries };
    await this.adapter.write(`${this.root}${directory}/plan.json`, json(plan)); await this.adapter.write(`${this.root}${directory}/state`, "applying\n");
    } catch (error) { try { await this.cleanup(directory); } catch { /* An owned preparation is safe to finish on reopening. */ } throw error; }
    try {
      for (const [path, content] of changes) { guard(); await this.replace(path, content, expected.get(path)!); guard(); if (await this.read(path) !== content) throw new MobileDataConflictError("记忆保存回读不一致，原稿已保留。"); }
      guard();
      await this.adapter.write(`${this.root}${directory}/state`, "committed\n");
    } catch (error) { try { await this.recover(); } catch (recovery) { throw new AggregateError([error, recovery], "记忆保存失败，原资料与恢复事务已保留。"); } throw error; }
    try { await this.cleanup(directory); } catch { /* A committed journal is safe to clean at next access. */ }
  }
  private parseManifest(raw: string): CanonicalMemoryManifest {
    let value: unknown; try { value = JSON.parse(raw); } catch { throw invalid(); }
    if (!object(value) || value.schemaVersion !== 1 || typeof value.vaultId !== "string" || !value.vaultId || !Number.isSafeInteger(value.revision) || Number(value.revision) < 0
      || !Array.isArray(value.records) || !Array.isArray(value.tombstones) || typeof value.updatedAt !== "number") throw invalid();
    const ids = new Set<string>();
    for (const row of value.records) if (!object(row) || typeof row.id !== "string" || ids.has(row.id) || typeof row.file !== "string"
      || !/^shared-user\/memory\/(facts|views|decisions|active|episodes)\/[a-zA-Z0-9_-]{3,96}\.md$/u.test(row.file)) throw invalid(); else ids.add(row.id);
    for (const row of value.tombstones) if (!object(row) || typeof row.recordId !== "string" || typeof row.backupFile !== "string" || !row.backupFile.startsWith(`${BASE}.runtime/backups/`)
      || typeof row.forgottenAt !== "number" || typeof row.reason !== "string" || typeof row.source !== "string") throw invalid();
    return value as unknown as CanonicalMemoryManifest;
  }
  private profileState(value: Record<string, unknown>): UserProfileState {
    if (value.schema === "echoink.user-profile.v2") {
      if (!Array.isArray(value.items) || !Array.isArray(value.processedSources)) throw invalid();
      for (const item of value.items as unknown[]) {
        if (!object(item) || typeof item.id !== "string" || !item.id || typeof item.profileKey !== "string" || profileSlotDefinition(item.profileKey)?.section !== item.section
          || !["explicit_memory", "observed_memory", "legacy_import"].includes(String(item.basis)) || !["current", "superseded"].includes(String(item.status))
          || !Array.isArray(item.sourceMemoryIds) || item.sourceMemoryIds.length > 3 || item.sourceMemoryIds.some(id => typeof id !== "string" || !id)
          || !Number.isSafeInteger(item.revision) || Number(item.revision) < 0) throw invalid();
      }
      for (const source of value.processedSources as unknown[]) if (!object(source) || typeof source.memoryId !== "string" || !source.memoryId || !Number.isSafeInteger(source.memoryRevision) || Number(source.memoryRevision) < 1
        || typeof source.processedAt !== "number" || !Number.isFinite(source.processedAt)) throw invalid();
    }
    const parsed = value.schema === "echoink.user-profile.v1" ? migrateLegacyUserProfileState(value).state : parseUserProfileState(value);
    if (!parsed || !Array.isArray(value.items) || parsed.items.length !== value.items.length) throw invalid();
    return { ...value, ...parsed, items: parsed.items.map(item => ({ ...(value.items as Record<string, unknown>[]).find(raw => raw.id === item.id), ...item })) };
  }
  private async fresh(): Promise<MobileCanonicalSnapshot> {
    const vaultId = await this.portableIdentity();
    await this.recover();
    let raw = await this.read(MANIFEST);
    if (raw === null) { await this.bootstrap(); raw = await this.read(MANIFEST); }
    const manifest = this.parseManifest(raw!);
    if (manifest.vaultId !== vaultId) throw invalid();
    const records: PersonalMemoryRecord[] = [], originals = new Map<string, string | null>([[MANIFEST, raw]]);
    for (const metadata of manifest.records) {
      const bytes = await this.read(metadata.file); if (bytes === null) throw invalid();
      const record = parseCanonicalMemoryRecord(bytes, metadata.file);
      if (record.id !== metadata.id || record.revision !== metadata.revision || metadata.contentHash && sha256Hex(record.content) !== metadata.contentHash) throw memoryConflict();
      for (const [key, value] of Object.entries(canonicalMemoryMetadata(record))) if (key !== "contentHash" && !(key === "recallWhen" && metadata.recallWhen === undefined && record.recallWhen === record.title)
        && JSON.stringify((metadata as unknown as Record<string, unknown>)[key]) !== JSON.stringify(value)) throw memoryConflict();
      records.push(record); originals.set(metadata.file, bytes);
    }
    const user = await this.read(`${BASE}USER.md`); if (user === null) throw invalid(); originals.set(`${BASE}USER.md`, user);
    const profileRaw = await this.read(PROFILE); originals.set(PROFILE, profileRaw);
    let profile: UserProfileState;
    if (profileRaw === null) profile = { ...emptyUserProfileState(this.now()), lastProjectedUserHash: sha256Hex(user), legacyUserMigration: "pending" };
    else {
      let value: unknown; try { value = JSON.parse(profileRaw); } catch { throw invalid(); }
      if (!object(value)) throw invalid();
      profile = this.profileState(value);
      if (profile.lastProjectedUserHash && profile.lastProjectedUserHash !== sha256Hex(user)) throw memoryConflict();
    }
    if (manifest.fixedFileHashes?.user && manifest.fixedFileHashes.user !== sha256Hex(user)) throw memoryConflict();
    originals.set(`${BASE}.runtime/search-index.json`, await this.read(`${BASE}.runtime/search-index.json`));
    originals.set(`${BASE}.runtime/mobile-memory-import-${this.owner}.json`, await this.read(`${BASE}.runtime/mobile-memory-import-${this.owner}.json`));
    const secondary = await this.loadSecondary();
    for (const record of secondary) originals.set(record.file, await this.read(record.file));
    return { manifest, records, secondary, profile, user, originals };
  }
  private async bootstrap(): Promise<void> {
    const records: PersonalMemoryRecord[] = [], originals = new Map<string, string | null>([[MANIFEST, null]]);
    for (const kind of ["facts", "views", "decisions", "active", "episodes"]) {
      const directory = `${BASE}memory/${kind}`;
      if (!await this.adapter.exists(`${this.root}${directory}`)) continue;
      for (const path of (await this.adapter.list(`${this.root}${directory}`)).files) {
        if (!path.endsWith(".md")) continue;
        const relative = path.slice(this.root.length), bytes = await this.read(relative); if (bytes === null) throw invalid();
        records.push(parseCanonicalMemoryRecord(bytes, relative)); originals.set(relative, bytes);
      }
    }
    const existingProfile = await this.read(PROFILE); if (existingProfile !== null) { let value: unknown; try { value = JSON.parse(existingProfile); } catch { throw invalid(); }
      if (!object(value)) throw invalid(); this.profileState(value); }
    const now = this.now(), previousUser = await this.read(`${BASE}USER.md`), profile = emptyUserProfileState(now), user = previousUser ?? renderUserMarkdown(profile);
    const agent = await this.adapter.exists(`${this.root}agents/echoink/AGENT.md`) ? await this.adapter.read(`${this.root}agents/echoink/AGENT.md`) : "";
    const revision = Math.max(0, ...records.map(record => record.revision));
    const manifest: CanonicalMemoryManifest = { schemaVersion: 1, vaultId: await this.portableIdentity(), revision, records: records.map(canonicalMemoryMetadata), tombstones: [], updatedAt: now,
      fixedFileHashes: { agent: sha256Hex(agent), user: sha256Hex(user) } };
    const changes = new Map<string, string | null>();
    changes.set(MANIFEST, json(manifest));
    if (previousUser === null) changes.set(`${BASE}USER.md`, user);
    if (existingProfile === null) changes.set(PROFILE, json({ ...profile, lastProjectedUserHash: sha256Hex(user), legacyUserMigration: previousUser ? "pending" : "done" }));
    const previousOverview = await this.read(`${BASE}MEMORY.md`); if (previousOverview === null) changes.set(`${BASE}MEMORY.md`, renderPersonalMemoryOverview(manifest, records));
    changes.set(`${BASE}.runtime/search-index.json`, json(this.index(manifest, records))); changes.set(`${BASE}.runtime/source-map.json`, json(canonicalSourceMap(manifest)));
    await this.transaction(0, revision, changes, originals, "mobile-memory-initialize");
  }
  private index(manifest: CanonicalMemoryManifest, records: readonly PersonalMemoryRecord[], secondary: readonly import('../harness/memory/personal-memory-contracts').SecondaryMemoryRecord[] = []) {
    return buildSearchIndexV3(manifest.revision, records.map(record => ({ ...record, sourceSummary: summarizeSource(record.source), summary: summarize(record.content) })), indexableSecondaryRecords(secondary));
  }
  snapshot(): Promise<MobileCanonicalSnapshot> { return this.enqueue(() => this.fresh()); }
  readAuxiliary(path: string): Promise<string | null> { return this.enqueue(async () => { await this.recover(); return this.read(path); }); }
  updateAuxiliary<T>(path: string, update: (before: string | null) => { content: string; value: T }): Promise<T> {
    const issue = this.issue(); if (issue) return Promise.reject(new MobileDataConflictError(issue));
    return this.enqueue(async () => { await this.recover(); const before = await this.read(path), next = update(before); await this.replace(path, next.content, before); return next.value; });
  }
  /** Mutation plans run synchronously against one revision and commit as one recoverable journal. */
  mutate(expectedRevision: number | undefined, operation: string, change: (draft: MobileCanonicalSnapshot, files: Map<string, string | null>) => void | false, guard: () => void = () => {}, extraExpected?: ReadonlyMap<string, string | null>): Promise<MobileCanonicalSnapshot> {
    return this.enqueue(async () => {
      const draft = await this.fresh(); if (expectedRevision !== undefined && draft.manifest.revision !== expectedRevision) throw memoryConflict();
      for (const [path, bytes] of extraExpected ?? []) draft.originals.set(safe(path), bytes);
      const beforeRevision = draft.manifest.revision, files = new Map<string, string | null>();
      const migrateLegacyUser = draft.profile.legacyUserMigration === "pending" && ["profile-save", "profile-delete", "dream"].includes(operation);
      const legacyUser = draft.user, legacyBackup = `${BASE}.runtime/backups/legacy-user-${sha256Hex(legacyUser)}.md`;
      if (migrateLegacyUser) {
        const existingBackup = await this.read(legacyBackup); if (existingBackup !== null && existingBackup !== legacyUser) throw memoryConflict();
        draft.originals.set(legacyBackup, existingBackup); if (existingBackup === null) files.set(legacyBackup, legacyUser);
        if (legacyUser.trim().length > 24_000) throw new Error("旧 USER.md 正文过长，原文件仍保留；请先整理原文件后再更新画像，未覆盖原文。");
      }
      if (change(draft, files) === false) return draft; draft.manifest.revision = beforeRevision + 1; draft.manifest.updatedAt = this.now();
      if (migrateLegacyUser) {
        const defaultUser = ["# USER", "", "这里保存用户明确确认的当前稳定画像与合作方式。", "", "- 尚无已确认内容。", ""].join("\n");
        if (legacyUser !== defaultUser && legacyUser !== renderUserMarkdown(emptyUserProfileState(this.now()))
          && !draft.records.some(record => record.status === "current" && record.kind === "fact" && record.basis === "explicit" && record.content === legacyUser.trim())) {
          const record = this.newRecord({ kind: "fact", title: "迁移自 USER.md 的用户画像", content: legacyUser, recallWhen: "需要核对旧用户画像时", basis: "explicit", contentOrigin: "user_edit", source: "user-edit://legacy-user-profile", revision: draft.manifest.revision });
          draft.records.push(record); files.set(record.file, serializeCanonicalMemoryRecord(record));
        }
        draft.profile = { ...draft.profile, legacyUserMigration: "done" };
      }
      assertMemoryPinLimit(draft.records);
      const currentParents = new Set(draft.records.filter(record => record.status === 'current').map(record => record.id));
      draft.secondary = draft.secondary.map(record => { if (record.status !== 'current' || currentParents.has(record.parentId)) return record;
        const next = { ...record, status: 'disabled' as const, disabledReason: 'parent_lifecycle' as const, revision: record.revision + 1, updatedAt: this.now() }; files.set(next.file, serializeSecondaryRecord(next)); return next; });
      const oldProfile = draft.profile;
      const validSources = new Set(draft.records.filter(record => record.status === "current").map(record => record.id)), invalidated = invalidatedMemoryProductRunIds(draft.records);
      for (const item of oldProfile.items) for (const source of item.sourceMemoryIds) { const run = productRunIdFromExperienceProfileSourceId(source); if (run && !invalidated.has(run)) validSources.add(source); }
      draft.profile = { ...oldProfile, ...reconcileProfileSources(oldProfile, validSources, this.now()) };
      const user = renderUserMarkdown(draft.profile); draft.profile = { ...draft.profile, lastProjectedUserHash: sha256Hex(user) };
      // Raw legacy USER is retained until a deliberate profile/Dream update; it is never silently replaced by an empty projection.
      const preserveLegacy = draft.profile.legacyUserMigration === "pending" && !["profile-save", "profile-delete", "dream"].includes(operation);
      if (!preserveLegacy) { files.set(`${BASE}USER.md`, user); files.set(PROFILE, json(draft.profile)); draft.manifest.fixedFileHashes = { agent: draft.manifest.fixedFileHashes?.agent ?? sha256Hex(""), user: sha256Hex(user) }; }
      const previousMetadata = new Map(draft.manifest.records.map(record => [record.id, record]));
      draft.manifest.records = draft.records.map(record => ({ ...previousMetadata.get(record.id), ...canonicalMemoryMetadata(record) })).sort((a, b) => a.id.localeCompare(b.id));
      const auditPath = `${BASE}.runtime/audit.jsonl`, audit = await this.read(auditPath); draft.originals.set(auditPath, audit);
      files.set(auditPath, `${audit ?? ""}${JSON.stringify({ type: "cognitive_update", revision: draft.manifest.revision, at: this.now(), detail: operation })}\n`);
      files.set(`${BASE}.runtime/search-index.json`, json(this.index(draft.manifest, draft.records, draft.secondary))); files.set(`${BASE}.runtime/source-map.json`, json(canonicalSourceMap(draft.manifest)));
      files.set(`${BASE}MEMORY.md`, renderPersonalMemoryOverview(draft.manifest, draft.records));
      // Manifest is installed last; a complete journal is the only publication boundary.
      files.set(MANIFEST, json(draft.manifest));
      await this.transaction(beforeRevision, draft.manifest.revision, files, draft.originals, operation, guard); return this.fresh();
    });
  }
  async loadSecondary(): Promise<import('../harness/memory/personal-memory-contracts').SecondaryMemoryRecord[]> {
    const directory = `${BASE}memory/secondary`, result: import('../harness/memory/personal-memory-contracts').SecondaryMemoryRecord[] = [];
    if (!await this.adapter.exists(`${this.root}${directory}`)) return result;
    for (const folder of (await this.adapter.list(`${this.root}${directory}`)).folders.sort()) {
      for (const file of (await this.adapter.list(folder)).files.sort()) {
        if (!file.endsWith('.md')) continue;
        const relative = file.slice(this.root.length), text = await this.read(relative);
        if (text === null) continue;
        try { const record = parseSecondaryRecord(text, relative); assertSecondaryPathIdentity(record, folder.split('/').at(-1)!, file.split('/').at(-1)!.slice(0, -3)); result.push(record); }
        catch (error) { if (error instanceof SecondaryIdentityError) throw error; }
      }
    }
    assertUniqueSecondaryIds(result); return result;
  }
  async readVaultId() { return (await this.snapshot()).manifest.vaultId; }
  async inspect() { const snapshot = await this.snapshot(); return { revision: snapshot.manifest.revision, records: snapshot.records, activity: await this.memoryActivity() }; }
  async readFixedFiles() { const { user } = await this.snapshot(); return { user, userHash: sha256Hex(user), userBytes: new TextEncoder().encode(user).length }; }
  async prepareTurnSnapshot(input: Parameters<import('../harness/memory/personal-memory-repository').PersonalMemoryRepository['prepareTurnSnapshot']>[0], runtime?: import('../harness/memory/personal-memory-repository').PersonalMemoryRecallRuntimeContext) {
    if (input.memoryMode === 'no_memory') return { revision: 0, agent: '', user: null, memory: null, injectionKeys: [], scanned: 0, search: null };
    const snapshot = await this.snapshot();
    if (!runtime || runtime.vaultId !== snapshot.manifest.vaultId || runtime.memoryMode !== 'normal') throw new Error('memory_runtime_identity_invalid');
    const index = buildSearchIndexV3(snapshot.manifest.revision, snapshot.records.map(record => ({ ...record, sourceSummary: summarizeSource(record.source), summary: summarize(record.content) })), indexableSecondaryRecords(snapshot.secondary));
    const search = await prepareMemoryTurnSearch({ now: this.now, records: snapshot.records, secondary: snapshot.secondary,
      activity: async (now, preview) => preview ? (await this.activity()).peek(now) : (await this.activity()).snapshot(now),
      readRecord: async metadata => { const record = snapshot.records.find(item => item.id === metadata.id); if (!record) throw memoryConflict(); return record; }
    }, { ...input, query: input.query ?? "" }, snapshot.manifest, index, input.selectCandidateIds);
    return { revision: snapshot.manifest.revision, agent: '', user: snapshot.user, memory: null, injectionKeys: ['echoink.user'], scanned: index.catalog.length, search,
      core: snapshot.records.filter(record => record.status === 'current' && record.pinned).map(record => ({ id: record.id, title: record.title, revision: record.revision, summary: Array.from(summarize(record.content)).slice(0, 80).join('') })) };
  }
  async recordSecondaryRecallHits(hits: readonly { secondaryId: string; parentId: string }[]) {
    if (!hits.length) return;
    await this.mutate(undefined, 'secondary-recall-hits', (draft, files) => {
      draft.secondary = draft.secondary.map(record => {
        if (!hits.some(hit => hit.secondaryId === record.id && hit.parentId === record.parentId) || record.status !== 'current') return record;
        const next = applySecondaryHit(record, this.now()); files.set(next.file, serializeSecondaryRecord(next)); return next;
      });
    });
  }
  async applyCognitiveUpdate(input: Parameters<import('../harness/memory/dream-engine').DreamRepositoryPort['applyCognitiveUpdate']>[0], guard: () => void = () => {}) {
    const before = await this.snapshot(), extra = input.extraChanges.map(change => ({ ...change })), records = [...before.records];
    if (before.manifest.revision !== input.expectedMemoryRevision || input.expectedUserProjectionHash !== undefined && sha256Hex(before.user) !== input.expectedUserProjectionHash) throw memoryConflict();
    await planMemoryAssociations(records, input.associationUpdates, before.manifest.revision + 1, extra, async file => before.originals.get(file) ?? '');
    const expected = new Map<string, string | null>();
    for (const change of extra) expected.set(change.relativePath, await this.readAuxiliary(change.relativePath));
    const after = await this.mutate(input.expectedMemoryRevision, 'dream', (draft, files) => {
      draft.records = records; draft.secondary = [...input.secondaryRecords];
      for (const change of extra) { files.set(change.relativePath, change.content ?? null); if (change.relativePath === PROFILE && change.content) draft.profile = parseUserProfileState(JSON.parse(change.content) as Record<string, unknown>)!; }
      if (input.userContent !== undefined) { draft.user = input.userContent; files.set(`${BASE}USER.md`, input.userContent); }
    }, guard, expected);
    return { revision: after.manifest.revision };
  }
  private mutationPort(snapshot: MobileCanonicalSnapshot) {
    return { records: snapshot.records, secondary: snapshot.secondary, profile: snapshot.profile, user: snapshot.user, revision: snapshot.manifest.revision, now: this.now(),
      readText: async (file: string) => { const text = snapshot.originals.get(file) ?? await this.readAuxiliary(file); if (text === null) throw new Error('memory_source_missing'); return text; },
      newRecord: (input: Parameters<import('../harness/memory/dream-mutation-plan').DreamMutationPlanPort['newRecord']>[0]) => { const { targetRevision, ...fields } = input; return this.newRecord({ ...fields, revision: targetRevision }); } };
  }
  private async publishDreamPlan(snapshot: MobileCanonicalSnapshot, raw: string | null, plan: Awaited<ReturnType<typeof planDreamCorrections>> | Awaited<ReturnType<typeof planUndoDreamCorrection>>, inboxChange?: { relativePath: string; content: string }, guard: () => void = () => {}) {
    const expected = new Map([[DREAM_STATE_RELATIVE_PATH, raw]]);
    if (inboxChange) expected.set(inboxChange.relativePath, await this.readAuxiliary(inboxChange.relativePath));
    return this.mutate(snapshot.manifest.revision, 'dream', (draft, files) => {
      draft.records = plan.records; draft.secondary = plan.secondary;
      for (const change of plan.files) { files.set(change.relativePath, change.content ?? null); if (change.relativePath === PROFILE && change.content) draft.profile = parseUserProfileState(JSON.parse(change.content) as Record<string, unknown>)!; }
      files.set(DREAM_STATE_RELATIVE_PATH, json(plan.state)); if (inboxChange) files.set(inboxChange.relativePath, inboxChange.content);
    }, guard, expected);
  }
  async applyDreamCorrections(input: import('../harness/memory/dream-correction-core').DreamCorrectionBatch, guard: () => void = () => {}) {
    const snapshot = await this.snapshot(), raw = await this.readAuxiliary(DREAM_STATE_RELATIVE_PATH);
    if (snapshot.manifest.revision !== input.expectedMemoryRevision) throw memoryConflict();
    const current = raw === null ? defaultDreamState() : parseDreamState(JSON.parse(raw) as Record<string, unknown>); if (!current) throw invalid();
    if (new Set(input.mutations.map(item => item.check.memoryId)).size !== input.mutations.length) throw invalid();
    const plan = await planDreamCorrections(this.mutationPort(snapshot), current, input);
    const after = await this.publishDreamPlan(snapshot, raw, plan, input.inboxChange, guard);
    return { revision: after.manifest.revision, replacementIds: plan.replacementIds };
  }
  async undoDreamCorrection(id: string) {
    const snapshot = await this.snapshot(), raw = await this.readAuxiliary(DREAM_STATE_RELATIVE_PATH);
    const current = raw === null ? defaultDreamState() : parseDreamState(JSON.parse(raw) as Record<string, unknown>); if (!current) throw invalid();
    const plan = await planUndoDreamCorrection(this.mutationPort(snapshot), current, id); await this.publishDreamPlan(snapshot, raw, plan);
    return { restoredId: plan.restoredId };
  }
  async writeSystemMemory(input: Parameters<import('../harness/memory/dream-engine').DreamRepositoryPort['writeSystemMemory']>[0]) {
    const snapshot = await this.snapshot(), record = this.newRecord({ ...input, source: 'dream://legacy-user-profile', contentOrigin: 'user_edit', revision: snapshot.manifest.revision + 1 });
    const after = await this.mutate(snapshot.manifest.revision, 'dream', (draft, files) => { draft.records.push(record); files.set(record.file, serializeCanonicalMemoryRecord(record)); });
    return { id: record.id, revision: after.manifest.revision };
  }
  async importLegacy(store: MobileStore): Promise<void> {
    if (store.unavailableReason || this.issue()) return;
    await store.flush(); const source = await this.adapter.read(store.statePath); let oldState: unknown; try { oldState = JSON.parse(source); } catch { throw invalid(); }
    if (!object(oldState) || oldState.version !== 2 || oldState.instanceId !== store.instanceId || !Array.isArray(oldState.memories)) throw invalid();
    const memories = oldState.memories as PersonalMemoryRecord[];
    if (!memories.length) { await this.snapshot(); return; }
    const marker = `${BASE}.runtime/mobile-memory-import-${store.instanceId}.json`;
    await this.enqueue(async () => { await this.fresh(); const backup = `${BASE}.runtime/backups/mobile-v2-${store.instanceId}.json`;
      if (await this.read(backup) === null) { await this.mkdir(`${BASE}.runtime/backups`); await this.adapter.write(`${this.root}${backup}`, source); if (await this.read(backup) !== source) throw new MobileDataConflictError("旧移动记忆备份回读失败，未导入。"); } });
    const existing = await this.read(marker);
    let mapping: Record<string, string> = {};
    if (existing !== null) { let parsed: unknown; try { parsed = JSON.parse(existing); } catch { throw invalid(); }
      if (!object(parsed) || parsed.schema !== "echoink.mobile-memory-import.v1" || !object(parsed.mapping)) throw invalid(); mapping = parsed.mapping as Record<string, string>; }
    const pending = memories.filter(record => !mapping[record.id]); if (!pending.length) return;
    await this.mutate(undefined, "mobile-memory-import", (draft, files) => {
      const latestMarker = draft.originals.get(marker); if (latestMarker) { let latest: unknown; try { latest = JSON.parse(latestMarker); } catch { throw invalid(); } if (!object(latest) || !object(latest.mapping)) throw invalid(); mapping = latest.mapping as Record<string, string>; }
      if (memories.every(record => !!mapping[record.id])) return false;
      for (const old of memories.filter(record => !mapping[record.id])) {
        const prior = draft.records.find(record => record.id === old.id && record.content === old.content && record.kind === old.kind && record.source === old.source);
        if (prior) { mapping[old.id] = prior.id; continue; }
        const id = /^[a-zA-Z0-9_-]{3,96}$/u.test(old.id) && !draft.records.some(record => record.id === old.id) ? old.id : `mem_${crypto.randomUUID().replaceAll("-", "")}`;
        const proposed: PersonalMemoryRecord = { ...old, id, date: old.date.slice(0, 10), revision: draft.manifest.revision + 1, file: canonicalMemoryPath(old.kind, id) };
        const record = { ...old, ...parseCanonicalMemoryRecord(serializeCanonicalMemoryRecord(proposed), proposed.file) };
        draft.records.push(record); files.set(record.file, serializeCanonicalMemoryRecord(record)); mapping[old.id] = id;
      }
      files.set(marker, json({ schema: "echoink.mobile-memory-import.v1", sourcePath: store.statePath, sourceHash: sha256Hex(source), mapping }));
    });
  }
  newRecord(input: { kind: PersonalMemoryKind; title: string; content: string; recallWhen: string; recallUnless?: string; basis: PersonalMemoryRecord["basis"]; source: string; revision: number; contentOrigin?: PersonalMemoryRecord["contentOrigin"]; pinned?: boolean; pinnedAt?: number }): PersonalMemoryRecord {
    const id = `mem_${crypto.randomUUID().replaceAll("-", "")}`;
    return parseCanonicalMemoryRecord(serializeCanonicalMemoryRecord({ schema: PERSONAL_MEMORY_SCHEMA, id, status: "current", date: new Date(this.now()).toISOString().slice(0, 10), file: canonicalMemoryPath(input.kind, id), ...input, ...(input.pinned ? { pinnedAt: input.pinnedAt ?? this.now() } : {}) }), canonicalMemoryPath(input.kind, id));
  }
}
