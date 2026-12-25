import { LIFE_PROFILE_KEYS, lifeDays, normalizeLifeSettings, type LifeSettings } from "../home/life/settings";
import { hasProPluginAccess } from "../membership/access";
import { mobileModuleEnabled } from "./module-settings";
import { newsPageDeps } from "../news/sources";
import { recentTopic } from "../security/local-secrets";
import { isMobileXiaoecho, selectedModel, validateMobileProvider } from "./settings";
import { LifeService, type YieldLife } from "../home/life/service";
import { originalParent, usableId, type LifeHistory } from "../home/life/conversations";
import { mobileMessageText } from "./memory-quotes";
import { sha256Hex } from "../utils/sha256";
import type { MobileSession, MobileTaskRun, MobileStore } from "./store";
import type EchoInkMobilePlugin from "./plugin";

function userMessage(task: Readonly<MobileSession>, run: MobileTaskRun) {
  const message = run.userMessageIndex === undefined ? undefined : task.messages[run.userMessageIndex];
  return message?.role === "user" && run.userMessageDigest && sha256Hex(JSON.stringify(message)) === run.userMessageDigest ? message : undefined;
}
async function history(store: MobileStore, next: YieldLife): Promise<LifeHistory> {
  const result: LifeHistory = { turns: [], partial: false };
  let hasTime = await next();
  for (const task of store.lifeSessions()) {
    if (!hasTime()) hasTime = await next();
    if (!usableId(task.id) || !task.runs?.length) { if (task.messages.length) result.partial = true; continue; }
    const matched = new Set<number>();
    for (const run of task.runs) {
      if (!hasTime()) hasTime = await next();
      if (run.userMessageIndex !== undefined) matched.add(run.userMessageIndex);
      if (run.companyProgrammatic || run.companyApproval) continue;
      if (!userMessage(task, run) || !Number.isSafeInteger(run.startedAt) || run.startedAt <= 0) { result.partial = true; continue; }
      result.turns.push({ conversationId: task.id, entryId: run.id, at: run.startedAt, forkOf: originalParent(task.syncForkOf) });
    }
    if (task.messages.some((message, index) => message.role === "user" && !matched.has(index))) result.partial = true;
  }
  return result;
}
const profileWrites = new WeakMap<EchoInkMobilePlugin, Promise<void>>();

/** Local edits and incoming device merges share the same save and rollback queue. */
export function saveMobileLifeProfile(plugin: EchoInkMobilePlugin, change: (current: LifeSettings) => LifeSettings, local = false) {
  const next = (profileWrites.get(plugin) ?? Promise.resolve()).then(async () => {
    const before = plugin.settings.workbenchLife, after = change(before);
    if (before === after) return;
    plugin.settings.workbenchLife = after;
    try { await plugin.saveSettings(); } catch (error) {
      if (plugin.settings.workbenchLife === after) plugin.settings.workbenchLife = before;
      throw error;
    }
    plugin.life?.invalidate();
    if (local) plugin.lifeProfile?.schedule();
  });
  profileWrites.set(plugin, next.catch(() => {}));
  return next;
}

function localProfile(current: LifeSettings, candidate: LifeSettings) {
  const now = Date.now();
  const updated = { ...current, profileUpdatedAt: { ...current.profileUpdatedAt } };
  for (const key of LIFE_PROFILE_KEYS) if (current[key] !== candidate[key]) {
    if (candidate.profileUpdatedAt[key] !== current.profileUpdatedAt[key]) throw new Error("人生设置已变化，请刷新后重试");
    Object.assign(updated, { [key]: candidate[key] });
    updated.profileUpdatedAt[key] = Math.max(now, current.profileUpdatedAt[key] + 1);
  }
  const days = new Map(current.days.map(day => [day.id, day]));
  const edits = lifeDays(candidate.days);
  if (edits.length !== candidate.days.length) throw new Error("重要日子无效");
  for (const day of edits) {
    const old = days.get(day.id);
    if (old && (day.updatedAt < old.updatedAt || ("deleted" in day && "deleted" in old)
      || (!("deleted" in day) && !("deleted" in old) && day.name === old.name && day.date === old.date && day.annually === old.annually))) continue;
    days.set(day.id, { ...day, updatedAt: Math.max(now, (old?.updatedAt ?? 0) + 1) });
  }
  updated.days = [...days.values()];
  const checked = normalizeLifeSettings(updated);
  if (LIFE_PROFILE_KEYS.some(key => checked[key] !== updated[key])) throw new Error("人生设置无效");
  return updated;
}

export function mobileLifeService(plugin: EchoInkMobilePlugin, now?: () => Date): LifeService {
  const { store, services } = plugin;
  return new LifeService({
    app: plugin.app, now, deviceId: store.instanceId, directory: services.directory, sync: () => plugin.settings.syncMirrorEnabled !== false && !store.unavailableReason,
    settings: () => plugin.settings, account: () => plugin.accountService,
    saveLifeSettings: settings => saveMobileLifeProfile(plugin, current => localProfile(current, settings), true),
    setWatch: watchEnabled => saveMobileLifeProfile(plugin, current => ({ ...current, watchEnabled })),
    slices: () => {
      const pro = !!plugin.accountService && hasProPluginAccess(plugin.accountService);
      const knowledge = mobileModuleEnabled(plugin.settings, "knowledge-base");
      const pending = knowledge ? plugin.workbench?.cachedPendingRawCount() : undefined;
      return {
        memory: { state: "empty" },
        "english-diary": { state: !pro ? "locked" : mobileModuleEnabled(plugin.settings, "english-diary") ? "empty" : "disabled" },
        "knowledge-base": pending === undefined ? { state: knowledge ? "empty" : "disabled" }
          : { state: "ready", data: { value: plugin.settings.settingsLanguage === "en" ? `${pending} sources to process` : `${pending} 篇资料待提炼` } }
      };
    },
    activity: services.homeActivity, todos: services.getTodoStore(), lifestyle: services.lifestyle,
    model: {
      status: () => {
        const provider = selectedModel(plugin.settings)?.provider;
        const xiaoecho = !!provider && isMobileXiaoecho(provider);
        if (!provider) return { available: false, xiaoecho };
        try { validateMobileProvider(provider); return { available: !xiaoecho || plugin.accountService.checkInSession() !== null, xiaoecho }; }
        catch { return { available: false, xiaoecho }; }
      },
      busy: () => plugin.runtime.lifeBusy || services.memory.dreamStatus().phase === "running",
      generate: (system, prompt, signal) => services.generateLifestyleText(system, prompt, 6000, signal)
    },
    watch: {
      owner: () => plugin.accountService?.noticeAccountId?.() ?? null,
      sources: () => newsPageDeps(plugin),
      subscriptions: () => plugin.settings.news.subscriptions,
      english: () => plugin.settings.settingsLanguage === "en",
      inbox: () => {
        const binding = plugin.settings.knowledgeBase.folderBindings?.roles.inbox;
        return !binding ? "inbox" : binding.enabled ? binding.writePath : null;
      },
      profile: async () => store.memoryEnabled ? (await services.memory.readProfile()).items.map(item => item.text) : [],
      topics: () => Promise.resolve([...store.lifeSessions()].filter(task => !task.archivedAt && task.companyRole !== "worker"
        && !task.businessKey && !plugin.life?.isConversationExcluded(task.id) && task.updatedAt >= Date.now() - 7 * 86400000)
        .sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 30).map(task => recentTopic(task.title)))
    },
    memory: {
      enabled: () => store.memoryEnabled,
      save: (id, text, explicit) => services.memory.saveLifePreference(id, text, explicit),
      undo: receipt => services.memory.undoLifePreference(receipt)
    },
    openChat: id => plugin.openExpertConversation("", id),
    history: next => history(store, next), journals: () => [],
    messages: id => {
      const task = store.getSession(id), messages = new Map<string, string>();
      if (task) for (const run of task.runs ?? []) {
        const message = userMessage(task, run);
        if (message) messages.set(run.id, mobileMessageText(message));
      }
      return Promise.resolve(messages);
    }
  });
}
