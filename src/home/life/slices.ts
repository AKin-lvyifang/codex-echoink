import { setIcon, type EventRef } from "obsidian";
import type CodexForObsidianPlugin from "../../main";
import { createPluginEditionBadge } from "../../settings/plugin-edition-badge";
import { createOriginButton } from "../../settings/origin-controls";
import { lifeIdleSlice } from "./idle";
import type { KnowledgeLifeWork } from "../knowledge-page-data";
import { localTodoDate } from "../todo-completions";
import { lifeCopy, lifeHeading, type LifeCopy } from "./controls";
import { LIFE_SLICES, lifeSliceGate, readLifeSlice, type LifeSliceId, type SliceGate, type SliceSummary } from "./slice-data";

const LABELS: Record<LifeSliceId, readonly [string, string, string]> = {
  finance: ["本月支出", "Monthly spending", "wallet"],
  memory: ["长期记忆", "Long-term memory", "brain"],
  "english-diary": ["英文日记", "English diary", "languages"],
  "knowledge-base": ["知识库", "Knowledge", "library"]
};
type SliceState = "waiting" | "reading" | "ready" | "unavailable" | SliceGate;
interface SliceRow {
  button: HTMLButtonElement;
  body: HTMLElement;
  badge: HTMLElement;
  value: HTMLElement;
  id: LifeSliceId;
  arrow: HTMLElement;
  gate: SliceGate;
  state: SliceState;
  data?: SliceSummary;
  revision: number;
  reading: boolean;
  signature: string;
}

export class LifeSlices {
  private readonly t: LifeCopy;
  private readonly rows = new Map<LifeSliceId, SliceRow>();
  private readonly releases: (() => void)[] = [];
  private readonly events: EventRef[] = [];
  private active = false;
  private configKey = "";
  private clock = "";
  private timer?: number;
  private observer?: IntersectionObserver;
  private inView = false;
  private knowledgeWork?: AbortController;
  private readonly pendingCache: KnowledgeLifeWork["pendingCache"] = new Map();

  constructor(private readonly parent: HTMLElement, private readonly plugin: CodexForObsidianPlugin, open: (id: LifeSliceId) => void) {
    this.t = lifeCopy(plugin.settings.settingsLanguage);
    lifeHeading(parent, this.t("生活切面", "Life at a glance"), "sparkles");
    const list = parent.createDiv({ cls: "echoink-life-slices-list" });
    for (const id of LIFE_SLICES) {
      const [zh, en, icon] = LABELS[id];
      const button = createOriginButton(list, { cls: "echoink-life-slice-row", attr: { type: "button", "data-life-slice": id } });
      button.onclick = () => open(id);
      setIcon(button.createSpan({ cls: "echoink-life-slice-icon", attr: { "aria-hidden": "true" } }), icon);
      const copy = button.createSpan({ cls: "echoink-life-slice-copy" });
      const top = copy.createSpan({ cls: "echoink-life-slice-top" });
      const title = top.createSpan({ cls: "echoink-life-slice-title" });
      title.createSpan({ text: this.t(zh, en), attr: { "data-life-slice-label": "" } });
      const badge = title.createSpan();
      const value = top.createSpan({ cls: "echoink-life-slice-value" });
      const body = copy.createSpan({ cls: "echoink-life-slice-body" });
      const arrow = button.createSpan({ cls: "echoink-life-slice-icon", attr: { "aria-hidden": "true" } });
      this.rows.set(id, { id, button, badge, body, arrow, value, gate: "ready", state: "waiting", revision: 0, reading: false, signature: "" });
    }
    const Observer = parent.ownerDocument.defaultView?.IntersectionObserver;
    if (Observer) {
      this.observer = new Observer(([entry]) => {
        this.inView = entry.isIntersecting;
        if (!this.inView) this.knowledgeWork?.abort();
        else this.refresh();
      });
      this.observer.observe(parent);
    } else this.inView = true;
    const knowledge = plugin.getKnowledgeActivitySource?.()?.subscribe(() => this.invalidate(["knowledge-base"]));
    if (knowledge) this.releases.push(knowledge);
    const account = plugin.accountService?.subscribe(() => this.refresh());
    if (account) this.releases.push(account);
    const finance = plugin.lifestyle?.store?.subscribe?.(() => this.invalidate(["finance"]));
    if (finance) this.releases.push(finance);
    const expressions = plugin.englishDiary?.api?.repository.subscribe?.(() => this.invalidate(["english-diary"]));
    if (expressions) this.releases.push(expressions);
    const vault = plugin.app.vault;
    const fileChanged = (file: { path: string }, oldPath?: string) => {
      const paths = oldPath ? [file.path, oldPath] : [file.path];
      const roles = plugin.settings.knowledgeBase?.folderBindings?.roles;
      const knowledgePaths = [...(roles?.wiki.readPaths ?? []), ...(roles?.inbox.readPaths ?? [])];
      const ids: LifeSliceId[] = [];
      if (paths.some(path => path.endsWith("/.raw-digest-registry.json") || knowledgePaths.some(root => path === root || path.startsWith(`${root}/`) || root.startsWith(`${path}/`)))) ids.push("knowledge-base");
      if (paths.some(path => plugin.lifestyle?.finance?.ledger.watches(path))) ids.push("finance");
      if (paths.some(path => plugin.englishDiary?.api?.repository.affectsExpressions?.(path))) ids.push("english-diary");
      if (paths.some(path => path.includes("/memory/") || path.includes("/memory-manifest"))) ids.push("memory");
      if (ids.length) this.invalidate(ids);
    };
    if (vault.on) this.events.push(vault.on("create", fileChanged), vault.on("modify", fileChanged), vault.on("delete", fileChanged), vault.on("rename", fileChanged));
  }

  show(active: boolean): void {
    if (active !== this.active) {
      this.active = active;
      if (!active) { this.clearTimer(); this.knowledgeWork?.abort(); }
    }
    if (active) this.refresh();
  }

  refreshDate(): void { this.refresh(); }

  dispose(): void {
    this.active = false; this.clearTimer();
    this.observer?.disconnect(); this.knowledgeWork?.abort(); this.pendingCache.clear();
    for (const row of this.rows.values()) row.revision++;
    for (const release of this.releases.splice(0)) release();
    for (const event of this.events) this.plugin.app.vault.offref(event);
  }

  private clearTimer(): void {
    if (this.timer !== undefined) this.parent.ownerDocument.defaultView?.clearTimeout(this.timer);
    this.timer = undefined;
  }

  private invalidate(ids: readonly LifeSliceId[]): void {
    for (const id of ids) { const row = this.rows.get(id)!; row.revision++; row.state = "waiting"; }
    if (ids.includes("knowledge-base")) this.knowledgeWork?.abort();
    if (!this.active || this.timer !== undefined) return;
    this.timer = this.parent.ownerDocument.defaultView?.setTimeout(() => { this.timer = undefined; this.refresh(); }, 160);
  }

  private refresh(): void {
    if (!this.active) return;
    const now = new Date();
    const clock = localTodoDate(now);
    const settings = this.plugin.settings;
    const configKey = JSON.stringify([settings.lifestyle?.finance, settings.englishDiary, settings.knowledgeBase?.folderBindings]);
    if (clock !== this.clock || configKey !== this.configKey) {
      if (configKey !== this.configKey) this.pendingCache.clear();
      if (clock !== this.clock) this.rows.get("finance")?.button.querySelector("[data-life-slice-label]")?.setText(this.t(
        `${now.getMonth() + 1} 月支出`, `${now.toLocaleDateString("en", { month: "short" })} spending`));
      this.clock = clock; this.configKey = configKey;
      for (const row of this.rows.values()) row.data = undefined;
      this.invalidate(LIFE_SLICES);
    }
    for (const [id, row] of this.rows) {
      const gate = lifeSliceGate(this.plugin, id);
      if (gate !== row.gate) { row.gate = gate; row.revision++; row.state = "waiting"; row.data = undefined; }
      if (gate !== "ready") { row.state = gate; row.data = undefined; this.draw(row); continue; }
      if (!this.active) continue;
      if (row.state === "waiting" && !row.reading && (id !== "knowledge-base" || this.inView)) void this.load(id, row, now);
      this.draw(row);
    }
  }

  private async load(id: LifeSliceId, row: SliceRow, now: Date): Promise<void> {
    const revision = row.revision;
    const win = this.parent.ownerDocument.defaultView;
    const controller = id === "knowledge-base" && win ? this.knowledgeWork = new AbortController() : undefined;
    const signal = controller?.signal;
    let hasTime = () => false;
    const work = signal && win ? { signal, pendingCache: this.pendingCache, checkpoint: async () => {
      signal.throwIfAborted();
      if (!hasTime()) hasTime = await lifeIdleSlice(win, signal);
    } } : undefined;
    row.reading = true; row.state = "reading";
    try {
      await work?.checkpoint();
      const data = await readLifeSlice(this.plugin, id, now, this.t, work);
      signal?.throwIfAborted();
      if (this.active && revision === row.revision && lifeSliceGate(this.plugin, id) === "ready") { row.data = data; row.state = "ready"; }
    } catch {
      if (!signal?.aborted && this.active && revision === row.revision && lifeSliceGate(this.plugin, id) === "ready") { row.data = undefined; row.state = "unavailable"; }
    } finally {
      if (controller) this.knowledgeWork = undefined;
      if (row.state === "reading") row.state = "waiting";
      row.reading = false;
      if (this.active) this.refresh();
    }
  }

  private draw(row: SliceRow): void {
    const { state, data } = row;
    const signature = JSON.stringify([state, data]);
    if (signature === row.signature) return;
    row.signature = signature;
    row.button.dataset.lifeSliceState = state;
    row.body.empty(); row.badge.empty();
    if (state === "locked") createPluginEditionBadge(row.badge, "pro", this.plugin.settings.settingsLanguage);
    setIcon(row.arrow, state === "locked" ? "lock" : "chevron-right");
    const lock = row.id === "finance" ? this.t("开通 PRO 后查看本月收支", "Unlock this month's finances with PRO")
      : this.t("开通 PRO 后查看英文日记", "Unlock English journals with PRO");
    const status = state === "locked" ? lock : state === "disabled" ? this.t("尚未开启", "Turned off")
      : state === "unavailable" ? this.t("暂时无法读取", "Unavailable") : !data ? this.t("正在读取…", "Reading…")
        : state === "reading" || state === "waiting" ? this.t("正在更新…", "Updating…")
        : data.state === "unconfigured" ? this.t("未配置", "Not configured") : data.state === "partial" ? this.t("部分统计不可用", "Some statistics are unavailable") : "";
    row.value.setText(data?.value ?? "");
    if (data?.detail && data.ratio !== undefined) row.value.createSpan({ cls: "wb-secondary", text: ` / ${data.detail}` });
    else if (data?.detail) row.body.createSpan({ cls: "wb-secondary", text: data.detail });
    if (data?.ratio !== undefined) {
      const meter = row.body.createSpan({ cls: "echoink-life-slice-progress", attr: { role: "meter", "aria-label": this.t("预算使用", "Budget used"), "aria-valuemin": 0, "aria-valuemax": 100,
        "aria-valuenow": Math.max(0, Math.min(100, Math.round(data.ratio * 100))), "aria-valuetext": `${Math.round(data.ratio * 100)}%` } });
      meter.createSpan({ cls: data.ratio > 1 ? "is-over" : "" }).style.width = `${Math.max(0, Math.min(1, data.ratio)) * 100}%`;
    }
    if (status) row.body.createSpan({ cls: "wb-secondary", text: status });
  }
}
