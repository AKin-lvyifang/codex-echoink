import { installOriginHostDom } from "./origin-obsidian-dom-shim";

/** Browser-native composition events against the extracted production renderer. */
export async function runArchiveSearchImeRegression(Fixture: new (host: HTMLElement) => {
  renderSettingsContent(): void;
  archivedConversationQuery: string;
  archivedConversations: { conversationId: string; title: string; updatedAt: number }[];
  archiveListCleanup?: () => void;
  renders: number;
}): Promise<void> {
  installOriginHostDom(document);
  const host = document.querySelector<HTMLElement>("#fixture")!;
  const fixture = new Fixture(host);
  fixture.renderSettingsContent();
  const input = host.querySelector<HTMLInputElement>("input[type=search]")!;
  input.focus();
  input.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true }));
  input.value = "zhong";
  input.dispatchEvent(new InputEvent("input", { bubbles: true, isComposing: true, data: "zhong", inputType: "insertCompositionText" }));
  const nextFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  await nextFrame();
  const during = {
    sameNode: host.querySelector("input[type=search]") === input,
    connected: input.isConnected,
    focused: document.activeElement === input,
    query: fixture.archivedConversationQuery,
    renders: fixture.renders
  };
  input.value = "中文";
  input.dispatchEvent(new CompositionEvent("compositionend", { bubbles: true, data: "中文" }));
  await nextFrame();
  const after = {
    sameNode: host.querySelector("input[type=search]") === input,
    focused: document.activeElement === input,
    query: fixture.archivedConversationQuery,
    renders: fixture.renders,
    titles: Array.from(host.querySelectorAll(".echoink-settings-compact-title")).map((node) => node.textContent)
  };
  const setQuery = async (text: string) => {
    input.value = text;
    input.dispatchEvent(new InputEvent("input", { bubbles: true, data: text }));
    await nextFrame(); await nextFrame();
  };
  fixture.archivedConversations = Array.from({ length: 240 }, (_, index) => ({
    conversationId: String(index), title: "Conversation " + index, updatedAt: 240 - index
  }));
  await setQuery("");
  const rendered = () => Array.from(host.querySelectorAll<HTMLElement>(".echoink-settings-compact-title"));
  const initial = rendered();
  host.scrollTop = host.scrollHeight / 2;
  await nextFrame(); await nextFrame();
  const rect = host.getBoundingClientRect();
  const middle = rendered().some(title => {
    const bounds = title.getBoundingClientRect();
    return bounds.bottom > rect.top && bounds.top < rect.bottom;
  });
  const target = "Conversation 175";
  const startedOffscreen = initial.every(title => title.textContent !== target);
  await setQuery(target);
  const filtered = rendered();
  const longList = { startedOffscreen, middle, mounted: initial.length, matched: filtered.length };
  fixture.archiveListCleanup?.();
  const passed = startedOffscreen && middle && initial.length < 120 && filtered.length === 1
    && filtered[0].textContent === target && document.activeElement === input && input.isConnected
    && during.sameNode && during.connected && during.focused && during.query === "" && during.renders === 1
    && after.sameNode && after.focused && after.query === "中文" && after.renders === 1 && after.titles.length === 1 && after.titles[0] === "中文归档会话";
  const report = document.querySelector<HTMLElement>("#report")!;
  report.dataset.result = passed ? "passed" : "failed";
  report.textContent = JSON.stringify({ status: report.dataset.result, during, after, longList, boundary: "Browser DOM with synthetic composition events; no OS IME, Obsidian or Vault access" }, null, 2);
}
