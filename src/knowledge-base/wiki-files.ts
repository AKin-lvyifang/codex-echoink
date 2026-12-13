import type { App, TFile } from "obsidian";
import { classifyKnowledgePath, pathInKnowledgeDirectory, type KnowledgeFolderBindings } from "./folder-bindings";

/** Preserve the Vault's Markdown file order and the most specific configured role. */
export function boundWikiMarkdownFiles(vault: Pick<App["vault"], "getMarkdownFiles">, bindings: KnowledgeFolderBindings): TFile[] {
  const wiki = bindings.roles.wiki;
  if (!wiki.enabled || !wiki.readPaths.length) return [];
  return vault.getMarkdownFiles().filter(file => isBoundWikiPath(bindings, file.path));
}

export function isBoundWikiPath(bindings: KnowledgeFolderBindings, path: string): boolean {
  const wiki = bindings.roles.wiki;
  const target = path.replace(/\\/gu, "/");
  return wiki.enabled && wiki.readPaths.some(root => pathInKnowledgeDirectory(target, root))
    && classifyKnowledgePath(bindings, target) === "wiki";
}
