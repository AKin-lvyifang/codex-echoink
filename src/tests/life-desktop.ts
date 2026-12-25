import assert from "node:assert/strict";
import { Menu } from "obsidian";
import type { TaskEntry } from "../agents/task-presentation";
import type CodexForObsidianPlugin from "../main";
import { LifeOverview } from "../home/life/overview";
import { normalizeLifeSettings } from "../home/life/settings";
import { renderLifeSettings } from "../home/life/settings-section";
import type { DesktopLifePort, DesktopSnapshot } from "../home/life/controls";
import type { LifeFinanceSummary, LifeTodo } from "../home/life/contracts";
import { shiftDay } from "../home/life/day";
import { localTodoDate } from "../home/todo-completions";
import { disposeOriginControls } from "../settings/origin-controls";
import { renderTaskDetailHeader } from "../ui/codex-view/task-detail";

const tick = async () => { for (let i = 0; i < 6; i++) await new Promise(resolve => setTimeout(resolve, 0)); };

export async function runLifeDesktopTests(base: CodexForObsidianPlugin, entry: TaskEntry) {
  const today = localTodoDate(new Date()), yesterday = shiftDay(today, -1);
  const settings = normalizeLifeSettings({ birthDate: "1992-01-01", sections: { slices: false } });
  assert.ok(settings.sections.watch && settings.sections.finance);
  const todo: LifeTodo = { id: "late", title: "提交社保材料", sourcePath: "todos.md", version: "v1", overdue: true, dueDate: yesterday,
    dueTime: "", done: false, lineStart: 0, lineEnd: 0, people: "", categoryName: "", extraMetaLines: [] };
  const evidence = { id: "e1", day: today, source: "chat" as const, available: true };
  const common = { evidence: [evidence], weekStart: yesterday, weekEnd: today, affectedDays: [today], learning: "none" as const, revision: 1 };
  const state: DesktopSnapshot = {
    state: "ready", settings, autoDiary: { state: "off" }, isXiaoecho: true, modelAvailable: true, autoDiaryEnabled: false, isAutoDiaryWriter: false, autoOnlyPaths: [], autoDiaryWriterId: null,
    days: [{ day: today, mood: "anxious", sleep: { night: yesterday, quality: "poor" }, corrected: false, evidence: [{ ...evidence, id: "daily" }] }],
    footprint: { year: new Date().getFullYear(), activeDaysThisYear: 1, recordedDays: 42, completionRate: 50, longestStreak: 1, partial: false,
      days: [{ date: today, count: 3, conversations: 1, jots: 2, journals: 0, todos: 0, notes: 0 }] },
    upcomingTodos: [todo, { ...todo, id: "next", title: "按时提交", overdue: false, dueDate: today }],
    finance: { state: "locked" }, watch: { state: "locked" },
    conclusions: [{ ...common, id: "m", kind: "mood", text: "这周焦虑。", mood: "anxious" }, { ...common, id: "s", kind: "sleep", text: "收笔后没睡好。",
        evidence: [{ ...evidence, source: "writing", id: "time" }, { ...evidence, id: "rest" }] }]
  };
  const original = structuredClone(state);
  let listener: (() => void) | undefined, fail = true, saved = "", opened = "", benefits = 0, excluded = false;
  const refresh = async () => { listener?.(); await tick(); };
  const life: DesktopLifePort = {
    subscribe(fn) { listener = fn; return () => { listener = undefined; }; },
    async read() { return state; },
    async setWatch(on) { if (on) { state.watch = { state: "loading" }; listener?.(); } },
    isConversationExcluded(id) { assert.equal(id, entry.conversationId); return excluded; },
    async useThisDeviceForAutoDiary() { state.isAutoDiaryWriter = true; listener?.(); },
    async completeTodo(item) { state.upcomingTodos = state.upcomingTodos.filter(other => item.id !== other.id); listener?.(); },
    async rescheduleTodo(item, due) { item.dueDate = due; item.overdue = false; listener?.(); },
    async setAutoDiary(enabled) { state.autoDiary = enabled ? { state: "running", day: yesterday } : { state: "off" }; state.isAutoDiaryWriter = enabled; state.autoDiaryEnabled = enabled; listener?.(); },
    async retryAutoDiary(day) { state.autoDiary = { state: "done", day, path: "wiki/note-0.md" }; listener?.(); },
    async dismissAutoDiaryStatus() { state.autoDiary = { state: "idle" }; listener?.(); },
    async saveJot(text) { if (fail) throw Error("conflict"); saved = text; return { path: "journal.md", day: today }; },
    async readEvidence(id) { return id === "time" ? "23:52" : id === "rest" ? "“没睡好。”" : id === "daily" ? "当天原句。" : "今天很焦虑。"; }, async openEvidence(id) { opened = id; },
    async correctConclusion(input) {
      const value = state.conclusions.find(item => item.id === input.id)!;
      assert.equal(input.revision, value.revision);
      if (input.mood) state.days[0].mood = value.mood = input.mood;
      value.text = input.text || "已更新"; value.correctionId = input.id;
      value.learning = input.remember ? "saved" : "reference";
      listener?.();
    },
    async undoCorrection(id) {
      state.conclusions = state.conclusions.map(item => item.id === id ? structuredClone(original.conclusions.find(old => old.id === id)!) : item);
      if (id === "m") state.days = structuredClone(original.days);
      listener?.();
    },
    async setConversationExcluded(id, next) { assert.equal(id, entry.conversationId); excluded = next; },
    async saveWatchItem(id) { saved = id; }, async dismissWatchItem() { state.watch = { state: "empty" }; listener?.(); }
  };
  let seen = false;
  const plugin = { ...base, life, app: { ...base.app, loadLocalStorage: () => seen, saveLocalStorage: () => { seen = true; } }, settings: { ...base.settings, settingsLanguage: "zh-CN", workbenchLife: settings },
    async openEchoInkAccountSettings(target: string) { assert.equal(target, "benefits"); benefits++; },
    async persistPiNativeSettings() { state.settings = plugin.settings.workbenchLife; listener?.(); },
    async openWorkbenchModuleSettings(id: string) { opened = id; }, async openWorkbenchSetup(id: string) { opened = id; }
  } as unknown as CodexForObsidianPlugin;
  const scroll = document.body.createDiv({ cls: "echoink-workbench" });
  const page = scroll.createDiv({ cls: "wb-page" });
  page.createDiv({ cls: "wb-heading" }); page.createDiv({ cls: "wb-header-actions" });
  const root = page.createDiv({ cls: "echoink-life-overview" });
  const board = new LifeOverview(root, plugin, { journal() {}, persona() {}, slice() {}, module(id) { opened = id; } });
  const get = <E extends HTMLElement = HTMLElement>(sel: string) => {
    const el = page.querySelector<E>(sel); assert.ok(el, sel); return el;
  };
  const click = async (sel: string, text: string) => {
    const node = Array.from(get(sel).querySelectorAll("button")).find(el => el.textContent === text);
    assert.ok(node, sel + " " + text); node.click(); await tick();
  };
  try {
    board.show(true, settings, true); await tick();
    assert.deepEqual(Array.from(root.querySelectorAll<HTMLElement>("[data-life-section]"), node => node.dataset.lifeSection),
      ["watch", "followups", "persona", "writing", "finance", "footprint", "slices"]);
    assert.equal(root.querySelector('[data-life-slice="finance"]'), null);
    for (const id of ["watch", "finance"]) {
      const module = get(`.echoink-life-${id}`);
      assert.match(module.textContent!, /PRO/);
      assert.equal(module.querySelector(".echoink-life-bars, .echoink-life-news"), null);
      module.click(); await tick();
      const modal = document.querySelector<HTMLElement>(".echoink-confirm-origin")!;
      assert.match(modal.textContent!, /解锁 PRO 后使用/);
      const accept = modal.querySelector<HTMLButtonElement>(".mod-cta")!;
      assert.equal(accept.textContent, "查看 PRO 权益"); accept.click(); await tick();
    }
    assert.equal(benefits, 2);
    state.watch = { state: "disabled" }; state.modelAvailable = false; await refresh();
    await click(".echoink-life-watch", "配置模型"); assert.equal(opened, "models");
    state.modelAvailable = true; await refresh();
    assert.match(get(".echoink-life-watch").textContent!, /笔记标题和标签、对话主题和个人画像.*小 echo 会消耗点数/);
    await click(".echoink-life-watch", "开启"); assert.equal(get(".echoink-life-watch").dataset.state, "loading");
    state.finance = { state: "disabled" }; await refresh();
    await click(".echoink-life-finance", "去开启"); assert.equal(opened, "finance");
    state.watch = { state: "ready", data: [{ id: "news", title: "本周进展", source: "日报", summary: "业务进展", why: "项目更新", url: "", publishedAt: today }] };
    const months = [0, 250, 1000, 5, 500, 800].map((cents, i) => ({ month: "2026-0" + (i + 1), cents }));
    const money: LifeFinanceSummary = { mode: "today", month: "2026-06", amountCents: 150, monthSpentCents: 800, budgetRatio: .8,
      expenseCount: 1, budgetCents: 1000, months, previousFiveAverageCents: 351, categories: [{ name: "餐饮", cents: 400, share: .5 }] };
    state.finance = { state: "ready", data: money }; await refresh();
    const panel = get(".echoink-life-finance");
    assert.match(panel.textContent!, /今日消费/); assert.match(panel.textContent!, /80%/); assert.match(panel.textContent!, /餐饮.*50%/);
    const bars = Array.from(panel.querySelectorAll("i"));
    assert.equal(bars.length, 6);
    bars.forEach((bar, i) => {
      assert.ok(Math.abs(parseFloat(bar.style.height) / parseFloat(bars[2].style.height) - months[i].cents / 1000) < .00001);
      assert.ok(bar.previousElementSibling?.textContent);
    });
    money.mode = "month"; money.amountCents = 800; await refresh();
    assert.match(panel.textContent!, /6 月支出.*¥8/);
    money.mode = "latest"; money.month = "2026-05"; await refresh(); assert.match(panel.textContent!, /5 月支出/);
    await click(".echoink-life-finance", "明细"); assert.equal(opened, "finance");
    get(".echoink-life-news").click();
    await click(".echoink-life-watch", "存到收件箱"); assert.equal(saved, "news");
    await click(".echoink-life-watch", "少推荐这类新闻"); assert.match(get(".echoink-life-watch").textContent!, /今天没有/);
    assert.equal(get("[data-life-todo]").dataset.lifeTodo, "late");
    await click(".echoink-life-followups", "改期");
    get<HTMLInputElement>(".echoink-life-reschedule input").value = today;
    await click(".echoink-life-reschedule", "保存"); assert.equal(todo.dueDate, today);
    get('[data-life-todo="late"] [role="checkbox"]').click(); await tick();
    assert.equal(page.querySelector('[data-life-todo="late"]'), null);
    await click(".echoink-life-followups", "全部待办"); assert.equal(opened, "todos");

    assert.equal(page.querySelectorAll(".echoink-life-mood-label").length, 7);
    assert.equal(page.querySelectorAll(".echoink-life-mood-dot.is-anxious").length, 1);
    assert.match(get(".echoink-life-mood-evidence").textContent!, /当天原句/);
    get(".echoink-life-mood-evidence button").click(); await tick(); assert.equal(opened, "daily");
    assert.equal(get(".echoink-life-persona .echoink-life-evidence button").textContent, "“今天很焦虑。”");
    assert.deepEqual(Array.from(page.querySelectorAll(".echoink-life-writing .echoink-life-evidence button"), el => el.textContent), ["23:52", "“没睡好。”"]);
    get(".echoink-life-evidence button").click(); await tick(); assert.equal(opened, "e1");
    await click(".echoink-life-persona", "依据 1"); assert.ok(get(".echoink-life-persona .echoink-life-evidence").hidden);
    await click(".echoink-life-persona", "修改");
    assert.equal(get('.echoink-life-fix [role="checkbox"]').getAttribute("aria-checked"), "false");
    const edit = get<HTMLInputElement>(".echoink-life-fix input"); edit.value = "平静";
    get<HTMLButtonElement>('.echoink-life-fix [role="combobox"]').value = "calm";
    get('.echoink-life-fix [role="checkbox"]').click();
    scroll.scrollTop = 321;
    const chart = get(".echoink-life-bars");
    state.autoDiary = { state: "running", day: yesterday }; await refresh();
    assert.equal(scroll.scrollTop, 321); assert.equal(edit.value, "平静"); assert.ok(edit.isConnected);
    await click(".echoink-life-fix", "保存");
    assert.match(get(".echoink-life-persona").textContent!, /已写入画像/);
    assert.equal(get(".echoink-life-bars"), chart);
    assert.equal(page.querySelectorAll(".echoink-life-mood-dot.is-calm").length, 1);
    await click(".echoink-life-persona", "明细"); assert.match(get(".echoink-life-detail-page").textContent!, /平静 1 天/);
    await click(".echoink-life-detail-page", "返回概览");
    await click(".echoink-life-persona", "撤销");
    assert.equal(page.querySelectorAll(".echoink-life-persona .is-anxious").length, 1);
    await click(".echoink-life-persona", "明细"); assert.match(get(".echoink-life-detail-page").textContent!, /焦虑 1 天/);
    await click(".echoink-life-detail-page", "返回概览");
    await click(".echoink-life-writing", "身体记录"); assert.match(get(".echoink-life-health-list").textContent!, /没睡好/);
    await click(".echoink-life-writing", "修改");
    get<HTMLInputElement>(".echoink-life-fix input").value = "睡眠正常。"; await click(".echoink-life-fix", "保存");
    assert.match(get(".echoink-life-writing").textContent!, /睡眠正常/);
    await click(".echoink-life-writing", "撤销"); assert.match(get(".echoink-life-writing").textContent!, /收笔后没睡好/);
    const caption = () => get(".echoink-life-year-stats").textContent!;
    assert.equal(caption(), "用 Echo 记录的第 42 天·活跃 1 天");
    Object.assign(state.footprint, { completedTodosThisYear: 614 }); await refresh();
    assert.equal(caption(), "用 Echo 记录的第 42 天·活跃 1 天·已完成待办 614 项");
    get(`[data-date="${today}"]`).dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
    assert.match(get(".echoink-life-readout").textContent!, /对话 1 · 随记 2/);
    await click(".echoink-life-footprint", "待办"); assert.match(get(".echoink-life-readout").textContent!, /无记录/);
    assert.match(caption(), /今年已完成待办 614 项.*到期完成率 50%/);
    await click(".echoink-life-footprint", "全部");
    assert.doesNotMatch(caption(), /完成率|最长连续/);

    get(".echoink-life-jot-button").click();
    const field = get<HTMLTextAreaElement>(".echoink-life-jot textarea"); field.value = "草稿\n第二行";
    await click(".echoink-life-jot", "保存"); assert.equal(field.value, "草稿\n第二行");
    assert.match(get(".echoink-life-auto").textContent!, /正在补写/);
    state.autoDiary = { state: "failed", day: yesterday, message: "test" }; await refresh();
    await click(".echoink-life-auto", "重试"); await click(".echoink-life-auto", "查看");
    assert.equal(state.autoDiary.state as string, "idle");
    assert.equal(field, get(".echoink-life-jot textarea"));
    fail = false; await click(".echoink-life-jot", "保存"); assert.equal(saved, "草稿\n第二行");
    seen = false; state.autoDiary = { state: "off" }; state.modelAvailable = false; await refresh();
    await click(".echoink-life-auto", "配置模型"); assert.equal(opened, "models");
    state.modelAvailable = true; await refresh(); assert.match(get(".echoink-life-auto").textContent!, /每天自动写日记开启小 echo 会消耗点数$/);
    await click(".echoink-life-auto", "开启"); assert.match(get(".echoink-life-auto").textContent!, /正在补写/);
    await click(".echoink-life-retirement", "填写"); get<HTMLInputElement>(".echoink-life-retirement input").value = "65";
    await click(".echoink-life-retirement", "保存"); assert.equal(plugin.settings.workbenchLife.retirementAge, 65);
    state.isAutoDiaryWriter = false;
    const section = page.createDiv({ cls: "test-settings" }); renderLifeSettings(section, plugin, true); await tick();
    await click(".test-settings", "由本机整理"); assert.equal(state.isAutoDiaryWriter, true);
    get('.test-settings [role="switch"]').click(); await tick(); assert.equal(state.autoDiary.state as string, "off");
    assert.equal(get(".echoink-life-auto").textContent, "", "disabling does not repeat the first-run invitation");
    for (const [id, label] of [["watch", "今日关注"], ["finance", "财务状况"]]) {
      const check = get(`.test-settings [aria-label="${label}"]`);
      check.click(); await tick(); assert.equal(get(`[data-life-section="${id}"]`).hidden, true);
      check.click(); await tick(); assert.equal(get(`[data-life-section="${id}"]`).hidden, false);
    }
    const menu = page.createDiv({ cls: "test-header" });
    const old = Menu.prototype.addItem, display = Menu.prototype.showAtPosition;
    let callback: (() => void) | undefined, checked = false;
    try {
      Object.assign(Menu.prototype, { showAtPosition() {}, addItem(fn: (item: object) => void) {
        let title = "";
        fn({ setTitle(text: string) { title = text; return this; }, setIcon() { return this; }, setChecked(value: boolean) { checked = value; return this; },
          onClick(action: () => void) { if (title === "不写入自动日记") callback = action; return this; } });
        return this;
      } });
      renderTaskDetailHeader(menu, base.settings.agentRegistry.agents[0], entry, () => {}, "zh-CN", [], undefined, undefined,
        { life, report: async () => {}, export: async () => {} });
      for (const previous of [false, true]) {
        get('.test-header [aria-label="更多"]').click(); await tick();
        assert.equal(checked, previous); assert.ok(callback); callback(); await tick(); assert.equal(excluded, !previous);
      }
    } finally { Menu.prototype.addItem = old; Menu.prototype.showAtPosition = display; }
    state.finance = { state: "loading" }; state.watch = { state: "error", message: "test" }; await refresh();
    assert.match(panel.textContent!, /正在读取/); assert.match(get(".echoink-life-watch").textContent!, /暂时无法读取/);
    console.log("Life desktop UI passed: sections, settings, diary, exclusions, todos, evidence, corrections, undo, activity, PRO and scaled bars.");
  } finally {
    board.dispose(); disposeOriginControls(scroll); scroll.remove(); assert.equal(listener, undefined);
  }
}
