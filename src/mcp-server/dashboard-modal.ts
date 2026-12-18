import { Modal, type App } from "obsidian";
import type { FilePreview } from "./dashboard-files";

export function describeChange(preview: FilePreview): string {
  if (preview.action === "remove") return "移除 EchoInk 的内容块";
  if (preview.action === "import") return "导入 EchoInk 的内容块";
  if (preview.generatedAt === undefined) return "更新为最新版本";
  const date = new Date(preview.generatedAt);
  const two = (n: number) => String(n).padStart(2, "0");
  return `更新为最新版本（${two(date.getMonth()+1)}-${two(date.getDate())} ${two(date.getHours())}:${two(date.getMinutes())} 生成）`;
}

// Preview in user words only. The exact block is still what gets written; this hides
// the protocol wrapper, quote markers, memory IDs and the Agent-facing paging hint.
export function previewBody(block: string) {
  return block.replace(/^<!-- echoink:standing v=[a-f0-9]{64} -->\r?\n/u, "")
    .replace(/\r?\n<!-- \/echoink:standing -->$/u, "")
    .split(/\r?\n/u).map(line => line.replace(/^> ?/u, ""))
    .map(line => line.replace(/^固定记忆 \[[^\]\r\n]+\] /u, "固定记忆：")
      .replace(/^还有 (\d+) 条固定记忆未装入（[^）]*）。.*$/u, "还有 $1 条固定记忆未装入，外部 Agent 按需取用。"))
    .join("\n");
}
const SCOPE = { import: "仅在文件末尾追加 EchoInk 的内容块，文件中的其他内容不会改动。", update: "仅替换 EchoInk 的内容块，文件中的其他内容不会改动。", remove: "仅移除 EchoInk 的内容块，文件中的其他内容不会改动。" } as const;

export function confirmFile(app: App, preview: FilePreview, signal: AbortSignal, agentName = ""): Promise<boolean> {
  return new Promise(resolve => {
    let approved = false;
    class Confirmation extends Modal {
      onOpen() {
        this.modalEl.addClass("echoink-file-confirm");
        this.titleEl.setText("确认修改全局说明");
        const facts = this.contentEl.createEl("dl", { cls: "echoink-file-confirm-facts" });
        for (const [label, value, mono] of [["Agent", agentName || "未命名", false], ["目标文件", preview.path, true], ["将执行", describeChange(preview), false]] as const) {
          facts.createEl("dt", { text: label });
          facts.createEl("dd", { text: value, cls: mono ? "is-mono" : "" });
        }
        this.contentEl.createEl("p", { cls: "echoink-file-confirm-note", text: SCOPE[preview.action] + "请确认这是该 Agent 实际加载的全局说明文件。" });
        for (const [label, text] of [[preview.action === "remove" ? "将移除的内容" : "原有内容", preview.before], ["将写入的内容", preview.after]]) {
          if (!text) continue;
          this.contentEl.createDiv({ cls: "echoink-file-confirm-label", text: label });
          this.contentEl.createEl("pre", { cls: "echoink-file-confirm-text", text: previewBody(text) });
        }
        const actions = this.contentEl.createDiv({ cls: "modal-button-container" });
        actions.createEl("button", { text: "取消" }).onclick = () => this.close();
        actions.createEl("button", { text: "确认", cls: "mod-cta" }).onclick = () => {
          approved = true;
          this.close();
        };
      }
      onClose() {
        signal.removeEventListener("abort", cancel);
        this.contentEl.empty();
        resolve(approved && !signal.aborted);
      }
    }
    const modal = new Confirmation(app);
    const cancel = () => modal.close();
    if (signal.aborted) { resolve(false); return; }
    signal.addEventListener("abort", cancel, { once: true });
    modal.open();
  });
}
