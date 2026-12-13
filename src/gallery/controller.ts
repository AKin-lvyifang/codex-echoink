import { errorText } from "../core/error-copy";
import { ownedDiv, workspaceDocuments } from "../ui/owned-dom";
import { Menu, Notice, Platform, editorInfoField, editorLivePreviewField, type Editor, type MarkdownFileInfo, type Plugin } from "obsidian";
import { StateEffect, StateField, Transaction } from "@codemirror/state";
import { EditorView, ViewPlugin, type ViewUpdate } from "@codemirror/view";
import { isolateHistory } from "@codemirror/commands";
import { observeGalleryMarkup, validateGalleryMarkup } from "./markup";
import { observeCompanionTheme } from "../ui/appearance-theme";
import { changeGalleryLayout, galleryAt, groupImages, imagesInSelection, insertGallery, parseImageLine, splitGallery, standaloneImages, type GalleryEdit, type ImageSpan } from "./model";

const touchOnly = Platform.isMobileApp || Platform.isMobile;

export const clearGallerySelection = StateEffect.define<void>();
export const toggleGalleryImage = StateEffect.define<ImageSpan>();
export const gallerySelection = StateField.define<readonly ImageSpan[]>({
  create: () => [],
  update(selected, tr) {
    if (tr.docChanged && selected.length) selected = selected.flatMap(image => {
      const from = tr.changes.mapPos(image.from, 1), to = tr.changes.mapPos(image.to, -1);
      return to > from && tr.state.doc.sliceString(from, to) === image.raw ? [{ ...image, from, to }] : [];
    });
    for (const effect of tr.effects) {
      if (effect.is(clearGallerySelection)) selected = [];
      if (effect.is(toggleGalleryImage) && tr.state.doc.sliceString(effect.value.from, effect.value.to) === effect.value.raw) {
        const found = selected.some(image => image.from === effect.value.from);
        selected = found ? selected.filter(image => image.from !== effect.value.from) : selected.length < 3 ? [...selected, effect.value] : selected;
      }
    }
    return selected;
  }
});
/** One isolated source edit, with no Vault write or attachment operation. */
export function applyGalleryEdit(view: EditorView, expected: string, edit: GalleryEdit): void {
  if (view.state.doc.toString() !== expected) throw new Error("图片内容已变化。请重新选择图片。");
  view.dispatch({ changes: { from: edit.from, to: edit.to, insert: edit.insert }, selection: { anchor: edit.cursor ?? edit.from }, effects: clearGallerySelection.of(), annotations: [isolateHistory.of("full"), Transaction.userEvent.of("input.echoink-gallery")] });
  view.focus();
}
const GALLERY_THEME_REQUIRED = "图片拼排需要配套主题 echoink-theme。请在 Obsidian 设置 → 外观 中启用该主题后重试。";
type GalleryHost = Plugin & { settings: { settingsLanguage: string } };
type Action = "insert" | "group" | "split" | "row" | "mosaic";
interface ImageBox { image: ImageSpan; left: number; top: number; width: number; height: number; picked: boolean }

class GalleryEditor {
  readonly overlay: HTMLElement | null;
  private hover: number | null = null;
  private path: string | undefined;
  private imageDocument: EditorView["state"]["doc"] | null = null;
  private images: ImageSpan[] = [];
  private disposed = false;
  private readonly context: (event: MouseEvent) => void;
  private readonly move: (event: MouseEvent) => void;
  private readonly scroll: () => void;
  private readonly leave: () => void;
  constructor(readonly view: EditorView, readonly controller: GalleryController) {
    this.path = this.info()?.file?.path;
    controller.editors.add(this);
    controller.observeDocument(view.dom.ownerDocument);
    this.overlay = touchOnly ? null : ownedDiv(view.dom.ownerDocument);
    if (this.overlay) { this.overlay.className = "echoink-gallery-layer"; view.dom.append(this.overlay); }
    this.context = event => this.contextMenu(event);
    this.move = event => {
      if ((event.target as Element)?.closest?.(".echoink-gallery-layer")) return;
      const embed = (event.target as Element)?.closest?.(".image-embed");
      const image = embed && (this.imageDocument === view.state.doc || this.live()) ? this.imageAt(embed) : undefined;
      const next = image?.from ?? null;
      if (this.hover !== next) { this.hover = next; this.paint(); }
    };
    this.scroll = () => this.paint();
    this.leave = () => { this.hover = null; this.paint(); };
    if (!touchOnly) {
      view.dom.addEventListener("contextmenu", this.context, true);
      view.dom.addEventListener("mousemove", this.move);
      view.dom.addEventListener("mouseleave", this.leave);
      view.scrollDOM.addEventListener("scroll", this.scroll, { passive: true });
    }
    this.paint();
  }
  info(): MarkdownFileInfo | undefined { return this.view.state.field(editorInfoField, false); }
  selected(): readonly ImageSpan[] { return this.view.state.field(gallerySelection); }
  enabled(): boolean { return this.controller.isGalleryEnabled(this.view.dom.ownerDocument); }
  live(): boolean { return !touchOnly && this.info()?.file?.extension === "md" && !!this.view.dom.closest(".markdown-source-view") && this.enabled() && this.view.state.field(editorLivePreviewField, false) === true; }
  clear(): void {
    this.hover = null;
    if (this.overlay?.firstChild) this.overlay.replaceChildren();
    if (this.selected().length) this.view.dispatch({ effects: clearGallerySelection.of() });
  }
  update(update: ViewUpdate): void {
    const path = this.info()?.file?.path, selected = this.selected();
    if (this.imageDocument && (update.docChanged || path !== this.path)) {
      this.imageDocument = null;
      this.images = [];
    }
    if (path !== this.path || ((this.hover !== null || selected.length || this.overlay?.firstChild) && !this.live())) {
      this.path = path; this.hover = null;
      if (this.overlay?.firstChild) this.overlay.replaceChildren();
      if (selected.length) queueMicrotask(() => { if (!this.disposed && this.selected() === selected) this.clear(); });
      return;
    }
    if (update.docChanged) this.hover = null;
    if (update.docChanged || update.geometryChanged || update.viewportChanged || selected !== update.startState.field(gallerySelection, false)) this.paint();
  }
  docViewUpdate(): void {
    const root = this.view.contentDOM, gallery = '.callout[data-callout="gallery"]';
    if (this.enabled() && (root.closest(gallery) || root.querySelector(gallery))) validateGalleryMarkup(root, true);
    this.paint();
  }
  refresh(): void {
    if (this.hover === null && !this.selected().length && !this.overlay?.firstChild) return;
    if (!this.live() || this.view.dom.closest(".markdown-source-view")?.getClientRects().length === 0) this.clear();
    else this.paint();
  }
  private imageAt(embed: Element): ImageSpan | undefined {
    if (!this.view.contentDOM.contains(embed) || embed.closest('.callout[data-callout="gallery"],.markdown-embed')) return;
    try {
      const position = this.view.posAtDOM(embed), doc = this.view.state.doc;
      const line = doc.lineAt(Math.min(position, doc.length));
      if (this.imageDocument !== doc) {
        if (!parseImageLine(line.text)) return;
        this.images = standaloneImages(doc.toString());
        this.imageDocument = doc;
      }
      const candidates = this.images.filter(image => image.from >= line.from && image.to <= line.to);
      const parent = embed.closest(".cm-line") ?? embed.parentElement;
      const siblings = Array.from(parent?.querySelectorAll(".image-embed") ?? []);
      return candidates[siblings.indexOf(embed)];
    } catch { return; }
  }
  private toggle(image: ImageSpan): void {
    if (!this.live()) return;
    if (this.selected().length >= 3 && !this.selected().some(item => item.from === image.from)) { new Notice("每个图片组最多 3 张图片。请减少选择后重试。"); return; }
    this.view.dispatch({ effects: toggleGalleryImage.of(image) });
  }
  private contextMenu(event: MouseEvent): void {
    if (!this.live()) return;
    const target = event.target as Element;
    const groupNode = target.closest?.('.callout[data-callout="gallery"]');
    if (groupNode && this.view.contentDOM.contains(groupNode)) {
      try {
        const position = this.view.posAtDOM(groupNode), group = galleryAt(this.view.state.doc.toString(), position);
        if (group) this.controller.groupMenu(Menu.forEvent(event), this, group.from);
      } catch { /* Native menu remains available when a widget has no source position. */ }
      return;
    }
    const embed = target.closest?.(".image-embed"), image = embed && this.imageAt(embed); if (!image) return;
    if (!this.selected().length) this.toggle(image);
    if (!this.selected().some(item => item.from === image.from)) return;
    this.controller.selectionMenu(Menu.forEvent(event), this);
  }
  paint(): void {
    if (!this.overlay || this.disposed) return;
    if ((this.hover === null && !this.selected().length) || !this.live()) {
      if (this.overlay.firstChild) this.overlay.replaceChildren();
      return;
    }
    this.view.requestMeasure({ key: this,
      read: () => {
        const chosen = this.selected();
        if ((this.hover === null && !chosen.length) || !this.live()) return [];
        const host = this.view.dom.getBoundingClientRect(), viewport = this.view.scrollDOM.getBoundingClientRect();
        const boxes: ImageBox[] = [];
        for (const element of Array.from(this.view.contentDOM.querySelectorAll<HTMLElement>(".image-embed"))) {
          const image = this.imageAt(element); if (!image) continue;
          const picked = chosen.some(item => item.from === image.from);
          if (!picked && this.hover !== image.from) continue;
          const bounds = (element.querySelector("img") ?? element).getBoundingClientRect();
          if (!bounds.width || bounds.bottom <= viewport.top || bounds.top >= viewport.bottom) continue;
          boxes.push({ image, left: bounds.left - host.left, top: bounds.top - host.top, width: bounds.width, height: bounds.height, picked });
        }
        return boxes;
      },
      write: boxes => {
        if (this.disposed || (this.hover === null && !this.selected().length) || !this.live()) return;
        const overlay = this.overlay!; overlay.replaceChildren();
        for (const box of boxes) {
          const mark = ownedDiv(overlay.ownerDocument); mark.className = "echoink-gallery-image-control";
          mark.classList.toggle("is-selected", box.picked);
          Object.assign(mark.style, { left: `${box.left}px`, top: `${box.top}px`, width: `${box.width}px`, height: `${box.height}px` });
          const button = mark.createEl("button", { cls: "echoink-gallery-pick", attr: { type: "button" } });
          button.setAttribute("aria-label", box.picked ? "取消选择图片" : "选择图片"); button.setAttribute("aria-pressed", String(box.picked));
          button.textContent = box.picked ? "✓" : "";
          button.addEventListener("mousedown", event => event.preventDefault());
          button.addEventListener("click", event => { event.preventDefault(); event.stopPropagation(); this.toggle(box.image); });
          overlay.append(mark);
        }
        const selected = this.selected();
        if (selected.length >= 2) {
          const bar = ownedDiv(overlay.ownerDocument); bar.className = "echoink-gallery-toolbar"; bar.setAttribute("role", "group"); bar.setAttribute("aria-label", "图片组操作");
          bar.createSpan({ text: `已选 ${selected.length} 张图片`, attr: { role: "status" } });
          const add = (label: string, run: () => void) => { const button = bar.createEl("button", { text: label, attr: { type: "button" } }); button.addEventListener("mousedown", event => event.preventDefault()); button.addEventListener("click", event => { event.stopPropagation(); run(); }); };
          if (selected.length === 2) add("排成图片组（并排）", () => this.controller.run(this, "group"));
          else { add("排成一大两小", () => this.controller.run(this, "mosaic")); add("排成一排三张", () => this.controller.run(this, "row")); }
          add("取消", () => this.clear()); overlay.append(bar);
        }
      }
    });
  }
  destroy(): void {
    this.disposed = true; this.controller.editors.delete(this); this.overlay?.remove();
    this.view.dom.removeEventListener("contextmenu", this.context, true); this.view.dom.removeEventListener("mousemove", this.move); this.view.dom.removeEventListener("mouseleave", this.leave); this.view.scrollDOM.removeEventListener("scroll", this.scroll);
  }
}
export class GalleryController {
  readonly editors = new Set<GalleryEditor>();
  private readonly menus = new WeakSet<Menu>();
  private readonly documents = new Map<Document, { theme: ReturnType<typeof observeCompanionTheme>; release(): void }>();
  constructor(private readonly plugin: GalleryHost) {}
  observeDocument(doc: Document): void {
    if (doc.defaultView?.closed || !doc.body || this.documents.has(doc)) return;
    const win = doc.defaultView;
    let stopMarkup: (() => void) | undefined;
    const apply = ({ gallery }: { gallery: boolean }) => {
      if (gallery && !stopMarkup) stopMarkup = observeGalleryMarkup(doc.body, () => theme.current().gallery);
      else if (!gallery && stopMarkup) { stopMarkup(); stopMarkup = undefined; }
      for (const editor of this.editors) if (editor.view.dom.ownerDocument === doc) editor.refresh();
    };
    const theme = observeCompanionTheme(doc, apply);
    const release = () => {
      stopMarkup?.(); theme.release();
      win?.removeEventListener("pagehide", release);
      this.documents.delete(doc);
    };
    this.documents.set(doc, { theme, release });
    win?.addEventListener("pagehide", release, { once: true });
    const current = theme.current();
    if (current.gallery) stopMarkup = observeGalleryMarkup(doc.body, () => theme.current().gallery);
  }
  isGalleryEnabled(doc: Document): boolean {
    this.observeDocument(doc);
    return this.documents.get(doc)?.theme.current().gallery ?? false;
  }
  private syncDocuments(): void {
    const active = workspaceDocuments(this.plugin.app.workspace);
    for (const editor of this.editors) active.add(editor.view.dom.ownerDocument);
    for (const [doc, binding] of this.documents) if (!active.has(doc) || doc.defaultView?.closed) binding.release();
    for (const doc of active) this.observeDocument(doc);
  }
  register(): void {
    this.syncDocuments();
    this.plugin.registerEditorExtension([gallerySelection, ViewPlugin.define(view => new GalleryEditor(view, this), { eventHandlers: { keydown: (event, view) => { if (event.key !== "Escape") return false; const editor = [...this.editors].find(item => item.view === view); if (!editor?.selected().length) return false; editor.clear(); return true; } } })]);
    for (const [id, name, action] of [["insert-gallery", "插入图片组", "insert"], ["group-selected-images", "把选中的图片排成图片组", "group"], ["split-gallery", "拆开图片组", "split"]] as const) {
      this.plugin.addCommand({ id, name, editorCallback: (editor, info) => this.command(editor, info, action) });
    }
    this.plugin.registerMarkdownPostProcessor(element => { if (this.isGalleryEnabled(element.ownerDocument)) validateGalleryMarkup(element); });
    this.plugin.registerEvent(this.plugin.app.workspace.on("css-change", () => {
      this.syncDocuments();
      for (const binding of this.documents.values()) {
        binding.theme.read();
        binding.theme.schedule();
      }
    }));
    this.plugin.registerEvent(this.plugin.app.workspace.on("layout-change", () => { this.syncDocuments(); for (const editor of this.editors) editor.refresh(); }));
    this.plugin.registerEvent(this.plugin.app.workspace.on("editor-menu", (menu, editor) => {
      const current = this.find(editor); if (!current?.enabled() || !editor.getSelection()) return;
      this.selectionMenu(menu, current, true);
    }));
    this.plugin.register(() => { for (const binding of this.documents.values()) binding.release(); for (const editor of [...this.editors]) editor.destroy(); });
  }
  private find(editor: Editor): GalleryEditor | undefined { return [...this.editors].find(item => item.info()?.editor === editor); }
  private command(editor: Editor, _info: MarkdownFileInfo, action: Action): void {
    const current = this.find(editor);
    const doc = current?.view.dom.ownerDocument ?? this.plugin.app.workspace.containerEl.ownerDocument;
    if (!this.isGalleryEnabled(doc)) { new Notice(GALLERY_THEME_REQUIRED); return; }
    if (!current) { new Notice("请先打开笔记编辑器"); return; }
    this.run(current, action);
  }
  run(current: GalleryEditor, action: Action, position?: number, textSelection = false): void {
    try {
      if (!current.enabled()) throw new Error(GALLERY_THEME_REQUIRED);
      const view = current.view, source = view.state.doc.toString(), cursor = position ?? view.state.selection.main.head;
      const range = view.state.selection.main;
      const chosen = !textSelection && current.selected().length ? current.selected() : imagesInSelection(source, range.from, range.to);
      const edit = action === "insert" ? insertGallery(source, cursor) : action === "split" ? splitGallery(source, cursor)
        : (action === "row" || action === "mosaic") && position !== undefined ? changeGalleryLayout(source, cursor, action === "row")
        : groupImages(source, chosen, action === "row");
      applyGalleryEdit(view, source, edit);
    } catch (error) { new Notice(errorText(error, ["图片拼排未能完成。请重新选择图片后重试。", "The images could not be arranged. Select them again and try again."], this.plugin.settings.settingsLanguage)); }
  }
  selectionMenu(menu: Menu, current: GalleryEditor, textSelection = false): void {
    if (this.menus.has(menu)) return; this.menus.add(menu);
    const snapshot = current.view.state.doc.toString();
    const range = current.view.state.selection.main;
    const count = textSelection ? imagesInSelection(snapshot, range.from, range.to).length : current.selected().length;
    if (!count) return;
    const add = (title: string, action: Action, disabled = false) => menu.addItem(item => item.setSection("echoink-gallery").setTitle(title).setIcon("images").setDisabled(disabled).onClick(() => { if (current.view.state.doc.toString() !== snapshot) { new Notice("图片内容已变化。请重新选择图片。"); return; } this.run(current, action, undefined, textSelection); }));
    if (count < 2) add("排成图片组 · 再选 1 张", "group", true);
    else if (count === 2) add("排成图片组 · 两张并排", "group");
    else if (count === 3) { add("排成图片组 · 一大两小", "mosaic"); add("排成图片组 · 一排三张", "row"); }
    else add("一组最多 3 张", "group", true);
  }
  groupMenu(menu: Menu, current: GalleryEditor, position: number): void {
    if (this.menus.has(menu)) return; this.menus.add(menu);
    const snapshot = current.view.state.doc.toString();
    const run = (action: Action) => { if (current.view.state.doc.toString() !== snapshot) { new Notice("图片内容已变化。请重新选择图片。"); return; } this.run(current, action, position); };
    menu.addItem(item => item.setSection("echoink-gallery").setTitle("拆开图片组").setIcon("ungroup").onClick(() => run("split")));
    const group = galleryAt(snapshot, position);
    if (group?.valid && group.images.length === 3) menu.addItem(item => item.setSection("echoink-gallery").setTitle(group.row ? "改为一大两小" : "改为一排三张").setIcon("images").onClick(() => run(group.row ? "mosaic" : "row")));
  }
}
export function registerGalleryFeature(plugin: GalleryHost): void { new GalleryController(plugin).register(); }
