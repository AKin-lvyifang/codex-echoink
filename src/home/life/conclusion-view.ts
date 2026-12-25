import { setIcon } from "obsidian";
import { DIARY_MOODS, isDiaryMood, type DiaryMood } from "../../diary-organizer/life-extraction";
import { createOriginCheck, createOriginInput, createOriginSelect } from "../../settings/origin-controls";
import type { LifeConclusion, LifePort } from "./contracts";
import { evidenceLabel, lifeAction, lifeButton, resetLifeContent, showEvidence, type LifeCopy } from "./controls";

export const moodLabels: Record<DiaryMood, readonly [string, string]> = {
  joy: ["愉悦", "Joy"], focus: ["专注", "Focus"], calm: ["平静", "Calm"], tired: ["疲惫", "Tired"],
  anxious: ["焦虑", "Anxious"], low: ["低落", "Low"], irritated: ["烦躁", "Irritated"]
};

export class LifeConclusionView {
  private key = "";
  private current?: LifeConclusion;
  private editing = false;

  constructor(private readonly root: HTMLElement, private readonly port: LifePort | undefined, private readonly t: LifeCopy, private expanded = true) {}

  show(value?: LifeConclusion) {
    const key = JSON.stringify(value ?? null);
    if (key === this.key) return;
    this.key = key;
    this.current = value;
    // Never replace an in-progress edit. Its original revision must still match at save time.
    if (!this.editing) this.draw();
  }

  private draw() {
    const { root, current, port, t } = this;
    resetLifeContent(root);
    root.hidden = !current;
    if (!current || !port) return;
    const mood = current.mood;
    const feeling = mood === "joy" ? "joyful" : mood === "focus" ? "focused" : mood && moodLabels[mood][1].toLowerCase();
    const text = current.text || (mood ? t(`这周偏${moodLabels[mood][0]}。`, `This week you felt mostly ${feeling}.`) : "");
    root.createDiv({ cls: "echoink-life-conclusion-text", text });
    if (this.editing) { this.edit(current, port); return; }
    const actions = root.createDiv({ cls: "echoink-life-conclusion-actions" });
    if (current.evidence.length) {
      const toggle = lifeButton(actions, t(`依据 ${current.evidence.length}`, `Evidence ${current.evidence.length}`), () => {
        this.expanded = !this.expanded;
        update();
      }, "tertiary", "chevron-up");
      const list = root.createDiv({ cls: "echoink-life-evidence" });
      const update = () => {
        toggle.setAttribute("aria-expanded", String(this.expanded));
        setIcon(toggle.querySelector<HTMLElement>(".wb-button-icon")!, this.expanded ? "chevron-up" : "chevron-down");
        list.hidden = !this.expanded;
        if (!this.expanded || list.childElementCount) return;
        for (const item of current.evidence) {
          const row = list.createDiv();
          row.createSpan({ cls: "wb-secondary", text: evidenceLabel(item, t) });
          showEvidence(row, item, port, t, item.source !== "writing");
        }
      };
      update();
    }
    if (port.correctConclusion) lifeButton(actions, t("修改", "Edit"), () => { this.editing = true; this.draw(); });
    const correction = current.correctionId;
    if (correction) {
      const learned = root.createDiv({ cls: "echoink-life-learned" });
      setIcon(learned.createSpan({ cls: "echoink-life-title-icon" }), "sparkles");
      learned.createSpan({ text: current.learning === "saved" ? t("已写入画像，所有 Agent 都会参考。", "Saved to your profile for all Agents.")
        : current.learning === "reference" ? t("仅作参考，多次出现后再写入画像。", "Used as a reference until this correction recurs.") : t("已修改", "Edited") });
      if (port.undoCorrection) {
        const undo = lifeButton(learned, t("撤销", "Undo"), () => lifeAction(undo, t, () => port.undoCorrection!(correction)));
      }
    }
  }

  private edit(value: LifeConclusion, port: LifePort) {
    const { root, t } = this;
    const form = root.createDiv({ cls: "echoink-life-fix" });
    const choices = DIARY_MOODS.map(kind => ({ value: kind, label: t(...moodLabels[kind]) }));
    const mood = value.kind === "mood" ? createOriginSelect(form, { attr: { "aria-label": t("这周的情绪", "This week’s mood") } },
      value.mood ? choices : [{ value: "unchanged", label: t("不更改", "No change") }, ...choices], value.mood).element : undefined;
    const input = createOriginInput(form, { value: value.kind === "sleep" ? value.text : "",
      attr: { "aria-label": t("修改结论", "Edit conclusion"), placeholder: t("用自己的话说", "In your own words") } });
    const label = form.createEl("label");
    const remember = createOriginCheck(label);
    label.createSpan({ text: t("以后都这样理解", "Remember this interpretation") });
    const actions = form.createDiv({ cls: "echoink-life-actions" });
    const end = () => { this.editing = false; this.draw(); };
    const cancel = lifeButton(actions, t("取消", "Cancel"), end);
    const save = lifeButton(actions, t("保存", "Save"), () => lifeAction(save, t, async () => {
      const text = input.value.trim();
      const kind = mood?.value;
      if (!text && !isDiaryMood(kind)) { input.focus(); return; }
      if (mood) mood.disabled = true;
      input.disabled = cancel.disabled = remember.disabled = true;
      try {
        await port.correctConclusion!({ id: value.id, revision: value.revision, remember: remember.checked,
          ...(text ? { text } : {}), ...(isDiaryMood(kind) ? { mood: kind } : {}) });
        end();
      } finally {
        if (mood) mood.disabled = false;
        input.disabled = cancel.disabled = remember.disabled = false;
      }
    }, t("结论未能保存。请重试。", "Could not save the conclusion. Try again.")), "primary");
    input.focus();
  }
}
