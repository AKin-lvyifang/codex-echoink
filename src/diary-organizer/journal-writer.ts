import { TFile, TFolder, type App } from "obsidian";
import { HomeWorkbenchDataService } from "../home/home-workbench-data";
import { assertJournalTargetAvailable, prepareNativeJournalTemplate, readNativeJournalContext } from "../home/native-journal";
import { journalFormatError, parseJournalDate } from "../home/journal-format";
import { validTodoDate } from "../home/todo-completions";
import { assertMobileNoteEditors } from "../mobile/note-editor-revision";
import type { KnowledgeFolderBindings } from "../knowledge-base/folder-bindings";
import { appendAuto, appendJot, parseJournal, rememberJournal, knownJournal } from "./journal-sections";
import { diaryFingerprint } from "./identity";

type Settings = { journalDirectory: string; knowledgeBase: { folderBindings?: KnowledgeFolderBindings | null } };
type Guard = () => void;
const installing = new WeakMap<App, Map<string, string>>();

export function pendingDiaryWrite(app: App, path: string) { return installing.get(app)?.has(path) ?? false; }

async function saveEditors(app: App, path: string) {
  const views = app.workspace.getLeavesOfType("markdown").map(leaf =>
    leaf.view as unknown as { file?: TFile; editor?: { getValue(): string }; save?(): Promise<void>; getMode?(): string })
    .filter(view => view.file?.path === path && view.editor && view.getMode?.() !== "preview");
  if (new Set(views.map(view => view.editor!.getValue())).size > 1) throw new Error("日记有未保存的编辑");
  const view = views[0];
  if (view && view.editor!.getValue() !== await app.vault.read(view.file!)) await view.save?.();
}
export interface JournalTarget { day: string; path: string; file: TFile | null; content: string; info: ReturnType<typeof parseJournal> }

/** A transform always runs on the latest bytes, under Vault.process or an exclusive create. */
export class JournalWriter {
  private readonly data: HomeWorkbenchDataService;
  private queue = Promise.resolve();
  constructor(private app: App, private settings: () => Settings) {
    this.data = new HomeWorkbenchDataService(app, () => settings().journalDirectory, undefined, undefined,
      () => settings().knowledgeBase.folderBindings);
  }
  private resolve(day: string) {
    const options = this.data.getJournalSettings();
    if (!validTodoDate(day) || !options.available || this.settings().knowledgeBase.folderBindings?.roles.journal.enabled === false
      || journalFormatError(options.format)) throw new Error("请检查日记位置和日期格式");
    const date = new Date(day + "T12:00:00");
    const file = this.data.existingJournalForDate(date);
    const path = file?.path ?? this.data.journalPathForDate(date);
    if (parseJournalDate(path, options.folder, options.format, options.formatHistory) !== day) throw new Error("日记日期不匹配");
    assertJournalTargetAvailable(this.app, path);
    return { path, file, date };
  }
  async inspect(day: string): Promise<JournalTarget> {
    const { path, file } = this.resolve(day);
    if (file) await saveEditors(this.app, path);
    const content = file ? await this.app.vault.read(file) : "";
    if (file) assertMobileNoteEditors(this.app, path, content);
    const info = parseJournal(content);
    if (info.invalid || info.unsafe) throw new Error("请检查日记段落标记");
    return { day, path, file, content, info };
  }
  private serialize<T>(work: () => Promise<T>): Promise<T> {
    const flight = this.queue.then(work);
    this.queue = flight.then(() => {}, () => {});
    return flight;
  }
  jot(day: string, time: string, text: string, guard: Guard) {
    return this.serialize(async () => this.install(await this.inspect(day), source => appendJot(source, time, text), guard));
  }
  summary(target: JournalTarget, text: string, guard: Guard) {
    return this.serialize(() => this.install(target, (source, created) => appendAuto(source, text, created), guard));
  }
  private async install(target: JournalTarget, transform: (text: string, created: boolean) => string, guard: Guard) {
    const { day, path } = target, { vault } = this.app;
    guard();
    const { file, date, path: current } = this.resolve(day);
    if (path !== current || target.file !== file) throw new Error("日记位置已变化");
    const active = installing.get(this.app) ?? new Map<string, string>();
    installing.set(this.app, active);
    let saved: TFile, result = "";
    const prepare = (content: string) => {
      guard();
      result = transform(content, !file);
      active.set(path, diaryFingerprint(result));
      return result;
    };
    try {
      if (file) {
        await saveEditors(this.app, path);
        await vault.process(file, latest => {
          if (file.path !== path || vault.getAbstractFileByPath(path) !== file || latest !== target.content) throw new Error("日记已变化");
          assertMobileNoteEditors(this.app, path, latest);
          return prepare(latest);
        });
        saved = file;
      } else {
        const { journalDirectory, knowledgeBase } = this.settings();
        const context = await readNativeJournalContext(this.app, { now: date, legacyDirectory: journalDirectory, bindings: knowledgeBase.folderBindings });
        if (context.targetPath !== path || context.exists) throw new Error("日记已变化");
        let folder = "";
        for (const part of path.split("/").slice(0, -1)) {
          guard();
          folder = folder ? folder + "/" + part : part;
          if (!vault.getAbstractFileByPath(folder)) await vault.createFolder(folder);
          if (!(vault.getAbstractFileByPath(folder) instanceof TFolder)) throw new Error("日记目录不可用");
        }
        if (this.resolve(day).path !== path) throw new Error("日记设置已改变");
        prepareNativeJournalTemplate(this.app, path, context.templateContent);
        saved = await vault.create(path, prepare(context.templateContent));
      }
      const info = rememberJournal(saved, result);
      return { path, day, fingerprint: info.fingerprint };
    } finally { active.delete(path); }
  }

  /** Called for changed journal files only. Ignore the exact generated revision, never a time window. */
  async recordChange(path: string, record: () => void) {
    const file = this.app.vault.getAbstractFileByPath(path);
    if (!(file instanceof TFile) || !this.data.journalDateForFile(file, this.data.getJournalSettings())) { record(); return; }
    const expected = installing.get(this.app)?.get(path);
    const prior = knownJournal(file, true);
    const content = await this.app.vault.read(file);
    if (file.path !== path || this.app.vault.getAbstractFileByPath(path) !== file) return;
    const info = parseJournal(content);
    rememberJournal(file, content);
    if (expected && expected === diaryFingerprint(content)) return;
    if (info.hasAuto && (info.pure || info.userKey === (prior?.userKey ?? info.base))) return;
    record();
  }
}
