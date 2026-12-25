import { validCorrection, type LearningState } from "./corrections";
import { validDiaryShared, type DiaryLocal } from "../../diary-organizer/auto-diary";
import type { DataAdapter } from "obsidian";
import { readMobileFile, replaceMobileFile } from "../../mobile/replace-file";
import { ensureFolder, listFolderNames, readJsonIfPresent, writeJsonVerified } from "../../sync/fs";
import { deviceDir, isSyncDeviceId, SYNC_DEVICES_DIR, SYNC_ROOT } from "../../sync/types";
import { rootConversation, usableId, type LifeTurn } from "./conversations";
import { validInsights, type Insights } from "./insights";

const file = "life-insights.json";
const schema = "echoink-life-insights-v1";
export interface LocalIndex { version: 1; diary?: DiaryLocal; learning?: LearningState; turns: LifeTurn[]; migrated: boolean; partial: boolean }

function parseIndex(bytes: string): LocalIndex {
  const data = JSON.parse(bytes) as LocalIndex;
  if (data?.version !== 1 || typeof data.migrated !== "boolean" || typeof data.partial !== "boolean" || !Array.isArray(data.turns)
    || !data.turns.every(t => usableId(t?.conversationId) && typeof t.entryId === "string" && t.entryId.length > 0
      && Number.isSafeInteger(t.at) && t.at > 0 && t.at <= 8.64e15 && (!t.forkOf || usableId(t.forkOf))
      && (t.analyze === undefined || typeof t.analyze === "boolean"))) throw new Error("Life history index unavailable");
  if (data.diary && (!validDiaryShared(data.diary) || !data.diary.attempts || !Array.isArray(data.diary.signals))) throw new Error("Life diary index unavailable");
  if (data.learning && (!Array.isArray(data.learning.changes) || !data.learning.changes.every(validCorrection)
    || !data.learning.receipts)) throw new Error("Life learning index unavailable");
  return data;
}

/** One writer per device. The local index is private even when the aggregate mirror is enabled. */
export class LifeInsightsStore {
  private bytes: string | null = null;
  private readonly path: string;
  constructor(private fs: DataAdapter, directory: string, readonly deviceId: string, private enabled: () => boolean) {
    if (!isSyncDeviceId(deviceId)) throw new Error("Invalid Life device");
    this.path = `${directory}/devices/${deviceId}/life-insights.v1.json`;
  }
  async load(): Promise<LocalIndex> {
    const backup = this.path + ".bak";
    if (await this.fs.exists(backup)) {
      parseIndex(await this.fs.read(backup));
      if (!await this.fs.exists(this.path)) await this.fs.rename(backup, this.path);
      else { parseIndex(await this.fs.read(this.path)); await this.fs.remove(backup); }
    }
    this.bytes = await readMobileFile(this.fs, this.path);
    return this.bytes === null ? { version: 1, migrated: false, partial: false, turns: [] } : parseIndex(this.bytes);
  }
  async save(index: LocalIndex): Promise<void> {
    const text = JSON.stringify(index);
    if (text === this.bytes) return;
    const backup = this.path + ".bak";
    await ensureFolder(this.fs, this.path.slice(0, this.path.lastIndexOf("/")));
    await replaceMobileFile(this.fs, this.path, text, this.bytes, backup, () => new Error("Life index changed"));
    this.bytes = text;
    if (await this.fs.exists(backup)) await this.fs.remove(backup);
  }
  watches(path: string) {
    return path === SYNC_ROOT || path === SYNC_DEVICES_DIR || (path.startsWith(SYNC_DEVICES_DIR + "/")
      && !path.startsWith(deviceDir(this.deviceId) + "/") && (path.endsWith("/" + file) || !path.slice(SYNC_DEVICES_DIR.length + 1).includes("/")));
  }
  async exchange(state: Insights): Promise<Insights[]> {
    if (!this.enabled()) return [];
    const remote: Insights[] = [];
    for (const device of await listFolderNames(this.fs, SYNC_DEVICES_DIR)) {
      if (!isSyncDeviceId(device) || device === this.deviceId) continue;
      const value = await readJsonIfPresent(this.fs, `${deviceDir(device)}/${file}`) as { schema?: string; deviceId?: string; state?: unknown } | undefined;
      if (value?.schema === schema && value.deviceId === device && validInsights(value.state)) remote.push(value.state);
    }
    const parents = new Map([...remote.flatMap(data => data.forks), ...state.forks]);
    const canonical = { ...state,
      forks: state.forks.map(([id, parent]) => [id, rootConversation(parent, parents)]),
      conversations: state.conversations.map(({ date, ids }) => ({ date, ids: [...new Set(ids.map(id => rootConversation(id, parents)))].sort() })) };
    const path = `${deviceDir(this.deviceId)}/${file}`, value = { schema, deviceId: this.deviceId, state: canonical };
    const previous = await readJsonIfPresent(this.fs, path);
    if (this.enabled() && JSON.stringify(previous) !== JSON.stringify(value)) await writeJsonVerified(this.fs, path, value);
    return remote;
  }
}
