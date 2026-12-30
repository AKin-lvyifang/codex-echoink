export type ComposerMenuContainmentTarget = Pick<Node, "contains">;

// Obsidian's splitter receives both pointerdown and click during a resize.
export function keepsContextPopoverOpen(panel: HTMLElement | null, target: Node): boolean {
  return !!panel && (panel.contains(target)
    || (target.instanceOf(Element) && !!target.closest(".workspace-leaf-resize-handle")));
}

export function shouldCloseComposerMenusForClick(
  target: Node | null,
  rootEl: ComposerMenuContainmentTarget,
  menuEls: readonly (ComposerMenuContainmentTarget | null | undefined)[]
): boolean {
  if (!target) return false;
  if (!rootEl.contains(target)) return true;
  return !menuEls.some((menuEl) => menuEl?.contains(target));
}
