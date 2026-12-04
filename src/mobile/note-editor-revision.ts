import type { App } from "obsidian";

export function assertMobileNoteEditors(app: App, path: string, expected: string, accepted?: string): void {
  for (const leaf of app.workspace.getLeavesOfType("markdown")) {
    const view = leaf.view as unknown as { file?: { path: string }; editor?: { getValue(): string }; getMode?(): string };
    if (view.file?.path !== path || !view.editor || view.getMode?.() === "preview") continue;
    const current = view.editor.getValue();
    if (current !== expected && current !== accepted) throw new Error("原文还有未保存或刚刚输入的修改，已保留；请保存后重新读取。");
  }
}
