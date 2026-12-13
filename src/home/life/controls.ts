import { setIcon } from "obsidian";
import { applyAmicroButton } from "../../settings/amicro-buttons";
import { createOriginButton } from "../../settings/origin-controls";

export type LifeCopy = (zh: string, en: string) => string;
export function lifeCopy(language: string): LifeCopy { return (zh, en) => language === "en" ? en : zh; }

export function lifeButton(parent: HTMLElement, label: string, click: () => unknown, variant: "primary" | "secondary" | "tertiary" = "tertiary", icon?: string) {
  const button = createOriginButton(parent, { cls: `wb-button is-small is-${variant}`, attr: { type: "button" } });
  const leading = icon === "plus" || icon === "arrow-left";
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
