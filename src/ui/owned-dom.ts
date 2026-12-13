import type { Workspace } from "obsidian";

/** A truthy iterateAllLeaves callback stops Obsidian's traversal early. */
export function workspaceDocuments(workspace: Workspace): Set<Document> {
  const documents = new Set([workspace.containerEl.ownerDocument]);
  workspace.iterateAllLeaves?.(leaf => {
    const doc = leaf.view.containerEl.ownerDocument;
    if (doc.defaultView && !doc.defaultView.closed) documents.add(doc);
  });
  return documents;
}

/** Obsidian can move an existing view between windows without reopening it.
 * Window-bound observers and animation frames then need a new owner. */
export function bindOwnerWindow(element: HTMLElement, attach: (win: NonNullable<Document["defaultView"]>) => () => void): () => void {
  let detach: (() => void) | undefined = attach(element.ownerDocument.defaultView!);
  const unwatch = element.onWindowMigrated?.(() => {
    if (!detach) return;
    detach();
    detach = attach(element.ownerDocument.defaultView!);
  });
  return () => {
    if (!detach) return;
    unwatch?.();
    detach();
    detach = undefined;
  };
}

interface DomFactories {
  createEl: typeof createEl;
  createDiv: typeof createDiv;
  createSpan: typeof createSpan;
  createSvg: typeof createSvg;
  createFragment: typeof createFragment;
}

// Document's Node helpers append to the document itself. Window helpers create
// detached nodes; adopt also retains the owner of DOMParser/detached documents.
function factories(document: Document): DomFactories {
  return document.win as Window & DomFactories;
}
export function ownedEl<K extends keyof HTMLElementTagNameMap>(document: Document, tag: K): HTMLElementTagNameMap[K] {
  return document.adoptNode(factories(document).createEl(tag));
}
export function ownedDiv(document: Document): HTMLDivElement { return document.adoptNode(factories(document).createDiv()); }
export function ownedSpan(document: Document): HTMLSpanElement { return document.adoptNode(factories(document).createSpan()); }
export function ownedSvg<K extends keyof SVGElementTagNameMap>(document: Document, tag: K): SVGElementTagNameMap[K] {
  return document.adoptNode(factories(document).createSvg(tag));
}
export function ownedFragment(document: Document): DocumentFragment { return document.adoptNode(factories(document).createFragment()); }
