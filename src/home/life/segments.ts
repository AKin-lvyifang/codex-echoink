import { setIcon } from "obsidian";

export function lifeSegments<T extends string>(
  parent: HTMLElement,
  label: string,
  choices: readonly { value: T; label: string; icon?: string }[],
  initial: T,
  select: (value: T) => void
) {
  const element = parent.createDiv({ cls: "echoink-life-segments", attr: { role: "radiogroup", "aria-label": label } });
  element.style.setProperty("--life-segment-count", String(choices.length));
  element.createSpan({ cls: "echoink-life-segment-thumb", attr: { "aria-hidden": "true" } });
  const buttons = choices.map(({ value, label, icon }) => {
    const button = element.createEl("button", { cls: "echoink-life-segment", attr: { type: "button", role: "radio" } });
    if (icon) setIcon(button.createSpan({ cls: "echoink-life-title-icon", attr: { "aria-hidden": "true" } }), icon);
    button.createSpan({ text: label });
    button.onclick = () => select(value);
    return button;
  });
  const update = (value: T) => {
    const index = choices.findIndex(choice => choice.value === value);
    element.style.setProperty("--life-segment-index", String(index));
    buttons.forEach((button, i) => {
      button.setAttribute("aria-checked", String(i === index));
      button.tabIndex = i === index ? 0 : -1;
    });
  };
  element.onkeydown = event => {
    const index = buttons.indexOf(event.target as HTMLButtonElement);
    if (index < 0) return;
    const delta = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[event.key];
    if (delta === undefined) return;
    event.preventDefault();
    const next = (index + delta + buttons.length) % buttons.length;
    buttons[next].focus();
    select(choices[next].value);
  };
  update(initial);
  return { element, buttons, update };
}

/** Keep the remaining transform on blur instead of restarting the transition. */
export function setLifeSegmentPlayback(root: HTMLElement, active: boolean): void {
  root.querySelectorAll<HTMLElement>(".echoink-life-segment-thumb").forEach(thumb => {
    for (const animation of thumb.getAnimations?.() ?? []) {
      if (active && animation.playState === "paused") animation.play();
      else if (!active && animation.playState === "running") animation.pause();
    }
  });
}

export const lifeModeChoices = (zh: boolean, icons = false) => [
  { value: "work", label: zh ? "工作" : "Work", icon: icons ? "briefcase" : undefined }, { value: "life", label: "Life", icon: icons ? "compass" : undefined }
] as const;
