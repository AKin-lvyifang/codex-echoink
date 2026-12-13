import { NEXT, errorText, failureText, rawErrorText, pickErrorCopy, type ErrorCopy } from "../core/error-copy";
import { isInboxSourcePending } from "../knowledge-base/maintenance-source-state";
import { latestMaintenanceSourceStates } from "../knowledge-base/maintenance-record";
import { isMaintenanceSourceCandidate, readRawDigestRegistry } from "../knowledge-base/raw-digest";
import { loadKnowledgeMapData } from "./knowledge-map/data";
import { getDesktopFsPromises } from "../platform/desktop-filesystem";
import { getDesktopPath } from "../platform/desktop-paths";

import { classifyKnowledgePath, emptyKnowledgeFolderBindings, normalizeKnowledgeDirectory, type KnowledgeFolderBindings } from "../knowledge-base/folder-bindings";
import { knowledgePagePathStat } from "../knowledge-base/source-health";
import { mergeKnowledgeMaintenanceHistory } from "../knowledge-base/maintenance-history-core";
import {
  aggregateKnowledgePageActivity,
  type KnowledgePageDirectory,
  type KnowledgePageDirectoryRole,
  type KnowledgePageDirectoryRoot,
  type PageFile,
  type KnowledgePageHost,
  type KnowledgePageSnapshot as SharedKnowledgePageSnapshot,
} from "./knowledge-page-core";

const fsp = getDesktopFsPromises();
const path = getDesktopPath();
export * from "./knowledge-page-core";
export type KnowledgePageSnapshot = Omit<SharedKnowledgePageSnapshot, "dashboard" | "links" | "sources"> & { inboxPendingCount: number | null };

interface DirectoryScan { directory: KnowledgePageDirectory; files: PageFile[]; }
const markdown = (file: string): boolean => /\.(?:md|markdown)$/iu.test(file);
const yieldFrame = (): Promise<void> => new Promise(resolve => window.setTimeout(resolve, 0));
const READ_FAILED: ErrorCopy = ["暂时无法读取。请稍后重试。", "Temporarily unavailable. Try again later."];
const HISTORY_READ_FAILED: ErrorCopy = ["暂时无法读取维护记录。", "Maintenance records are temporarily unavailable."];
const message = (error: unknown, language?: string): string => errorText(error, READ_FAILED, language);

export interface KnowledgeLifeWork {
  signal: AbortSignal;
  checkpoint(): Promise<void>;
  pendingCache: Map<string, { key: string; pending: boolean }>;
}

async function scanRole(vaultPath: string, bindings: KnowledgeFolderBindings, role: KnowledgePageDirectoryRole, work?: KnowledgeLifeWork): Promise<DirectoryScan> {
  const binding = bindings.roles[role];
  const unit = ({ raw: "份", wiki: "篇", projects: "个", inbox: "条" } as const)[role];
  const roots: KnowledgePageDirectoryRoot[] = [], files = new Map<string, PageFile>(), counted = new Set<string>();
  if (!binding.enabled || !binding.readPaths.length) return {
    directory: { role, unit, state: binding.enabled ? "unbound" : "disabled", count: null, latestMtime: 0, roots }, files: []
  };
  let batch = 0;
  for (const savedRoot of new Set(binding.readPaths)) {
    await work?.checkpoint();
    const root: KnowledgePageDirectoryRoot = { path: savedRoot, state: "ready", count: null, latestMtime: 0 };
    roots.push(root);
    let rootPath: string;
    try {
      rootPath = normalizeKnowledgeDirectory(savedRoot);
      if (!(await knowledgePagePathStat(vaultPath, rootPath)).isDirectory()) { root.state = "invalid"; root.error = "位置已失效"; continue; }
    } catch (error) {
      root.state = (error as NodeJS.ErrnoException).code === "ENOENT" || rawErrorText(error).includes("合法") ? "invalid" : "unavailable";
      root.error = root.state === "invalid" ? "位置已失效" : message(error); continue;
    }
    if (role !== "wiki" && role !== "inbox") continue;
    root.count = 0;
    const pending = [rootPath];
    while (pending.length) {
      await work?.checkpoint();
      const current = pending.pop()!;
      try {
        const entries = await fsp.readdir(path.join(vaultPath, current), { withFileTypes: true });
        for (const entry of entries) {
          if (entry.name.startsWith(".")) continue;
          const relative = `${current}/${entry.name}`;
          if (entry.isSymbolicLink()) { root.state = "partial"; root.error = "部分位置包含符号链接，尚未读取"; continue; }
          if (entry.isDirectory()) {
            pending.push(relative);
          } else if (entry.isFile() && classifyKnowledgePath(bindings, relative) === role && markdown(relative)) {
            try {
              const stat = await fsp.lstat(path.join(vaultPath, relative));
              if (stat.isSymbolicLink() || !stat.isFile()) throw new Error("文件位置已变化");
              root.latestMtime = Math.max(root.latestMtime, stat.mtimeMs);
              files.set(relative, { path: relative, mtime: stat.mtimeMs, birthtime: Number.isFinite(stat.birthtimeMs) && stat.birthtimeMs > 0 ? stat.birthtimeMs : null });
              root.count++; counted.add(relative);
            } catch (error) { root.state = "partial"; root.error = message(error); }
          }
          if (work) await work.checkpoint();
          else if (++batch % 100 === 0) await yieldFrame();
        }
      } catch (error) { work?.signal.throwIfAborted(); root.state = "partial"; root.error = message(error); }
    }
  }
  const readable = roots.some(root => root.count !== null), complete = roots.every(root => root.state === "ready");
  return { directory: { role, unit, roots, state: complete ? "ready" : readable ? "partial" : roots.some(root => root.state === "unavailable") ? "unavailable" : "invalid",
    count: readable ? counted.size : null, latestMtime: Math.max(0, ...roots.map(root => root.latestMtime)) }, files: [...files.values()] };
}

async function countPendingInbox(
  vaultPath: string, scan: DirectoryScan, bindings: KnowledgeFolderBindings,
  records: SharedKnowledgePageSnapshot["maintenanceRecords"], previous: KnowledgePageHost["settings"]["knowledgeBase"], work?: KnowledgeLifeWork
): Promise<number | null> {
  if (scan.directory.state !== "ready") return null;
  const candidates = scan.files.filter(file => isMaintenanceSourceCandidate(file.path, bindings.onboardingGuidePath));
  if (!candidates.length) { work?.pendingCache.clear(); return 0; }
  const registry = await readRawDigestRegistry(vaultPath, true);
  const evidence = { registry: registry.entries, maintenance: latestMaintenanceSourceStates(records), previous: previous?.processedSources };
  let count = 0;
  const seen = new Set<string>();
  for (const [index, file] of candidates.entries()) {
    await work?.checkpoint();
    const stat = await knowledgePagePathStat(vaultPath, file.path);
    if (!stat.isFile() || stat.nlink !== 1) throw new Error("文件位置已变化");
    const receipt = evidence.maintenance.get(file.path);
    const key = work ? JSON.stringify([stat.dev, stat.ino, stat.mtimeMs, stat.ctimeMs, stat.size,
      receipt?.status, receipt?.readOnly, receipt?.fingerprint, !!evidence.registry[file.path], evidence.previous?.[file.path]?.fingerprint]) : "";
    const cached = work?.pendingCache.get(file.path);
    seen.add(file.path);
    if (cached?.key === key) { if (cached.pending) count++; continue; }
    work?.signal.throwIfAborted();
    const handle = await fsp.open(path.join(vaultPath, file.path), "r");
    try {
      const opened = await handle.stat();
      if (opened.ino !== stat.ino || opened.dev !== stat.dev || opened.nlink !== 1) throw new Error("文件位置已变化");
      const markdown = await handle.readFile("utf8");
      await work?.checkpoint();
      const pending = isInboxSourcePending(file.path, markdown, evidence);
      if (pending) count++;
      work?.pendingCache.set(file.path, { key, pending });
    } finally { await handle.close(); }
    if (!work && (index + 1) % 32 === 0) await yieldFrame();
  }
  if (work) for (const file of work.pendingCache.keys()) if (!seen.has(file)) work.pendingCache.delete(file);
  return count;
}

/** Home summary reads only the two roles it displays, using the same inbox evidence as the module page. */
export async function loadKnowledgeLifeCounts(host: KnowledgePageHost, work?: KnowledgeLifeWork) {
  const bindings = structuredClone(host.settingsKnowledgeBindings?.() ?? host.settings.knowledgeBase?.folderBindings ?? emptyKnowledgeFolderBindings());
  const adapter = host.app.vault.adapter as typeof host.app.vault.adapter & { getBasePath?(): string };
  const vaultPath = adapter.getBasePath?.();
  if (!vaultPath) throw new Error("knowledge_vault_unavailable");
  const [wiki, inbox] = await Promise.all([scanRole(vaultPath, bindings, "wiki", work), scanRole(vaultPath, bindings, "inbox", work)]);
  const records = async () => {
    if (inbox.directory.state !== "ready") return null;
    const service = host.getKnowledgeSurfaceService();
    if (!service?.getMaintenanceRecords) throw new Error("knowledge_history_unavailable");
    return countPendingInbox(vaultPath, inbox, bindings, await service.getMaintenanceRecords(), host.settings.knowledgeBase, work);
  };
  const pending = await Promise.resolve().then(records).catch(() => null);
  work?.signal.throwIfAborted();
  const unconfigured = (scan: DirectoryScan) => scan.directory.state === "unbound" || scan.directory.state === "disabled";
  return { outputs: wiki.directory.state === "ready" ? wiki.directory.count : null, pending,
    unconfigured: unconfigured(wiki) && unconfigured(inbox), configurationMissing: unconfigured(wiki) || unconfigured(inbox),
    partial: wiki.directory.state === "partial" || inbox.directory.state === "partial" };
}

/** No model, write, timer subscription, index rebuild or synthetic fallback is involved. */
export async function loadKnowledgePageData(host: KnowledgePageHost, now = Date.now()): Promise<KnowledgePageSnapshot> {
  const bindings = structuredClone(host.settingsKnowledgeBindings?.() ?? host.settings.knowledgeBase?.folderBindings ?? emptyKnowledgeFolderBindings());
  const errors: KnowledgePageSnapshot["errors"] = {};
  const language = (host.settings as { settingsLanguage?: string }).settingsLanguage;
  let service: ReturnType<KnowledgePageHost["getKnowledgeSurfaceService"]> = null;
  try { service = host.getKnowledgeSurfaceService(); } catch (error) { errors.health = message(error, language); errors.history = message(error, language); errors.upgrade = message(error, language); }
  const [healthResult, recordsResult, upgradeResult, checkupResult] = await Promise.allSettled([
    Promise.resolve().then(() => { if (!service) throw new Error("暂时无法读取知识库状态。请稍后重试。"); return service.getHealthSnapshot(); }),
    Promise.resolve().then(() => { if (!service?.getMaintenanceRecords) throw new Error("暂时无法读取维护记录。请稍后重试。"); return service.getMaintenanceRecords(); }),
    Promise.resolve().then(() => service?.getUpgradeSnapshot?.() ?? null),
    Promise.resolve().then(async () => {
      if (!service?.checkup) return null;
      const [quick, deep] = await Promise.all([service.checkup.quick(), service.checkup.deep?.snapshot()]);
      return quick.issues.length + (deep?.findings.length ?? 0);
    })
  ]);
  const upgrade = upgradeResult.status === "fulfilled" ? upgradeResult.value : null;
  if (upgradeResult.status === "rejected") errors.upgrade = message(upgradeResult.reason, language);
  const health = healthResult.status === "fulfilled" ? healthResult.value : null;
  if (healthResult.status === "rejected") errors.health = message(healthResult.reason, language);
  const maintenanceRecords = recordsResult.status === "fulfilled" ? recordsResult.value : [];
  if (recordsResult.status === "rejected") errors.history = failureText(recordsResult.reason, HISTORY_READ_FAILED, NEXT.retryLater, language);
  const maintenanceHistory = mergeKnowledgeMaintenanceHistory(host.settings.knowledgeBase?.maintenanceHistory ?? [], maintenanceRecords);
  let vaultPath = "";
  try {
    const adapter = host.app.vault.adapter as typeof host.app.vault.adapter & { getBasePath?(): string };
    vaultPath = adapter.getBasePath?.() ?? "";
  } catch (error) { errors.directories = message(error, language); }
  const scans: DirectoryScan[] = [];
  for (const role of ["raw", "wiki", "projects", "inbox"] as const) {
    if (vaultPath) scans.push(await scanRole(vaultPath, bindings, role));
    else scans.push({ directory: { role, state: "unavailable", count: null, latestMtime: 0, roots: [], unit: ({ raw: "份", wiki: "篇", projects: "个", inbox: "条" } as const)[role] }, files: [] });
  }
  const wiki = scans.find(scan => scan.directory.role === "wiki")!;
  const activity = aggregateKnowledgePageActivity(wiki.files, maintenanceHistory, now);
  if (!["ready", "disabled", "unbound"].includes(wiki.directory.state)) {
    activity.weekly.added = null;
    errors.activity = pickErrorCopy(["知识成果统计尚未更新", "Knowledge statistics are not up to date"], language);
  }
  if (errors.history) {
    activity.weekly.organized = null;
    errors.activity = [errors.activity, pickErrorCopy(["维护活动记录尚未更新", "Maintenance activity is not up to date"], language)].filter(Boolean).join(language === "en" ? "; " : "；");
  }
  if (scans.some(scan => ["partial", "unavailable"].includes(scan.directory.state))) errors.directories ??= pickErrorCopy(["部分目录尚未读取完成。请重试。", "Some folders have not been read yet. Try again."], language);
  const inbox = scans.find(scan => scan.directory.role === "inbox")!;
  const inboxPendingCount = recordsResult.status === "fulfilled"
    ? await countPendingInbox(vaultPath, inbox, bindings, maintenanceRecords, host.settings.knowledgeBase).catch(() => {
        errors.directories ??= pickErrorCopy(["部分目录尚未读取完成。请重试。", "Some folders have not been read yet. Try again."], language);
        return null;
      })
    : null;
  const map = await loadKnowledgeMapData(host.app, bindings).catch((error: unknown) => {
    errors.system = message(error, language);
    return { domains: [], reminders: [] };
  });
  return {
    inboxPendingCount,
    mapDomains: map.domains,
    systemReminders: map.reminders,
    generatedAt: now,
    bindings,
    health,
    pendingCount: checkupResult.status === "fulfilled" ? checkupResult.value : null,
    ...activity,
    directories: scans.map(scan => scan.directory),
    maintenanceHistory,
    maintenanceRecords,
    upgrade,
    errors,
  };
}
