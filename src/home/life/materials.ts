import { readSyncConversations, readSyncConversationMessages } from "../../sync/conversations";
import type { SyncFs } from "../../sync/fs";
import { diaryFingerprint } from "../../diary-organizer/identity";
import type { Material } from "../../diary-organizer/auto-diary";
import { lifeDay } from "./day";
import { analysisText, rootConversation, usableId } from "./conversations";

export function chatReference(device: string, id: string, entry: string) {
  return "chat-" + diaryFingerprint([device, id, entry].join("\n"));
}
export async function otherMaterials(fs: SyncFs, device: string, day: string, exclude: ReadonlySet<string>,
  parents: ReadonlyMap<string, string>): Promise<Material[]> {
  const sources: Material[] = [];
  const tasks = await readSyncConversations(fs, device, () => "");
  const roots = new Set([...exclude].map(id => rootConversation(id, parents)));
  for (const task of tasks) {
    if (!usableId(task.id) || task.updatedAt < new Date(day + "T00:00:00").getTime()
      || roots.has(rootConversation(task.forkOf?.conversationId ?? task.id, parents)) || exclude.has(task.id)) continue;
    const messages = await readSyncConversationMessages(fs, task.deviceId, task.id, task.messageCount);
    for (const message of messages) {
      if (message.role !== "user" || !message.lifeAt || lifeDay(message.lifeAt) !== day) continue;
      const text = analysisText(message.text);
      if (text) sources.push({ id: chatReference(task.deviceId, task.id, message.id), source: "chat", text });
    }
  }
  return sources;
}
