import { TFile, TFolder, type App } from "obsidian";
import { parseModelJson } from "../core/model-json";
import type { LifeModel } from "../diary-organizer/auto-diary";
import type { LifeWatchItem, ModuleResult } from "../home/life/contracts";
import { safeJournalPath } from "../home/journal-format";
import { redactEchoInkLocalSecretsV1 } from "../security/local-secrets";
import { listFolderNames, readJsonIfPresent, writeJsonVerified } from "../sync/fs";
import { deviceDir, isSyncDeviceId, SYNC_DEVICES_DIR } from "../sync/types";
import { sha256Hex } from "../utils/sha256";
import { newsNoteContent, newsNoteFileName, type NewsActionItem } from "./actions";
import { localizeNewsFeed, newsPlainText, safeNewsUrl } from "./feed";
import { localTodoDate } from "../home/todo-completions";
import { WATCH_PROMPT } from "../home/life/prompts";
import type { NewsPageDeps } from "./sources";
import type { NewsRssSubscription } from "./rss";

export interface WatchSource {
  owner(): string | null;
  sources(): NewsPageDeps;
  subscriptions(): readonly NewsRssSubscription[];
  english(): boolean;
  inbox(): string | null;
  topics(): Promise<string[]>;
  profile(): Promise<string[]>;
}
interface Host {
  app: App; directory: string; deviceId: string; sync(): boolean;
  source: WatchSource; model: LifeModel; notify(): void;
}
interface Cache { owner: string; date: string; items: LifeWatchItem[]; muted: string[]; updated: number }
type Result = ModuleResult<LifeWatchItem[]>;
type Row = NewsActionItem & { id: string };
const validItem = (item: LifeWatchItem) => !!item && typeof item.id === "string" && !!safeNewsUrl(item.url)
  && [item.title, item.summary, item.source, item.publishedAt, item.why].every(text => typeof text === "string" && text.length < 5000);
function parseCache(raw: unknown, owner: string) {
  const data = raw as Cache;
  return data?.owner === owner && Array.isArray(data.items) && data.items.length <= 3 && data.items.every(validItem)
    && typeof data.date === "string" && Number.isSafeInteger(data.updated) && Array.isArray(data.muted)
    && data.muted.every(value => typeof value === "string") ? data : null;
}

/** A watch result has its own account-bound file. A locked dashboard never opens it. */
export class LifeWatch {
  private cache?: Cache;
  private loading = false;
  private error = false;
  constructor(private host: Host) {}
  get busy() { return this.loading; }
  reset() { this.cache = undefined; this.loading = false; this.error = false; }
  private path(device: string) {
    return (this.host.sync() ? deviceDir(device) : `${this.host.directory}/devices/${device}`) + "/life-watch.json";
  }
  private owner() { const id = this.host.source.owner(); return id ? sha256Hex(id) : ""; }
  read(date: string): Result {
    if (this.loading) return { state: "loading" };
    if (this.error) return { state: "error", message: "今日关注暂时不可用" };
    if (this.cache?.date !== date || this.cache.owner !== this.owner() || !this.cache.items.length) return { state: "empty" };
    return { state: "ready", data: this.cache.items };
  }
  async refresh(now: Date, signal: AbortSignal, permitted: () => boolean) {
    if (!permitted() || this.loading) return;
    const owner = this.owner(), date = localTodoDate(now);
    if (!owner || this.cache?.date === date && this.cache.owner === owner) return;
    const valid = () => !signal.aborted && permitted() && owner === this.owner();
    this.loading = true; this.error = false; this.host.notify();
    try {
      const { app, source, model, deviceId } = this.host;
      const fs = app.vault.adapter;
      const devices = this.host.sync() ? [deviceId, ...(await listFolderNames(fs, SYNC_DEVICES_DIR)).filter(id => isSyncDeviceId(id) && id !== deviceId)] : [deviceId];
      let best: Cache | null = null;
      for (const id of devices) {
        if (!valid()) return;
        const result = parseCache(await readJsonIfPresent(fs, this.path(id)), owner);
        if (result && (!best || result.updated > best.updated)) best = result;
      }
      if (!valid()) return;
      if (best?.date === date) { this.cache = best; return; }
      if (!model.status().available) return;
      const deps = source.sources();
      const feed = await deps.service.load();
      if (!valid() || feed.kind !== "ready") return;
      const rss = await deps.rss.load(source.subscriptions());
      if (!valid()) return;
      const unique = new Map<string, Row>();
      for (const row of [...localizeNewsFeed(feed.feed, source.english()).items, ...rss]) {
        const url = safeNewsUrl(row.url);
        const age = now.getTime() - Date.parse(row.publishedAt);
        if (url && !unique.has(url) && age >= 0 && age <= 86_400_000) unique.set(url, row);
      }
      const pool = [...unique.values()], muted = best?.muted ?? [], items: LifeWatchItem[] = [];
      if (!pool.length) return;
      const [topics, profile] = await Promise.all([source.topics(), source.profile().catch(() => [])]);
      if (!valid()) return;
      const notes = app.vault.getMarkdownFiles().sort((a, b) => b.stat.mtime - a.stat.mtime).slice(0, 30).map(file => {
        const cache = app.metadataCache.getFileCache(file), tags: unknown = cache?.frontmatter?.tags;
        return { title: file.basename, tags: [...(cache?.tags ?? []).map(t => t.tag),
          ...(Array.isArray(tags) ? tags.filter((t): t is string => typeof t === "string") : typeof tags === "string" ? [tags] : [])] };
      });
      const candidates = pool.map(({ title, summary, source, publishedAt }, i) => ({ candidate: i + 1, title, summary, source, publishedAt }));
      const prompt = redactEchoInkLocalSecretsV1(JSON.stringify({ candidates, topics, notes, profile, lessLike: muted }));
      const answer = await model.generate(WATCH_PROMPT, prompt, signal);
      if (!valid()) return;
      const data = parseModelJson(answer) as { items?: { candidate: number; why: string }[] };
      if (!Array.isArray(data?.items)) throw new Error("watch_invalid");
      for (const pick of data.items) {
        if (!Number.isInteger(pick?.candidate)) continue;
        const item = pool[pick.candidate - 1], why = newsPlainText(pick.why, 220);
        if (!item || !why || items.some(row => row.id === item.id)) continue;
        const { id, source: publisher, url, title, summary, publishedAt } = item;
        items.push({ id, title, url, summary, source: publisher, publishedAt, why: redactEchoInkLocalSecretsV1(why) });
        if (items.length === 3) break;
      }
      if (!valid()) return;
      const next = { date, owner, items, muted, updated: Date.now() };
      await writeJsonVerified(fs, this.path(deviceId), next);
      if (valid()) this.cache = next;
    } catch { if (valid()) this.error = true; }
    finally { this.loading = false; this.host.notify(); }
  }
  async act(id: string, action: "save" | "dismiss", date: string, permitted: () => boolean) {
    const cache = this.cache;
    const guard = () => {
      if (!cache || !permitted() || cache.owner !== this.owner() || cache.date !== date || cache !== this.cache) throw new Error("请刷新今日关注");
    };
    guard();
    const item = cache?.items.find(i => i.id === id);
    if (!cache || !item) throw new Error("资讯已变化");
    if (action === "dismiss") {
      const next = { ...cache, items: cache.items.filter(i => i !== item),
        muted: [...new Set([...cache.muted, item.title])].slice(-50), updated: Math.max(cache.updated + 1, Date.now()) };
      await writeJsonVerified(this.host.app.vault.adapter, this.path(this.host.deviceId), next);
      guard(); this.cache = next; this.host.notify(); return;
    }
    const { source, app } = this.host, folder = source.inbox();
    if (!folder || !safeJournalPath(folder) || !(app.vault.getAbstractFileByPath(folder) instanceof TFolder)) throw new Error("请先选择收件箱");
    const dir = folder + (source.english() ? "/News" : "/资讯");
    if (!app.vault.getAbstractFileByPath(dir)) await app.vault.createFolder(dir);
    guard();
    const path = dir + "/" + newsNoteFileName(item.title) + ".md";
    if (!safeJournalPath(path)) throw new Error("标题无法用作文件名");
    if (app.vault.getAbstractFileByPath(path) instanceof TFile) return;
    await app.vault.create(path, newsNoteContent(item, source.english()));
  }
}
