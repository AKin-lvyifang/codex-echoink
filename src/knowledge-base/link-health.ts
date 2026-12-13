import { isolatedKnowledgePaths, readKnowledgeStructureEntries } from "./knowledge-structure-scan";
import { TFolder, type App, type EventRef } from "obsidian";
import { type KnowledgeFolderBindings } from "./folder-bindings";
import { subscribeVaultMetadataChanges } from "../platform/vault-events";

export interface KnowledgeLinkHealth {
  state: "ready" | "unknown";
  candidatePaths: string[];
  isolatedPaths: string[];
  reason?: string;
}

/** Use Obsidian's resolver; only active, general Wiki-to-Wiki edges connect candidates. */
export class KnowledgeLinkHealthService {
  private invalidated = false;
  private resolved = false;
  private readonly refs: EventRef[];
  private readonly releaseChanged: () => void;
  constructor(private readonly app: App) {
    this.releaseChanged = subscribeVaultMetadataChanges(app, () => { this.invalidated = true; });
    this.refs = [
      app.metadataCache.on("resolved", () => {
        this.invalidated = false;
        this.resolved = true;
      }),
      app.metadataCache.on("deleted", () => {
        this.invalidated = true;
      }),
    ];
  }
  dispose(): void {
    this.releaseChanged();
    for (const ref of this.refs) this.app.metadataCache.offref(ref);
  }
  async load(bindings: KnowledgeFolderBindings): Promise<KnowledgeLinkHealth> {
    const entries = readKnowledgeStructureEntries(this.app, bindings);
    const graph = this.app.metadataCache.resolvedLinks;
    const loading = !this.app.workspace.layoutReady || this.invalidated ||
      entries.some(({ cache }) => !cache) ||
      (!this.resolved && !(graph && entries.every(({ file }) => Object.hasOwn(graph, file.path))));
    return {
      state: loading ? "unknown" : "ready",
      candidatePaths: entries.map(({ file }) => file.path).sort(),
      isolatedPaths: loading ? [] : isolatedKnowledgePaths(this.app, entries).sort(),
      ...(loading ? { reason: "笔记链接仍在解析" } : {}),
    };
  }
}

export function validWorkbenchBindingRoots(
  app: App,
  bindings: KnowledgeFolderBindings,
  role: keyof KnowledgeFolderBindings["roles"],
): string[] {
  const binding = bindings.roles[role];
  return binding.enabled
    ? binding.readPaths.filter((root) => app.vault.getAbstractFileByPath(root) instanceof TFolder)
    : [];
}
