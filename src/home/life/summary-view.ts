import { FinanceNumbers } from "../../lifestyle/finance-number";
import { Notice } from "obsidian";
import type { App } from "obsidian";
import type { SettingsLanguage } from "../../settings/settings";
import { tagMembershipWebsiteLink } from "../../membership/website-links";
import { safeNewsUrl } from "../../news/feed";
import { createPluginEditionBadge } from "../../settings/plugin-edition-badge";
import { createOriginButton } from "../../settings/origin-controls";
import { confirmModal } from "../../ui/modals";
import type { LifeFinanceSummary, LifePort, LifeSnapshot, LifeWatchItem } from "./contracts";
import { lifeAction, lifeButton, lifeHeading, resetLifeContent, type LifeCopy } from "./controls";

interface LifeSummaryHost {
  app: App;
  settings: { settingsLanguage: SettingsLanguage };
  life?: LifePort;
  openEchoInkAccountSettings(target: "benefits"): Promise<void>;
  openWorkbenchModuleSettings(module: "finance"): Promise<void>;
  openWorkbenchSetup(target: "models"): Promise<void>;
}

export function watchDescription(t: LifeCopy, xiaoecho = false) {
  const description = t("每天挑几条和你有关的新闻。开启后，会把资讯、近期笔记标题和标签、对话主题和个人画像发给当前所选模型。",
    "Get a few news picks each day. Enabling this sends news, recent note titles and tags, conversation topics and your profile to the selected model.");
  return description + (xiaoecho ? t("小 echo 会消耗点数。", " Using Little Echo costs points.") : "");
}

export class LifeSummaryView {
  private key = "";
  private readonly numbers = new FinanceNumbers();

  dispose() { this.numbers.release(); }

  constructor(private readonly root: HTMLElement, private readonly kind: "watch" | "finance",
    private readonly plugin: LifeSummaryHost, private readonly t: LifeCopy, private readonly openFinance: () => void,
    private readonly phone?: { showPro(description: string): void; barHeight: number }) {}

  render(data: LifeSnapshot["finance"] | LifeSnapshot["watch"], model?: Pick<LifeSnapshot, "modelAvailable" | "isXiaoecho">) {
    const key = JSON.stringify(data.state === "disabled" ? [data, model?.modelAvailable, model?.isXiaoecho] : data);
    if (this.key === key) return;
    this.key = key;
    const { root, plugin, t } = this;
    const money = this.kind === "finance";
    const title = money ? t("财务状况", "Finances") : t("今日关注", "Today’s picks");
    if (data.state !== "ready") this.numbers.release();
    root.onclick = null;
    resetLifeContent(root);
    root.dataset.state = data.state;
    const head = lifeHeading(root, title, money ? "wallet" : "newspaper");
    if (data.state === "locked") {
      createPluginEditionBadge(head.querySelector("h2")!, "pro", plugin.settings.settingsLanguage);
      const empty = root.createDiv({ cls: "echoink-life-empty" });
      const description = money ? t("开通 PRO 后查看本月收支、预算和支出分类。", "Unlock PRO to see your budget, spending and category breakdown.")
        : t("开通 PRO 后，每天挑出和你有关的新闻。", "Unlock PRO for a daily selection of relevant news.");
      empty.createDiv({ cls: "wb-secondary", text: description });
      const button = lifeButton(empty, t("查看权益", "View benefits"), () => lifeAction(button, t, async () => {
        if (this.phone) { this.phone.showPro(description); return; }
        const accepted = await confirmModal(plugin.app, t("解锁 PRO 后使用", "Unlock with PRO"), description,
          t("查看 PRO 权益", "View PRO benefits"), t("取消", "Cancel"), { originControls: true });
        if (accepted) await plugin.openEchoInkAccountSettings("benefits");
      }), "secondary", "lock");
      root.onclick = event => { if (!button.contains(event.target as Node)) button.click(); };
      button.setAttribute("aria-label", t(`${title}，查看 PRO 权益`, `${title}, view PRO benefits`));
      return;
    }
    if (data.state === "disabled") {
      const empty = root.createDiv({ cls: "echoink-life-empty" });
      if (money) {
        empty.createSpan({ cls: "wb-secondary", text: t("财务尚未开启", "Finances are turned off") });
        const setup = lifeButton(empty, t("去开启", "Open settings"), () => lifeAction(setup, t, () =>
          plugin.openWorkbenchModuleSettings("finance")), "secondary", "arrow-right");
        return;
      }
      const missing = !model?.modelAvailable;
      empty.createSpan({ cls: "wb-secondary", text: watchDescription(t, model?.isXiaoecho) });
      const enable = lifeButton(empty, missing ? t("配置模型", "Set up model") : t("开启", "Enable"), () =>
        lifeAction(enable, t, () => missing ? plugin.openWorkbenchSetup("models") : plugin.life!.setWatch!(true)),
        "secondary", missing ? "arrow-right" : undefined);
      return;
    }
    if (money) lifeButton(head, t("明细", "Details"), this.openFinance, "tertiary", "chevron-right");
    if (data.state === "ready") {
      if (!Array.isArray(data.data)) { this.money(data.data); return; }
      if (data.data.length) { this.watch(data.data, plugin.life!); return; }
    }
    const message = data.state === "loading" ? t("正在读取…", "Loading…")
      : data.state === "error" ? t(`${title}暂时无法读取。`, `${title} unavailable.`)
        : money ? t("暂无账目", "No entries yet") : t("今天没有需要关注的新闻", "No picks for today");
    root.createDiv({ cls: "wb-secondary", text: message, attr: { role: "status" } });
  }

  private watch(items: LifeWatchItem[], port: LifePort) {
    const { t } = this;
    const list = this.root.createDiv({ cls: "echoink-life-items" });
    for (const item of items.slice(0, 3)) {
      const host = list.createDiv({ cls: "echoink-life-item" });
      const button = createOriginButton(host, { cls: "echoink-life-news", attr: { "aria-expanded": "false" } });
      button.createSpan({ text: item.title });
      button.createSpan({ cls: "wb-secondary", text: item.why });
      const detail = host.createDiv({ cls: "echoink-life-news-detail" });
      detail.hidden = true;
      button.onclick = () => {
        detail.hidden = !detail.hidden;
        button.setAttribute("aria-expanded", String(!detail.hidden));
      };
      detail.createDiv({ text: item.summary });
      const url = safeNewsUrl(item.url);
      if (url) lifeButton(detail, item.source || t("原文", "Original"), () =>
        host.ownerDocument.defaultView?.open(tagMembershipWebsiteLink(url, "plugin.news"), "_blank", "noopener,noreferrer"), "tertiary", "external-link");
      else detail.createSpan({ text: item.source });
      const actions = detail.createDiv({ cls: "echoink-life-actions" });
      if (port.dismissWatchItem) {
        const dismiss = lifeButton(actions, t("少推荐这类新闻", "Show fewer like this"), () =>
          lifeAction(dismiss, t, () => port.dismissWatchItem!(item.id)), "secondary");
      }
      if (port.saveWatchItem) {
        const save = lifeButton(actions, t("存到收件箱", "Save to inbox"), () => lifeAction(save, t, async () => {
          await port.saveWatchItem!(item.id);
          new Notice(t("已存到收件箱。", "Saved to inbox."));
        }), "secondary");
      }
    }
  }

  private money(data: LifeFinanceSummary) {
    const { t } = this;
    const format = new Intl.NumberFormat(this.plugin.settings.settingsLanguage, { maximumFractionDigits: 2 });
    const yuan = (cents: number) => `¥${format.format(cents / 100)}`;
    const monthLabel = (month: string) => t(`${Number(month.slice(5))} 月`, new Date(month + "-01T12:00:00").toLocaleString("en", { month: "short" }));
    const now = monthLabel(data.month);
    const wide = this.root.createDiv({ cls: "echoink-life-wide echoink-life-money" });
    const chart = wide.createDiv({ cls: "echoink-life-chart" });
    const number = chart.createDiv();
    const today = data.mode === "today";
    number.createDiv({ cls: "wb-secondary", text: today ? t("今日消费", "Spent today") : t(`${now}支出`, `${now} spending`) });
    const main = number.createDiv({ cls: "echoink-life-money-main" });
    this.numbers.begin();
    this.numbers.mount(main.createSpan(), "life", data.amountCents, data.amountCents % 100 === 0);
    this.numbers.end();
    if (today) main.createEl("small", { text: t(`共 ${data.expenseCount} 笔`, `${data.expenseCount} transactions`) });
    const budget = chart.createDiv({ cls: today ? "echoink-life-ruled" : "" });
    const ratio = data.budgetRatio;
    if (!today && ratio !== null) {
      const track = budget.createDiv({ cls: "echoink-life-track" });
      track.createSpan({ cls: ratio > 1 ? "is-overdue" : "" }).style.width = `${Math.max(0, Math.min(1, ratio)) * 100}%`;
    }
    const line = budget.createDiv({ cls: "echoink-life-money-line" });
    if (today) line.createSpan({ text: t(`${now}已支出 `, `Spent in ${now} `) }).createEl("b", { text: yuan(data.monthSpentCents) });
    if (data.budgetCents !== null && ratio !== null) {
      const used = Math.round(ratio * 100);
      line.createSpan({ text: t(`预算 ${yuan(data.budgetCents)} · 已用 ${used}%`, `Budget ${yuan(data.budgetCents)} · ${used}% used`) });
      const left = data.budgetCents - data.monthSpentCents;
      if (!today) line.createSpan({ text: left < 0 ? t("超出 ", "Over by ") : t("剩 ", "Left ") }).createEl("b", { text: yuan(Math.abs(left)) });
    } else line.createSpan({ text: t("未设预算", "No budget set") });
    const categories = chart.createDiv({ cls: "echoink-life-categories echoink-life-ruled" });
    categories.createEl("strong", { text: t(`${now}钱去哪了`, `${now} by category`) });
    if (!data.categories.length) categories.createSpan({ cls: "wb-secondary", text: t("暂无支出", "No spending") });
    for (const item of data.categories) {
      const row = categories.createDiv({ cls: "echoink-life-category" });
      row.createSpan({ text: item.name });
      row.createSpan({ cls: "echoink-life-track" }).createSpan().style.width = `${Math.min(1, item.share) * 100}%`;
      row.createEl("b", { text: yuan(item.cents) }).createSpan({ cls: "wb-secondary", text: `${Math.round(item.share * 100)}%` });
    }
    const right = wide.createDiv({ cls: "echoink-life-aside" });
    const heading = right.createDiv({ cls: "echoink-life-money-line" });
    heading.createEl("b", { text: t("近六个月支出", "Last six months") });
    heading.createSpan({ text: t(`前五个月月均 ${yuan(data.previousFiveAverageCents)}`, `Previous five-month average ${yuan(data.previousFiveAverageCents)}`) });
    const columns = right.createDiv({ cls: "echoink-life-bars" });
    const max = Math.max(0, ...data.months.map(item => item.cents));
    for (const { month, cents } of data.months) {
      const column = columns.createDiv({ attr: { "aria-label": `${month} · ${yuan(cents)}` } });
      column.createSpan({ text: cents >= 100000 ? `${(cents / 100000).toFixed(1)}k` : format.format(cents / 100) });
      column.createEl("i").style.height = `${max ? (this.phone?.barHeight ?? 128) * Math.max(0, cents) / max : 0}px`;
      column.createSpan({ text: monthLabel(month) });
    }
  }
}
