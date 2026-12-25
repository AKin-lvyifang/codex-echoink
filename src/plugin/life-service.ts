import { newsPageDeps } from "../news/sources";
import { saveLifeSettings } from "../home/life/save-settings";
import { recentTopic } from "../security/local-secrets";
import { apiProviderHasUsableCredential, getActiveApiProviderModel } from "../settings/settings";
import type CodexForObsidianPlugin from "../main";
import { isCompanyProgrammaticUserMessage } from "../company/report-presentation";
import { LifeService, type YieldLife } from "../home/life/service";
import { originalParent, usableId, type LifeHistory } from "../home/life/conversations";
import type { QueuedTurnItem } from "../ui/turn-queue";
import type { PiLocalDataService } from "./pi-local-data-service";
import { piEntryIdFromProjectedMessageId } from "../harness/pi-native/pi-chat-ui-projector";

export function recordDesktopTurn(plugin: CodexForObsidianPlugin, item: Readonly<QueuedTurnItem>) {
  if (!plugin.life || !item.piUserEntryId || item.composerTextSnapshot === undefined || item.turnOptions.companyProgrammatic ||
    item.turnOptions.companyApprovalKey || item.maintenanceScope?.mode === "batch" || item.generationRequest || item.englishDiarySourcePath) return;
  const session = plugin.settings.sessions.find(s => s.id === item.sessionId);
  plugin.life.accept({
    conversationId: item.sessionId, entryId: item.piUserEntryId, at: item.createdAt, text: item.text,
    forkOf: session?.syncForkOf, prefillSource: item.prefillSource,
    attachment: !!(item.attachments.length || item.noteMentions?.length || item.selectionAnnotations?.length || item.pdfTaskRequest)
  });
}

async function history(plugin: CodexForObsidianPlugin, local: PiLocalDataService, next: YieldLife): Promise<LifeHistory> {
  const result: LifeHistory = { turns: [], partial: false };
  const catalog = await local.listConversations(["active", "archived"]);
  const runs = new Map((await local.productRuns.listReadOnly()).map(run => [run.productRunId, run]));
  for (const task of catalog) {
    const id = task.conversationId;
    if (id.startsWith("knowledge-linking-") || task.companyRole === "worker") continue;
    if (!usableId(id) || task.businessKey || !task.taskStatus) { result.partial = true; continue; }
    // A copied prefix has no run owned by this local session. Only count a user
    // entry with all three matching identities. Legacy paste offsets are unknown.
    let hasTime = await next();
    try {
      const { messages } = await plugin.readPiConversationProjection(id);
      for (const message of messages) {
        if (!hasTime()) hasTime = await next();
        if (message.role !== "user" || isCompanyProgrammaticUserMessage(message, task.companyRole) || message.generationRequest) continue;
        const run = message.runId && runs.get(message.runId);
        if (!run || run.conversationId !== id || run.piSessionId !== task.piSessionId || run.userEntryId !== piEntryIdFromProjectedMessageId(message.id)
          || !Number.isSafeInteger(message.createdAt) || message.createdAt <= 0 || run.maintenance || run.maintenanceActivity) {
          result.partial = true; continue;
        }
        result.turns.push({ conversationId: id, entryId: run.userEntryId, at: message.createdAt, forkOf: originalParent(task.syncForkOf) });
      }
    } catch { result.partial = true; }
  }
  return result;
}

export function desktopLifeService(plugin: CodexForObsidianPlugin, deviceId: string, directory: string, local: () => Promise<PiLocalDataService>, now?: () => Date): LifeService {
  return new LifeService({
    app: plugin.app, deviceId, directory, now, sync: () => !!plugin.syncDeviceId && plugin.settings.syncMirrorEnabled !== false,
    settings: () => plugin.settings, account: () => plugin.accountService,
    setWatch: watchEnabled => saveLifeSettings(plugin, current => ({ ...current, watchEnabled })),
    todos: plugin.getTodoStore({ initialize: false }), activity: plugin.homeActivity!, lifestyle: plugin.lifestyle,
    model: {
      status: () => {
        const provider = getActiveApiProviderModel(plugin.settings)?.provider;
        return { available: !!provider && apiProviderHasUsableCredential(provider, plugin.settings.openAICodexCredential), xiaoecho: provider?.providerId === "xiaoecho" };
      },
      busy: () => plugin.diaryOrganizerBusy() || !!plugin.diaryOrganizer?.engine.running,
      generate: (system, prompt, signal) => plugin.generateDiaryOrganizerText(system, prompt, signal)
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
      profile: async () => plugin.settings.memory.useLongTermMemory ? (await plugin.readEchoInkUserProfile()).items.map(item => item.text) : [],
      topics: async () => (await (await local()).listConversations(["active"])).filter(task => task.companyRole !== "worker"
        && !task.businessKey && !plugin.life?.isConversationExcluded(task.conversationId) && task.updatedAt >= Date.now() - 7 * 86400000)
        .sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 30).map(t => recentTopic(t.title))
    },
    memory: {
      enabled: () => plugin.settings.memory.useLongTermMemory,
      save: async (id, text, explicit) => (await local()).personalMemory.saveLifePreference(id, text, explicit),
      undo: async receipt => (await local()).personalMemory.undoLifePreference(receipt)
    },
    openChat: id => plugin.openTaskDetail(id),
    history: async next => history(plugin, await local(), next),
    messages: async id => {
      const source = await plugin.readPiConversationCatalogEntry(id);
      const messages = new Map<string, string>();
      if (!source || source.status === "deleted") return messages;
      for (const message of (await plugin.readPiConversationProjection(id)).messages) {
        const ref = piEntryIdFromProjectedMessageId(message.id);
        if (ref && message.role === "user") messages.set(ref, message.text);
      }
      return messages;
    },
    diaryPersona: () => plugin.settings.diaryPersona,
    journals: () => plugin.settings.diaryOrganizerEnabled
      ? plugin.diaryOrganizer?.engine.getLifeEvidence("0000-01-01", "9999-12-31").filter(entry => !!plugin.app.vault.getFileByPath(entry.path)) ?? [] : []
  });
}
