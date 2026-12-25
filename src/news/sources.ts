import { normalizePath, requestUrl, type App } from "obsidian";
import { createNewsFetch, membershipApiUrl } from "../membership/transport";
import { NewsRssService, type NewsRssRequest } from "./rss";
import { NEWS_REFRESH_MS, NewsService, type NewsCacheStore } from "./service";

export interface NewsPageDeps { service: NewsService; rss: NewsRssService; request: NewsRssRequest; now: () => number }
interface NewsHost {
  app: App;
  manifest: { dir?: string; id: string };
  accountService?: { apiToken(): string | null } | null;
}
const services = new WeakMap<NewsHost, NewsPageDeps>();
/** Both panels use one ETag/cache and one RSS refresh per plugin instance. */
export function newsPageDeps(plugin: NewsHost): NewsPageDeps {
  let deps = services.get(plugin);
  if (!deps) {
    const path = normalizePath(`${plugin.manifest.dir ?? `${plugin.app.vault.configDir}/plugins/${plugin.manifest.id}`}/news-cache.json`), adapter = plugin.app.vault.adapter;
    const store: NewsCacheStore = {
      read: async () => await adapter.exists(path) ? await adapter.read(path) : null,
      write: text => adapter.write(path, text),
      remove: async () => { if (await adapter.exists(path)) await adapter.remove(path); }
    };
    const request: NewsRssRequest = async url => { const response = await requestUrl({ url, method: "GET", throw: false }); return { status: response.status, text: response.text }; };
    deps = { service: new NewsService({ fetch: createNewsFetch(membershipApiUrl), token: () => plugin.accountService?.apiToken() ?? null, store }),
      rss: new NewsRssService(request, NEWS_REFRESH_MS), request, now: Date.now };
    services.set(plugin, deps);
  }
  return deps;
}
