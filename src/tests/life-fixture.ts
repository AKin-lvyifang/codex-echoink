import { TFile, TFolder } from "obsidian";
import { LifeService, type LifeHost } from "../home/life/service";
import { normalizeLifeSettings } from "../home/life/settings";
import { FakeSyncVault } from "./sync-fake-vault";

export class LifeVault extends FakeSyncVault {
  readonly filesByPath = new Map<string, TFile | TFolder>();
  event?: (path: string) => void;
  async rename(from: string, to: string) { await this.write(to, await this.read(from)); this.files.delete(from); }
  async createFolder(path: string) { this.filesByPath.set(path, Object.assign(new TFolder(), { path })); }
  async create(path: string, data: string) {
    if (this.filesByPath.has(path)) throw new Error("exists");
    const file = Object.assign(new TFile(path), { path, basename: path.split("/").at(-1)!.slice(0, -3), stat: { mtime: 1, ctime: 1 } });
    this.filesByPath.set(path, file); await this.write(path, data); this.event?.(path); return file;
  }
  async process(file: TFile, fn: (value: string) => string) {
    const result = fn(await this.read(file.path));
    await this.write(file.path, result); file.stat.mtime++; this.event?.(file.path); return result;
  }
  removeNote(path: string) { this.files.delete(path); this.filesByPath.delete(path); }
}
export const day = "2026-06-14";
export function lifeFixture(fs = new LifeVault(), device = "pc") {
  const settings = { workbenchLife: normalizeLifeSettings(), diaryOrganizerEnabled: false, journalDirectory: "journal", knowledgeBase: {},
    todoCompletions: {}, lifestyle: { finance: { enabled: false } } };
  const options = { folder: "journal", format: "YYYY-MM/YYYY-MM-DD", template: "" };
  const editors: unknown[] = [];
  const vault = { adapter: fs, getRoot: () => ({ children: [...fs.filesByPath.values()] }),
    getMarkdownFiles: () => [...fs.filesByPath.values()].filter(f => f instanceof TFile),
    read: (f: TFile) => fs.read(f.path), cachedRead: (f: TFile) => fs.read(f.path),
    getFileByPath: (path: string) => fs.filesByPath.get(path), getAbstractFileByPath: (path: string) => fs.filesByPath.get(path),
    createFolder: fs.createFolder.bind(fs), create: fs.create.bind(fs), process: fs.process.bind(fs) };
  const app = { vault, workspace: { getLeavesOfType: () => editors },
    internalPlugins: { plugins: { "daily-notes": { enabled: true, instance: { options } } } },
    metadataCache: { getFileCache: (f: TFile) => ({ headings: [...(fs.files.get(f.path) ?? "").matchAll(/^## (.+)$/gmu)].map(m => ({ heading: m[1] })) }) } };
  const events: string[] = [], messages = new Map<string, string>(), prompts: string[] = [];
  const flags = { busy: false, available: true, xiaoecho: false, pro: false, account: 1, now: new Date(2026, 5, 15, 12) };
  const off = () => () => {};
  const listeners = new Set<() => void>();
  const host: LifeHost = {
    settings: () => settings, now: () => flags.now, app, directory: "plugin", deviceId: device, sync: () => true,
    activity: { subscribe: off, snapshot: () => ({ startedAt: 1, events: [], error: "" }) },
    lifestyle: { store: { subscribe: off }, finance: { subscribeEntries: off } },
    todos: { subscribe: off, readOnlySnapshot: async () => ({ records: [], warnings: [] }) },
    history: async () => ({ turns: [], partial: false }), messages: async () => messages, journals: () => [],
    account: () => ({ checkInSession: () => flags.account, checkCapability: () => flags.pro,
      subscribe: fn => { listeners.add(fn); return () => listeners.delete(fn); } }),
    model: { status: () => flags, busy: () => flags.busy, generate: async (_system, prompt) => {
      prompts.push(prompt); return JSON.stringify({ summary: "记得交房租，花了 30 元。", mood: { kind: "anxious", quote: "我很焦虑" },
        body: [{ kind: "sleep", quote: "昨晚没睡好", quality: "poor" }] });
    } }
  } as unknown as LifeHost;
  const start = async () => {
    const service = new LifeService(host);
    fs.event = path => service.recordChange(path, () => events.push(path));
    await service.start(); await service.flush(); return service;
  };
  const add = (service: LifeService, when = day, id = "chat", text = "我很焦虑，昨晚没睡好") => {
    messages.set(when, text);
    service.accept({ conversationId: id, entryId: when, text, at: new Date(when + "T12:00:00").getTime() });
  };
  return { fs, flags, settings, options, app, editors, events, prompts, host, messages, start, add,
    accountChanged: () => listeners.forEach(fn => fn()) };
}
export async function snapshot(service: LifeService) {
  for (let n = 0; n < 100; n++) {
    const data = await service.read();
    if (data.state === "ready" && data.finance.state !== "loading") return data;
    await new Promise(resolve => setTimeout(resolve, 3));
  }
  throw new Error("snapshot timeout");
}
