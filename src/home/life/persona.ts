import { disposeOriginControls } from "../../settings/origin-controls";
import { monthKey, previousMonthKey, type DiaryPersonaState } from "../diary-persona-core";
import { lifeButton, type LifeCopy } from "./controls";

export class LifePersona {
  private readonly body: HTMLElement;
  private key = "";

  constructor(parent: HTMLElement, private readonly t: LifeCopy, private readonly open: (month: string) => void) {
    this.body = parent.createDiv({ cls: "echoink-life-persona-body" });
  }

  get visible() { return !this.body.hidden; }

  show(state: DiaryPersonaState | undefined, now: Date, entries: number): void {
    const month = monthKey(now), result = state?.results[month], previous = state?.results[previousMonthKey(month)];
    this.body.hidden = !result && entries < 7;
    const quote = result?.dims.flatMap(dim => dim.quotes).find(quote => quote.text.trim());
    const key = JSON.stringify([month, result, previous?.type]);
    if (this.key === key) return;
    this.key = key;
    disposeOriginControls(this.body);
    this.body.empty();
    const identity = this.body.createDiv({ cls: "echoink-life-persona-type" });
    if (result) {
      identity.createEl("strong", { text: result.type });
      identity.createSpan({ text: result.name });
      const label = this.t(`${now.getMonth() + 1} 月`, now.toLocaleDateString("en", { month: "short" }));
      const changed = previous && result.type !== previous.type ? this.t(` · 由 ${previous.type} 转变`, ` · Previously ${previous.type}`) : "";
      lifeButton(identity, label + changed, () => this.open(month), "tertiary", "chevron-right");
      if (quote) {
        const block = this.body.createEl("blockquote", { text: `“${quote.text}”` });
        const basedOn = result.entries > 0 ? this.t(` · 依据本月 ${result.entries} 篇日记生成`, ` · Based on ${result.entries} journals this month`) : "";
        block.createEl("cite", { cls: "wb-secondary", text: this.t(`摘自 ${quote.date.slice(-5)} 日记`, `From ${quote.date} journal`) + basedOn });
      }
    } else {
      identity.createSpan({ cls: "wb-secondary", text: this.t("本月尚未生成", "No result this month") });
      lifeButton(identity, this.t("查看日记人格", "View journal persona"), () => this.open(month), "tertiary", "chevron-right");
    }
  }
}
