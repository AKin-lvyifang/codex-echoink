import { LifeWatch, type WatchSource } from "../../news/life-watch";
import { diaryFingerprint } from "../../diary-organizer/identity";
import { LifeCorrections, type LifeMemory } from "./corrections";
import { weekInput, writingTime } from "./conclusions";
import { WEEK_PROMPT } from "./prompts";
import { parseJournal } from "../../diary-organizer/journal-sections";
import { AutoDiary, type LifeModel, type Material } from "../../diary-organizer/auto-diary";
import { JournalWriter } from "../../diary-organizer/journal-writer";
import { chatReference, otherMaterials } from "./materials";
import type { App } from "obsidian";
import type { HomeActivityCore } from "../home-activity-core";
import { HomeWorkbenchDataService } from "../home-workbench-data";
import { journalStats } from "../journal-stats";
import type { EchoInkTodoStore } from "../todo-store";
import { localTodoDate, validTodoDate, type TodoCompletionHistory } from "../todo-completions";
import type { KnowledgeFolderBindings } from "../../knowledge-base/folder-bindings";
import { hasProPluginAccess } from "../../membership/access";
import type { AccountService } from "../../membership/account-service";
import type { LifestyleHost } from "../../lifestyle/host";
import type { Evidence, LifeFinanceSummary, LifePort, LifeSnapshot, LifeTodo, ModuleResult } from "./contracts";
import type { LifeSettings } from "./settings";
import { annualActivity, lifeTodos, type JournalActivity } from "./activity";
import { lifeIdleSlice } from "./idle";
import { lifeFinanceSummary } from "./finance";
import { acceptedTurn, analysisText, rootConversation, type ChatSource, type LifeHistory, type LifeTurn } from "./conversations";
import { lifeDay } from "./day";
import { journalBodyRecords, journalSignals, localInsights, mergeInsights, shareableInsights, writingDays, type JournalFacts } from "./insights";
import { LifeInsightsStore, type LocalIndex } from "./insights-store";

export type YieldLife = () => Promise<() => boolean>;
export interface LifeHost {
  app: App;
  directory: string;
  deviceId: string;
  sync(): boolean;
  settings(): { cloudSync?: { excludedFolders: readonly string[] }; workbenchLife: LifeSettings; diaryOrganizerEnabled?: boolean; todoCompletions: TodoCompletionHistory; journalDirectory: string;
    knowledgeBase: { folderBindings?: KnowledgeFolderBindings | null }; lifestyle: { finance: { enabled: boolean } } };
  account(): Pick<AccountService, "checkInSession" | "checkCapability" | "subscribe" | "requireCapability"> | null | undefined;
  todos: Pick<EchoInkTodoStore, "readOnlySnapshot" | "subscribe" | "toggleDone" | "updateTodo">;
  activity: Pick<HomeActivityCore, "snapshot" | "subscribe">;
  lifestyle: Pick<LifestyleHost, "finance" | "store">;
  history(next: YieldLife): Promise<LifeHistory>;
  messages(id: string): Promise<ReadonlyMap<string, string>>;
  journals(): readonly JournalFacts[];
  diaryPersona?(): LifeSnapshot["diaryPersona"];
  slices?(): LifeSnapshot["slices"];
  saveLifeSettings?: LifePort["saveLifeSettings"];
  model: LifeModel;
  memory?: LifeMemory;
  watch?: WatchSource;
  setWatch(on: boolean): Promise<void>;
  openChat?(id: string): Promise<void>;
  now?(): Date;
}

type LifeListener = (reason?: "ready" | "corrected") => void;
export class LifeService implements LifePort {
  private readonly listeners = new Set<LifeListener>();
  private readonly releases: (() => void)[] = [];
  private readonly controller = new AbortController();
  private readonly store: LifeInsightsStore;
  private readonly writer: JournalWriter;
  private readonly auto: AutoDiary;
  private readonly corrections: LifeCorrections;
  private readonly watch?: LifeWatch;
  private watchSession?: number | null;
  private savingWatch = false;
  private weekly: LifeSnapshot["conclusions"] = [];
  private days: LifeSnapshot["days"] = [];
  private insightFlight?: Promise<void>;
  private insightController?: AbortController;
  private foreground = true;
  private startup?: Promise<void>;
  private autoOnlyPaths: string[] = [];
  private jots = new Map<string, number>();
  private readonly journal: HomeWorkbenchDataService;
  private readonly index: LocalIndex = { version: 1, turns: [], migrated: false, partial: false };
  private initialized = false;
  private failed = false;
  private timer?: number;
  private pending?: Promise<void>;
  private dirty = false;
  private readonly ids = new Set<string>();
  private mirroredExclusions = "";
  private chatIndex?: ReturnType<typeof localInsights>;
  private indexRevision = 0;
  private savedRevision = 0;
  private merged = mergeInsights(localInsights([], true, [], []), []);
  private overview?: Pick<LifeSnapshot, "days" | "footprint" | "upcomingTodos" | "state">;
  private finance?: ModuleResult<LifeFinanceSummary>;
  private day = "";
  private scope = "";
  private generation = 0;
  private financeGeneration = 0;
  private readonly next: YieldLife = () => lifeIdleSlice(window, this.controller.signal);

  readonly saveLifeSettings?: LifePort["saveLifeSettings"];
  constructor(private readonly host: LifeHost) {
    this.saveLifeSettings = host.saveLifeSettings;
    this.store = new LifeInsightsStore(host.app.vault.adapter, host.directory, host.deviceId, () => !this.closed && host.sync());
    this.journal = new HomeWorkbenchDataService(host.app, () => host.settings().journalDirectory, undefined, undefined,
      () => host.settings().knowledgeBase.folderBindings);
    this.writer = new JournalWriter(host.app, () => host.settings());
    this.corrections = new LifeCorrections(host.memory, () => this.persist(), () => this.now().getTime());
    this.index.learning = this.corrections.state;
    if (host.watch) this.watch = new LifeWatch({ app: host.app, deviceId: host.deviceId, directory: host.directory,
      source: host.watch, model: host.model, sync: () => host.sync(), notify: () => this.notify() });
    this.auto = new AutoDiary({
      device: host.deviceId, writer: this.writer, model: host.model,
      now: () => this.now(), ready: () => this.ready(), change: () => this.persist(),
      notify: () => this.notify(), refresh: () => this.refreshShared(),
      materials: (day, exclude) => this.diaryMaterials(day, exclude),
      todos: async day => (await host.todos.readOnlySnapshot()).records.filter(row =>
        row.done && host.settings().todoCompletions[row.id] === day).map(row => row.title),
      examples: () => this.corrections.examples()
    });
    this.index.diary = this.auto.state;
    this.releases.push(host.activity.subscribe(() => this.schedule()), host.todos.subscribe(() => this.invalidate()));
    const account = host.account();
    if (account) this.releases.push(account.subscribe(() => {
      if (this.watchSession !== account.checkInSession() || !hasProPluginAccess(account)) {
        if (this.watchSession !== account.checkInSession() || this.watch?.busy) this.insightController?.abort();
        this.watch?.reset();
      }
      this.invalidateFinance();
    }));
    this.releases.push(host.lifestyle.finance.subscribeEntries(() => this.invalidateFinance()), host.lifestyle.store.subscribe(() => this.invalidateFinance()));
  }
  private get closed() { return this.controller.signal.aborted; }
  private now() { return this.host.now?.() ?? new Date(); }
  get counts() { return this.merged.counts; }
  subscribe(listener: LifeListener) { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; }
  private notify(reason?: "ready" | "corrected") {
    if (!this.closed) for (const listener of this.listeners) {
      try { listener(reason); } catch { console.warn("EchoInk Life subscriber unavailable"); }
    }
  }
  invalidate(reason?: "corrected") { this.overview = undefined; this.generation++; this.notify(reason); }
  private invalidateFinance() { this.finance = undefined; this.financeGeneration++; this.notify(); }
  private add(turn: LifeTurn) {
    const key = turn.conversationId + "\0" + turn.entryId;
    if (this.ids.has(key)) return;
    this.ids.add(key);
    this.index.turns.push(turn);
    this.indexRevision++;
    this.chatIndex = undefined;
  }
  accept(input: ChatSource) {
    if (this.closed) return;
    const turn = acceptedTurn(input);
    if (turn) { this.add(turn); this.schedule(); }
  }

  start() { return this.startup ??= this.initialize(); }
  private async ready() {
    if (!this.initialized) await this.start();
    if (this.closed || !this.initialized) throw new Error("Life 数据暂不可用");
  }
  private async initialize() {
    try {
      await this.next();
      const saved = await this.store.load();
      if (this.closed) return;
      let hasTime = await this.next();
      const before = this.indexRevision;
      for (const turn of saved.turns) {
        if (!hasTime()) hasTime = await this.next();
        this.add(turn);
      }
      if (!before && this.indexRevision === saved.turns.length) this.savedRevision = this.indexRevision;
      if (saved.learning) Object.assign(this.corrections.state, saved.learning);
      if (saved.diary) Object.assign(this.auto.state, saved.diary);
      this.index.migrated = saved.migrated;
      this.index.partial = saved.partial;
      this.initialized = true;
      this.auto.start();
      this.notify("ready");
      this.schedule();
      if (!saved.migrated) {
        await this.next();
        const history = await this.host.history(this.next);
        if (this.closed) return;
        for (const turn of history.turns) {
          if (!hasTime()) hasTime = await this.next();
          this.add(turn);
        }
        this.indexRevision++;
        this.chatIndex = undefined;
        this.index.partial = history.partial;
        this.index.migrated = true;
        this.schedule();
      }
    } catch {
      if (!this.closed) { this.failed = true; this.invalidate(); }
    }
  }
  private async persist() {
    const revision = ++this.indexRevision;
    this.schedule(); this.notify();
    await this.flush();
    if (this.savedRevision < revision) throw new Error("Life 数据未能保存");
  }
  private async refreshShared() {
    this.schedule(); await this.flush();
    if (this.failed) throw new Error("暂时无法核对其他设备");
  }
  private async diaryMaterials(day: string, excluded: ReadonlySet<string>) {
    const entries: Material[] = (await this.materials(day, excluded)).map(({ turn, text }) => ({
      id: chatReference(this.host.deviceId, turn.conversationId, turn.entryId), source: "chat", text
    }));
    if (this.host.sync()) entries.push(...await otherMaterials(this.host.app.vault.adapter, this.host.deviceId, day, excluded, this.merged.parents));
    return entries;
  }
  syncSource(id: string) {
    const sources = new Map<string, number>();
    for (const t of this.index.turns) if (t.conversationId === id && t.analyze) sources.set(t.entryId, t.at);
    return sources;
  }
  recordChange(path: string, record: () => void) {
    if (!path.endsWith(".md")) { record(); return; }
    void this.writer.recordChange(path, record).catch(() => record());
  }
  get diaryBusy() { return this.auto.busy; }
  visibility(visible: boolean) {
    this.foreground = visible;
    this.auto.visibility(visible);
  }
  async saveJot(text: string) {
    await this.ready();
    const now = this.now(), time = [now.getHours(), now.getMinutes()].map(value => String(value).padStart(2, "0")).join(":");
    try {
      const saved = await this.writer.jot(lifeDay(now), time, text, () => { if (this.closed) throw new Error("closed"); });
      this.invalidate();
      return { path: saved.path, day: saved.day };
    } catch { throw new Error("随记未保存，请检查日记设置和未保存的编辑后重试"); }
  }
  setAutoDiary(enabled: boolean) { return this.auto.enable(enabled); }
  useThisDeviceForAutoDiary() { return this.auto.enable(true); }
  retryAutoDiary(day: string) { return this.auto.run(day); }
  dismissAutoDiaryStatus() { return this.auto.dismiss(); }
  isConversationExcluded(id: string) {
    return this.auto.excluded.has(rootConversation(id, this.merged.parents));
  }
  setConversationExcluded(id: string, excluded: boolean) {
    return this.auto.exclude(rootConversation(id, this.merged.parents), excluded);
  }
  note(path: string) {
    if (this.store.watches(path)) this.schedule();
    if (path.endsWith("/life-watch.json") && !path.endsWith("/" + this.host.deviceId + "/life-watch.json") && this.watchAllowed()) {
      this.watch?.reset(); this.notify();
    }
  }
  schedule() {
    if (this.closed || !this.initialized) return;
    this.dirty = true;
    if (this.pending || this.timer !== undefined) return;
    this.timer = window.setTimeout(() => { this.timer = undefined; void this.flush(); }, 180);
  }
  async flush(): Promise<void> {
    if (this.pending) { await this.pending; if (this.dirty) await this.flush(); return; }
    if (!this.initialized || !this.dirty) return;
    if (this.timer !== undefined) { window.clearTimeout(this.timer); this.timer = undefined; }
    this.dirty = false;
    this.pending = this.exchange().catch(() => { this.failed = true; this.invalidate(); }).finally(() => {
      this.pending = undefined;
      if (this.dirty) this.schedule();
    });
    await this.pending;
  }
  /** Re-publish an existing mirror when the user changes cloud scope, even with Life closed. */
  async refreshCloudScope() {
    if (this.mirroredExclusions === (this.host.settings().cloudSync?.excludedFolders ?? []).join("\0")) return;
    this.schedule();
    await this.flush();
  }
  private async exchange() {
    const revision = this.indexRevision;
    let failed = false;
    if (revision !== this.savedRevision) {
      try { await this.store.save(this.index); this.savedRevision = revision; }
      catch { failed = true; }
    }
    if (this.closed) return;
    await this.next();
    const chats = this.chatIndex ??= localInsights(this.index.turns, this.index.partial || !this.index.migrated, [], []);
    await this.next();
    const snapshot = this.host.activity.snapshot(true, false);
    const journals = this.host.journals();
    const local = { ...chats, diaryPersona: this.host.diaryPersona?.(), week: this.corrections.state.week,
      bodyRecords: journalBodyRecords(journals), changes: this.corrections.state.changes, diary: this.auto.shared(), signals: [...journalSignals(journals), ...this.auto.state.signals],
      writing: writingDays(snapshot.touches ?? []) };
    const excluded = this.host.settings().cloudSync?.excludedFolders ?? [];
    const outgoing = shareableInsights(local, this.journal, journals, this.auto.state.signals, excluded);
    const remote = await this.store.exchange(outgoing).catch(() => { failed = true; return []; });
    if (!failed) this.mirroredExclusions = excluded.join("\0");
    if (this.closed) return;
    await this.next();
    const before = JSON.stringify(this.auto.shared());
    for (const source of remote) if (source.diary) this.auto.merge(source.diary);
    if (before !== JSON.stringify(this.auto.shared())) { this.indexRevision++; this.schedule(); }
    for (const source of remote) if (Array.isArray(source.changes) && this.corrections.merge(source.changes)) {
      await this.corrections.reconcile();
      this.indexRevision++; this.schedule();
    }
    const merged = mergeInsights(local, remote);
    this.addJots(merged.counts);
    if (JSON.stringify(merged.counts) === JSON.stringify(this.merged.counts)) merged.counts = this.merged.counts;
    this.merged = merged;
    this.recompute();
    this.failed = failed;
    this.invalidate();
  }
  private addJots(counts: typeof this.merged.counts) {
    const days = new Map(counts.map(item => [item.date, item]));
    for (const [date, jots] of this.jots) {
      const row = days.get(date);
      if (row) row.jots = jots;
      else counts.push({ date, jots, conversations: 0 });
    }
  }
  async dispose() {
    this.auto.dispose();
    this.insightController?.abort();
    this.controller.abort();
    for (const release of this.releases) release();
    this.listeners.clear();
    await this.flush();
  }

  /** Resolve text only on demand, from the original conversation. No analysis runs during read(). */
  async materials(day: string, excluded: ReadonlySet<string>) {
    const groups = new Map<string, LifeTurn[]>();
    const roots = new Set([...excluded].map(id => rootConversation(id, this.merged.parents)));
    for (const turn of this.index.turns) {
      if (!turn.analyze || lifeDay(turn.at) !== day || excluded.has(turn.conversationId)
        || roots.has(rootConversation(turn.forkOf ?? turn.conversationId, this.merged.parents))) continue;
      const group = groups.get(turn.conversationId) ?? [];
      group.push(turn); groups.set(turn.conversationId, group);
    }
    const sources: { turn: LifeTurn; text: string }[] = [];
    for (const [id, turns] of groups) {
      const messages = await this.host.messages(id);
      for (const turn of turns) {
        const text = analysisText(messages.get(turn.entryId) ?? "");
        if (text) sources.push({ turn, text });
      }
    }
    return sources.sort((a, b) => a.turn.at - b.turn.at);
  }
  private recompute() {
    const edits = diaryFingerprint(JSON.stringify(this.corrections.recent()));
    const today = lifeDay(this.now());
    const weeks = this.merged.weeks.filter(w => w.asOf <= today);
    // Keep the shared result editable even before this device's first background check.
    const result = this.corrections.apply(this.merged.days, weeks.find(w => w.edits === edits) ?? weeks[0]);
    this.weekly = result.conclusions; this.days = result.days;
  }
  correctionExamples() { return this.corrections.examples(); }
  async correctConclusion(input: Parameters<NonNullable<LifePort["correctConclusion"]>>[0]) {
    await this.ready();
    let saved = false;
    try { await this.corrections.correct(input, () => ({ conclusions: this.weekly, days: this.days })); saved = true; }
    catch { throw new Error("结论已变化或未能保存，请刷新后重试"); }
    finally { this.recompute(); this.invalidate(saved ? "corrected" : undefined); }
  }
  async undoCorrection(id: string) {
    await this.ready();
    try { await this.corrections.undo(id); }
    finally { this.recompute(); this.invalidate(); }
  }
  refreshInsights(): Promise<void> {
    if (this.insightFlight) return this.insightController?.signal.aborted
      ? this.insightFlight.then(() => this.refreshInsights()) : this.insightFlight;
    const account = this.host.account();
    if (!this.foreground || this.closed || !this.initialized
      || this.auto.busy || this.host.model.busy()) return Promise.resolve();
    const controller = this.insightController = new AbortController(), session = account?.checkInSession();
    this.watchSession = session;
    const valid = () => !this.closed && !controller.signal.aborted && !this.auto.busy && !this.host.model.busy()
      && session === this.host.account()?.checkInSession();
    this.insightFlight = this.generateInsights(controller.signal, valid).catch(() => {}).finally(() => {
      this.insightFlight = undefined; this.insightController = undefined;
    });
    return this.insightFlight;
  }
  private async generateInsights(signal: AbortSignal, valid: () => boolean) {
    await this.refreshShared();
    if (!valid()) return;
    const today = lifeDay(this.now()), examples = this.corrections.recent();
    const current = this.corrections.state.week;
    const weeklyEnabled = () => this.host.settings().diaryOrganizerEnabled === true || !!this.auto.owner;
    if (weeklyEnabled() && (current?.asOf !== today || current.edits !== diaryFingerprint(JSON.stringify(examples)))) {
      const { quotes, bodyRecords } = this.merged;
      const week = await weekInput(this.days, today, bodyRecords, examples, async ref => ref.source === "journal"
        ? quotes.get(ref.id) ?? null : (await this.resolveEvidence(ref, []))?.text ?? null);
      if (valid() && weeklyEnabled() && week.needed && week.key !== current?.key) {
        try {
          let cache = this.merged.weeks.find(w => w.key === week.key);
          if (!cache && this.host.model.status().available) {
            const response = await this.host.model.generate(WEEK_PROMPT, week.prompt, signal);
            if (!valid()) return;
            const result = week.results(response);
            await this.corrections.learn(result.preference);
            cache = result.cache;
          }
          if (cache) { this.corrections.state.week = cache; await this.persist(); }
        } catch { /* Keep the last successful week and retry on the next check. */ }
      }
    }
    if (valid() && this.watchAllowed()) await this.watch?.refresh(this.now(), signal, () => valid() && this.watchAllowed());
  }
  private watchVisible() {
    const account = this.host.account();
    return !this.closed && !!account && hasProPluginAccess(account) &&
      (this.host.settings().workbenchLife.sections as { watch?: boolean }).watch !== false;
  }
  private watchAllowed() {
    return !this.savingWatch && this.host.settings().workbenchLife.watchEnabled === true && this.watchVisible();
  }
  async setWatch(on: boolean) {
    if (this.savingWatch) return;
    if (on && (!this.watchVisible() || !this.host.model.status().available)) throw new Error("今日关注不可用");
    // Settings are visible in memory while the host is still saving them.
    this.savingWatch = true;
    if (!on && this.watch?.busy) this.insightController?.abort();
    try { await this.host.setWatch(on); }
    finally { this.savingWatch = false; this.notify(); }
    // A slow model must not prevent the user from turning picks off.
    if (on) void this.refreshInsights();
  }
  private async watchAction(id: string, action: "save" | "dismiss") {
    if (!this.watchAllowed() || !this.watch) throw new Error("今日关注不可用");
    try { await this.watch.act(id, action, localTodoDate(this.now()), () => this.watchAllowed()); }
    catch { throw new Error(action === "save" ? "未能保存，请检查收件箱设置" : "推荐偏好未能保存"); }
  }
  saveWatchItem(id: string) { return this.watchAction(id, "save"); }
  dismissWatchItem(id: string) { return this.watchAction(id, "dismiss"); }

  private async evidence(id: string) {
    const ref = this.days.flatMap(d => d.evidence).find(e => e.id === id) ?? this.weekly.flatMap(f => f.evidence).find(e => e.id === id);
    return ref ? this.resolveEvidence(ref) : null;
  }
  private async resolveEvidence(ref: Evidence, journals = this.host.journals()): Promise<{ text: string; path?: string; chat?: string; journalDay?: string } | null> {
    const key = ref.reference ?? ref.id;
    if (ref.source === "writing") {
      const last = this.host.activity.snapshot().touches?.filter(t => lifeDay(t.at) === ref.day).sort((a, b) => b.at - a.at)[0];
      const time = writingTime(this.days.find(day => day.day === ref.day)?.lastWritingMinute);
      return time ? { text: time, path: last?.path } : null;
    }
    if (ref.source === "chat") {
      const local = (await this.materials(ref.day, this.auto.excluded)).find(m =>
        chatReference(this.host.deviceId, m.turn.conversationId, m.turn.entryId) === key);
      if (local) return { text: local.text, chat: local.turn.conversationId };
      const remote = this.host.sync() ? (await otherMaterials(this.host.app.vault.adapter, this.host.deviceId, ref.day, this.auto.excluded, this.merged.parents))
        .find(item => item.id === key) : undefined;
      return remote ? { text: remote.text } : null;
    }
    const doc = ref.source === "journal" ? journals.find(item => item.id === key && item.date === ref.day) : undefined;
    if (ref.source === "journal" && !doc) {
      const text = this.merged.quotes.get(ref.id);
      return text ? { text, journalDay: ref.day } : null;
    }
    const file = doc?.path ? this.host.app.vault.getFileByPath(doc.path) : this.journal.existingJournalForDate(new Date(ref.day + "T12:00:00"));
    if (!file) return null;
    const info = parseJournal(await this.host.app.vault.cachedRead(file));
    const text = ref.source === "jot" ? info.jots.find(j => "jot-" + diaryFingerprint(j.time + j.text) === key)?.text
      : ref.topic === "mood" ? doc?.life.mood?.quote : doc?.life.body.find(item => item.kind === "sleep")?.quote;
    return text && (ref.source === "jot" || info.user.includes(text)) ? { text, path: file.path } : null;
  }
  async readEvidence(id: string) { return (await this.evidence(id).catch(() => null))?.text ?? null; }
  async openEvidence(id: string) {
    const value = await this.evidence(id).catch(() => null);
    if (value?.chat && this.host.openChat) return this.host.openChat(value.chat);
    const file = value?.journalDay ? this.journal.existingJournalForDate(new Date(value.journalDay + "T12:00:00"))
      : value?.path && this.host.app.vault.getFileByPath(value.path);
    if (!file) throw new Error("当前设备找不到原文");
    await this.host.app.workspace.getLeaf(false).openFile(file);
  }

  private financeScope(): string {
    const account = this.host.account();
    if (!account || !hasProPluginAccess(account)) return "locked";
    if (!this.host.settings().lifestyle.finance.enabled) return "disabled";
    return "account:" + String(account.checkInSession());
  }
  private async loadFinance(today: string, scope: string, generation: number) {
    const valid = () => !this.closed && generation === this.financeGeneration && this.financeScope() === scope;
    try {
      await this.next();
      if (!valid()) return;
      const { finance, store } = this.host.lifestyle;
      const [records, data] = await Promise.all([finance.ledger.readSnapshots({ notify: false }), store.readFresh()]);
      if (!valid()) return;
      if (finance.ledger.issues().length) throw new Error("finance_unavailable");
      const summary = lifeFinanceSummary(records.map(record => record.entry), data, today);
      this.finance = summary ? { state: "ready", data: summary } : { state: "empty" };
    } catch {
      if (!valid()) return;
      this.finance = { state: "error", message: "财务读取失败" };
    }
    this.notify();
  }
  private async loadOverview(now: Date, generation: number) {
    const valid = () => !this.closed && generation === this.generation;
    try {
      await this.next();
      if (!valid()) return;
      const { settings, records } = await this.journal.buildJournalRecords(this.next);
      if (!valid()) return;
      this.autoOnlyPaths = records.filter(record => record.autoOnly).map(record => record.path);
      this.jots.clear();
      for (const { journalDate, jotCount } of records) if (journalDate && jotCount) this.jots.set(journalDate, (this.jots.get(journalDate) ?? 0) + jotCount);
      const counts = this.merged.counts.filter(row => row.conversations).map(row => ({ ...row, jots: 0 }));
      this.addJots(counts);
      if (JSON.stringify(counts) !== JSON.stringify(this.counts)) this.merged.counts = counts;
      const journal: JournalActivity = { days: journalStats(records, settings.folder, settings.format, now).days,
        state: settings.available ? "ready" : "unconfigured" };
      const todos = await this.host.todos.readOnlySnapshot().catch(() => null);
      await this.next();
      if (!valid()) return;
      const annual = annualActivity(journal, this.host.settings().todoCompletions, this.host.activity.snapshot(false, false), now, this.counts);
      const { upcomingTodos, completionRate } = todos ? lifeTodos(todos, localTodoDate(now)) : { upcomingTodos: [], completionRate: null };
      this.overview = { state: "ready", days: this.days, upcomingTodos, footprint: {
        year: annual.year, days: annual.all, recordedDays: annual.recordedDays, activeDaysThisYear: annual.all.length,
        longestStreak: annual.longest, completedTodosThisYear: annual.completed, completionRate, partial: this.failed || this.merged.partial || annual.partial || !todos || !!todos.warnings.length } };
    } catch {
      if (!valid()) return;
      this.overview = { ...this.overview!, state: "error" };
    }
    this.notify();
  }
  read(): Promise<LifeSnapshot> {
    const now = this.now(), today = localTodoDate(now), scope = this.financeScope();
    if (today !== this.day || scope !== this.scope) {
      this.finance = undefined; this.financeGeneration++;
      if (today !== this.day) { this.overview = undefined; this.generation++; }
      this.day = today; this.scope = scope;
    }
    if (!this.overview) {
      this.overview = { state: "loading", days: this.days, upcomingTodos: [], footprint: { year: now.getFullYear(), days: [],
        recordedDays: 0, activeDaysThisYear: 0, longestStreak: 0, completedTodosThisYear: 0, completionRate: null, partial: true } };
      if (!this.closed) void this.loadOverview(now, this.generation);
    }
    if (!this.finance) {
      if (scope === "locked" || scope === "disabled") this.finance = { state: scope };
      else { this.finance = { state: "loading" }; if (!this.closed) void this.loadFinance(today, scope, this.financeGeneration); }
    }
    const model = this.host.model.status();
    if (scope === "locked" || this.watchSession !== this.host.account()?.checkInSession()) this.watch?.reset();
    return Promise.resolve({ ...this.overview, diaryPersona: this.merged.diaryPersona, slices: this.host.slices?.(),
      bodyRecords: this.merged.bodyRecords, settings: this.host.settings().workbenchLife, finance: this.finance,
      watch: scope === "locked" ? { state: "locked" } : !this.watchAllowed() ? { state: "disabled" } : this.watch?.read(today) ?? { state: "empty" }, conclusions: this.weekly, autoDiary: this.auto.status,
      autoDiaryEnabled: !!this.auto.owner, isAutoDiaryWriter: this.auto.local, autoDiaryWriterId: this.auto.owner ?? null,
      modelAvailable: model.available, isXiaoecho: model.xiaoecho, autoOnlyPaths: this.autoOnlyPaths });

  }
  async completeTodo(todo: LifeTodo) {
    await this.host.todos.toggleDone(todo, true, todo.version, todo.sourcePath);
    this.invalidate();
  }
  async rescheduleTodo(todo: LifeTodo, due: string) {
    if (!validTodoDate(due)) throw new Error("待办截止日期无效");
    await this.host.todos.updateTodo(todo, { dueDate: due }, todo.version, todo.sourcePath);
    this.invalidate();
  }
}
