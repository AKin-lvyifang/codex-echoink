import type { DiaryPersonaState } from "../../home/diary-persona-core";
import { LifeActivityView } from "../../home/life/activity-view";
import type { LifePort, ModuleResult } from "../../home/life/contracts";
import { lifeCopy, lifeHeading, type DesktopSnapshot, type LifeCopy } from "../../home/life/controls";
import { LifeDatesView } from "../../home/life/dates-view";
import { shiftDay } from "../../home/life/day";
import { LifeFollowups } from "../../home/life/followups";
import { lifeIdleSlice } from "../../home/life/idle";
import { LifeMoodView } from "../../home/life/mood-view";
import { LifeRhythmView } from "../../home/life/rhythm-view";
import { lifeSegments } from "../../home/life/segments";
import type { LifeMode, LifeSection, LifeSettings } from "../../home/life/settings";
import { LifeSummaryView } from "../../home/life/summary-view";
import { localTodoDate } from "../../home/todo-completions";
import { createPluginEditionBadge } from "../../settings/plugin-edition-badge";
import { disposeOriginControls } from "../mobile/origin-controls";
import { createLifeDiary } from "./life-diary";
import type { IPhonePageContext } from "./workbench-contract";
import { iphoneButton, iphoneElement as el, iphoneIcon } from "./workbench-elements";

type Slice = "memory" | "english-diary" | "knowledge-base";
type PhoneSnapshot = DesktopSnapshot & {
  diaryPersona?: DiaryPersonaState;
  slices?: Record<Slice, ModuleResult<{ value: string; detail?: string }>>;
};
type PhonePort = LifePort & {
  saveLifeSettings?(settings: LifeSettings): Promise<void>;
  refreshInsights?(): Promise<void>;
};

function isLifePort(service: unknown): service is PhonePort {
  return !!service && typeof service === "object" && "read" in service && "subscribe" in service;
}

function showBenefits(ctx: IPhonePageContext, t: LifeCopy, description: string) {
  const { document, shell, host } = ctx;
  const actions = el(document, "div", "ip-life-actions");
  actions.append(iphoneButton(document, t("取消", "Cancel"), () => shell.closeSheet()),
    iphoneButton(document, t("查看 PRO 权益", "View PRO benefits"), () => {
      shell.closeSheet();
      void host.openLegacy("account").then(() => document.querySelector(".ip-account-benefits-scroll")?.scrollIntoView({ block: "start" })).catch(ctx.error);
    }, "is-primary"));
  shell.openSheet({ title: t("解锁 PRO 后使用", "Unlock with PRO"), content: el(document, "div", "ip-sub", description), footer: actions });
}

function renderSlices(root: HTMLElement, ctx: IPhonePageContext, t: LifeCopy, data: PhoneSnapshot["slices"]) {
  const { host, document } = ctx;
  root.replaceChildren();
  lifeHeading(root, t("生活切面", "Life at a glance"), "sparkles");
  const list = el(document, "div", "ip-life-slices"); root.append(list);
  const items = [
    ["memory", "brain", t("长期记忆", "Long-term memory")],
    ["english-diary", "languages", t("英文日记", "English diary")],
    ["knowledge-base", "library", t("知识库", "Knowledge")]
  ] as const;
  for (const [id, icon, title] of items) {
    const result = data?.[id];
    const locked = result?.state === "locked";
    const row = el(document, "button", "ip-life-slice"); row.type = "button";
    const text = el(document, "span", "ip-grow"), top = el(document, "span", "ip-life-slice-top");
    top.append(el(document, "span", "", title)); text.append(top);
    if (locked) createPluginEditionBadge(top, "pro", host.settings().settingsLanguage);
    else if (result?.state === "ready" && result.data.value) {
      top.append(el(document, "strong", "", result.data.value));
      if (result.data.detail) text.append(el(document, "span", "ip-sub", result.data.detail));
    }
    row.append(iphoneIcon(document, icon), text, iphoneIcon(document, locked ? "lock" : "chevron-right"));
    row.onclick = () => {
      if (locked) { showBenefits(ctx, t, t("开通 PRO 后查看英文日记。", "Unlock PRO to view English diaries.")); return; }
      const open = id === "memory" ? host.openLegacy("memories")
        : result?.state === "disabled" ? host.openLegacy(id === "english-diary" ? "english-diary-settings" : "knowledge") : host.openModule(id);
      void open.catch(ctx.error);
    };
    list.append(row);
  }
}

/** The home page retains its Work tree and the shell owns the bottom inset. */
export function mountPhoneLife(ctx: IPhonePageContext, header: HTMLElement, work: HTMLElement, root: HTMLElement) {
  const { host, document } = ctx;
  const service = host.runtime.life;
  if (!isLifePort(service)) return;
  const port = service;
  const language = host.settings().settingsLanguage;
  const t = lifeCopy(language);
  const diary = createLifeDiary(ctx, port, t);
  const board = el(document, "div", "echoink-life-dashboard");
  const detail = el(document, "section", "echoink-life-detail-page");
  const status = el(document, "div", "ip-sub ip-life-status", t("正在读取记录…", "Loading activity…"));
  status.setAttribute("role", "status");
  root.append(diary.status, board, detail);
  detail.hidden = true;
  root.lang = language === "en" ? "en" : "zh-CN";
  let mode: LifeMode = "work", detailTop = 0;
  let latest: LifeSettings | undefined;
  let pending: AbortController | undefined;
  let slicesKey = "";
  const sections = new Map<LifeSection, HTMLElement>();
  const section = (key: LifeSection) => {
    const node = el(document, "section", `echoink-life-${key}`);
    node.dataset.lifeSection = key; sections.set(key, node); board.append(node); return node;
  };
  const age = el(document, "section", "echoink-life-dates"); board.append(age, status);
  const dates = new LifeDatesView(age, { language, saveLifeSettings: port.saveLifeSettings?.bind(port) }, () => { void refresh(); });
  const summaryHost = {
    app: host.app, settings: { settingsLanguage: language }, life: port,
    openEchoInkAccountSettings: () => host.openLegacy("account"), openWorkbenchModuleSettings: () => host.openLegacy("finance-settings"),
    openWorkbenchSetup: () => host.openLegacy("providers")
  };
  const phone = { showPro: (description: string) => showBenefits(ctx, t, description), barHeight: 76 };
  const module = (id: "finance" | "journal" | "todos") => () => { void host.openModule(id).catch(ctx.error); };
  const watch = new LifeSummaryView(section("watch"), "watch", summaryHost, t, module("finance"), phone);
  const todos = new LifeFollowups(section("followups"), t, port, module("todos"));
  const persona = { settings: { diaryPersona: undefined as DiaryPersonaState | undefined } };
  const mood = new LifeMoodView(section("persona"), detail, persona, t, module("journal"), port, module("journal"), open => {
    const scroll = root.closest<HTMLElement>(".eis-scroll");
    if (open) detailTop = scroll?.scrollTop ?? 0;
    board.hidden = open; detail.hidden = !open; diary.status.hidden = open;
    if (scroll) scroll.scrollTop = open ? 0 : detailTop;
  }, true);
  const rhythm = new LifeRhythmView(section("writing"), t, port, true);
  const finance = new LifeSummaryView(section("finance"), "finance", summaryHost, t, module("finance"), phone);
  const activity = new LifeActivityView(section("footprint"), { app: host.app, settings: host.settings() }, true);
  const slices = section("slices");
  const switcher = lifeSegments<LifeMode>(header, t("工作台模式", "Workbench mode"), [
    { value: "work", label: t("工作", "Work") }, { value: "life", label: "Life", icon: "compass" }
  ], mode, next => {
    if (mode === next) return;
    switchMode(next);
    if (next === "life") void refresh();
  });
  switcher.element.classList.add("ip-life-switch");

  function switchMode(value: LifeMode) {
    mode = value;
    const active = value === "life";
    switcher.update(value);
    work.hidden = active; root.hidden = !active;
    diary.show(active);
    const scroll = root.closest<HTMLElement>(".eis-scroll");
    if (scroll) scroll.scrollTop = 0;
    if (!active) {
      pending?.abort();
      mood.close();
      if (latest) { dates.show(false, latest); activity.show(false, latest); }
    }
  }

  async function refresh(initial = false) {
    if (!initial && mode !== "life") return;
    pending?.abort();
    pending = new AbortController();
    const { signal } = pending;
    try {
      const snapshot: PhoneSnapshot = await port.read();
      if (signal.aborted) return;
      if (initial && snapshot.settings.defaultMode === "life") switchMode("life");
      if (mode !== "life") return;
      const settings = snapshot.settings;
      latest = settings;
      for (const [id, panel] of sections) panel.hidden = settings.sections[id] === false;
      dates.show(true, settings);
      diary.render(snapshot);
      if (settings.sections.watch !== false) watch.render(snapshot.watch, snapshot);
      if (settings.sections.finance !== false) finance.render(snapshot.finance);
      if (settings.sections.followups) todos.render(snapshot.state, snapshot.upcomingTodos);
      const key = JSON.stringify(snapshot.slices ?? {});
      if (settings.sections.slices && key !== slicesKey) {
        slicesKey = key; renderSlices(slices, ctx, t, snapshot.slices);
      }
      status.hidden = snapshot.state === "ready";
      if (!status.hidden) {
        status.textContent = snapshot.state === "loading" ? t("正在读取记录…", "Loading activity…") : t("记录暂时无法读取。", "Activity unavailable.");
        return;
      }
      const win = document.defaultView!;
      let hasTime = await lifeIdleSlice(win, signal);
      if (signal.aborted) return;
      const now = new Date(), today = localTodoDate(now), from = shiftDay(today, -29);
      if (settings.sections.persona) {
        persona.settings.diaryPersona = snapshot.diaryPersona;
        const entries = snapshot.footprint.days.reduce((sum, day) => sum + (day.date >= from ? day.journals : 0), 0);
        mood.show(snapshot.days.filter(day => day.day >= from && day.day <= today), entries, now,
          snapshot.conclusions.find(value => value.kind === "mood"));
      }
      if (!hasTime()) hasTime = await lifeIdleSlice(win, signal);
      if (signal.aborted) return;
      if (settings.sections.writing) {
        const start = [shiftDay(today.slice(0, 7) + "-01", -1).slice(0, 7) + "-01", from].sort()[0];
        rhythm.show(snapshot.days.filter(day => day.day >= start && day.day <= today), snapshot.bodyRecords, now,
          snapshot.conclusions.find(value => value.kind === "sleep"));
      }
      if (!hasTime()) await lifeIdleSlice(win, signal);
      if (signal.aborted) return;
      activity.show(true, settings);
      if (settings.sections.footprint) activity.update(snapshot.footprint);
    } catch (error) {
      if (signal.aborted) return;
      status.hidden = false;
      status.textContent = t("记录暂时无法读取。", "Activity unavailable.");
      ctx.error(error);
    }
  }

  // The retained home can sit behind another page or an inactive Obsidian tab.
  const refreshInsights = () => {
    if (mode === "life" && !document.hidden && root.getClientRects().length) {
      void port.refreshInsights?.().catch(ctx.error);
    }
  };
  const observer = port.refreshInsights && new document.defaultView!.IntersectionObserver(([entry]) => {
    if (entry.isIntersecting) refreshInsights();
  });
  observer?.observe(root);
  document.addEventListener("visibilitychange", refreshInsights);
  switchMode("work");
  const release = port.subscribe(() => { void refresh(); });
  void refresh(true);
  return { footer: diary.footer, dispose() {
    observer?.disconnect();
    document.removeEventListener("visibilitychange", refreshInsights);
    pending?.abort(); release(); diary.dispose(); dates.dispose(); activity.dispose(); finance.dispose();
    disposeOriginControls(root);
  } };
}
