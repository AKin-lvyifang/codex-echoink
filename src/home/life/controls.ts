import type { LifeSnapshot, Evidence, LifePort } from "./contracts";
import { Notice, setIcon } from "obsidian";
import { applyAmicroButton, setAmicroButtonPending } from "../../settings/amicro-buttons";
import { createOriginButton, disposeOriginControls } from "../../settings/origin-controls";

export type LifeCopy = (zh: string, en: string) => string;
export function lifeCopy(language: string): LifeCopy { return (zh, en) => language === "en" ? en : zh; }

export function lifeButton(parent: HTMLElement, label: string, click: () => unknown, variant: "primary" | "secondary" | "tertiary" = "tertiary", icon?: string) {
  const button = createOriginButton(parent, { cls: `wb-button is-small is-${variant}`, attr: { type: "button" } });
  const leading = icon === "plus" || icon === "arrow-left" || icon === "pen-line" || icon === "lock";
  if (!leading) button.createSpan({ text: label });
  if (icon) setIcon(button.createSpan({ cls: "wb-button-icon", attr: { "aria-hidden": "true" } }), icon);
  if (leading) button.createSpan({ text: label });
  applyAmicroButton(button, { variant });
  button.onclick = () => { void click(); };
  return button;
}

export function lifeHeading(parent: HTMLElement, title: string, icon?: string) {
  const row = parent.createDiv({ cls: "echoink-life-heading" });
  const heading = row.createEl("h2");
  if (icon) setIcon(heading.createSpan({ cls: "echoink-life-title-icon", attr: { "aria-hidden": "true" } }), icon);
  heading.createSpan({ text: title });
  return row;
}

// Optional desktop fields supplied by the diary host. Never infer a model, device or exclusion from local UI settings.
export type DesktopSnapshot = LifeSnapshot & {
  footprint: LifeSnapshot["footprint"] & { completedTodosThisYear?: number };
  isAutoDiaryWriter?: boolean;
  autoDiaryEnabled?: boolean;
  autoDiaryWriterId?: string | null;
  autoOnlyPaths?: readonly string[];
  isXiaoecho?: boolean;
  modelAvailable?: boolean;
  bodyRecords?: Array<{ date: string } & ({ kind: "exercise"; activity: string } | { kind: "weight"; kg: number })>;
};
export type DesktopLifePort = LifePort & {
  isConversationExcluded?(id: string): boolean;
  useThisDeviceForAutoDiary?(): Promise<void>;
};

export function resetLifeContent(element: HTMLElement) {
  disposeOriginControls(element);
  element.empty();
}

export async function lifeAction(button: HTMLButtonElement, t: LifeCopy, action: () => Promise<unknown>, failed?: string) {
  if (button.disabled) return;
  button.disabled = true;
  setAmicroButtonPending(button, true);
  try { await action(); }
  catch { new Notice(failed ?? t("操作未完成。请重试。", "Could not complete this action. Try again.")); }
  finally { setAmicroButtonPending(button, false); button.disabled = false; }
}

export function evidenceLabel(evidence: Evidence, t: LifeCopy) {
  const labels = { journal: t("日记", "Journal"), chat: t("对话", "Chat"), jot: t("随记", "Note"), writing: t("收笔", "Finish") };
  return `${evidence.day.slice(5)} ${labels[evidence.source]}`;
}

export function showEvidence(parent: HTMLElement, evidence: Evidence, port: LifePort, t: LifeCopy, quote = false) {
  const name = evidenceLabel(evidence, t);
  const unavailable = t("原文不可用", "Source unavailable");
  if (!evidence.available) { parent.createSpan({ text: unavailable }); return; }
  const copy = port.openEvidence ? parent.createEl("button", { cls: "echoink-life-mood-quote", attr: { type: "button" } }) : parent.createSpan();
  if (port.openEvidence) copy.onclick = () => {
    void port.openEvidence!(evidence.id).catch(() => new Notice(unavailable));
  };
  copy.setText(port.readEvidence ? t("正在读取…", "Loading…") : name);
  if (port.readEvidence) void port.readEvidence(evidence.id).catch(() => null).then(text => {
    if (!text) { copy.replaceWith(parent.ownerDocument.createTextNode(unavailable)); return; }
    const quoted = text.startsWith("“") && text.endsWith("”");
    copy.setText(quote && !quoted ? `“${text}”` : text);
  });
}
