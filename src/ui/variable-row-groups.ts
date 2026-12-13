import { bindOwnerWindow } from "./owned-dom";

const BLOCK_ROWS = 12;
type GroupOptions = { viewport: HTMLElement; estimate: number; retain?: string; release?(block: HTMLElement): void };
export interface RowGroups<T> {
  readonly list: HTMLElement;
  update(rows: readonly T[], focusedIndex?: number): void;
  readonly dispose: () => void;
}

export function canGroupRows(list: HTMLElement, count: number, viewport: HTMLElement): boolean {
  return count > BLOCK_ROWS * 5 && !!list.ownerDocument.defaultView?.IntersectionObserver && viewport.contains(list);
}

/** Fixed input, such as a single search result set. */
export function renderVariableRowGroups<T>(list: HTMLElement, rows: readonly T[],
  render: (parent: HTMLElement, row: T) => void, options: GroupOptions): () => void {
  const renderBlock = (parent: HTMLElement, values: readonly T[]) => {
    for (const row of values) render(parent, row);
  };
  if (canGroupRows(list, rows.length, options.viewport)) return bindRowGroups(list, rows, renderBlock, options).dispose;
  renderBlock(list, rows);
  return () => {};
}

/** For variable-height rows in an existing scroll area. A block keeps its
 * measured height offscreen. The first and last blocks and the neighbors
 * of the focus stay accessible by native Tab, without intercepting keys. */
export function bindRowGroups<T>(
  list: HTMLElement, rows: readonly T[], syncBlock: (parent: HTMLElement, rows: readonly T[]) => void,
  options: GroupOptions, focusedIndex?: number
): RowGroups<T> {
  const size = BLOCK_ROWS;
  const blocks: HTMLElement[] = [];
  const mounted = new Set<number>();
  const near = new Set<number>();
  const indices = new Map<Element, number>();
  let disposed = false;
  const mount = (index: number) => {
    const block = blocks[index];
    if (!block || mounted.has(index)) return;
    mounted.add(index);
    block.style.removeProperty("height");
    syncBlock(block, rows.slice(index * size, (index + 1) * size));
  };
  const update = () => {
    if (disposed) return;
    const focused = list.ownerDocument.activeElement?.closest(".echoink-row-block");
    const active = focused ? indices.get(focused) : undefined;
    const hide: { block: HTMLElement; index: number; height: number }[] = [];
    for (const index of mounted) {
      const block = blocks[index];
      if (index === 0 || index === blocks.length - 1 || near.has(index)
        || (active !== undefined && Math.abs(active - index) <= 1)
        || (options.retain && block.querySelector(options.retain))) continue;
      const height = block.getBoundingClientRect().height;
      if (height > 0) hide.push({ block, index, height });
    }
    for (const { block, index, height } of hide) {
      block.setCssProps({ height: `${height}px` });
      options.release?.(block);
      block.empty();
      mounted.delete(index);
    }
    for (const index of near) mount(index);
    if (active !== undefined) { mount(active - 1); mount(active + 1); }
  };
  // Intersection records arrive after paint. A scrollbar jump can skip
  // the entire prefetched area, so materialize just that landing position
  // during the scroll event. Ordinary wheel movement reads no row geometry.
  const margin = size * options.estimate;
  let previousTop: number;
  const revealJump = () => {
    const top = options.viewport.scrollTop;
    const distance = Math.abs(top - previousTop);
    previousTop = top;
    if (distance < margin / 2 || !list.getClientRects().length) return;
    const bounds = options.viewport.getBoundingClientRect();
    let first = 0, end = blocks.length;
    while (first < end) {
      const mid = (first + end) >>> 1;
      if (blocks[mid].getBoundingClientRect().bottom <= bounds.top) first = mid + 1;
      else end = mid;
    }
    while (end < blocks.length && blocks[end].getBoundingClientRect().top < bounds.bottom) end++;
    for (let index = first; index < end; index++) mount(index);
  };
  let observer: IntersectionObserver;
  const stopObserving = bindOwnerWindow(list, win => {
    previousTop = options.viewport.scrollTop;
    const current = observer = new win.IntersectionObserver(entries => {
      if (disposed || current !== observer) return;
      for (const { target, isIntersecting } of entries) {
        const index = indices.get(target);
        if (index === undefined) continue;
        if (isIntersecting) near.add(index);
        else near.delete(index);
      }
      update();
    }, { root: options.viewport, rootMargin: `${margin}px 0px` });
    for (const block of blocks) current.observe(block);
    return () => { current.disconnect(); near.clear(); };
  });
  const sync = (next: readonly T[], focus?: number) => {
    rows = next;
    const count = Math.ceil(rows.length / size);
    while (blocks.length > count) {
      const block = blocks.pop()!;
      if (mounted.delete(blocks.length)) options.release?.(block);
      near.delete(blocks.length);
      indices.delete(block);
      observer.unobserve(block);
      block.remove();
    }
    while (blocks.length < count) {
      const block = list.createDiv({ cls: "echoink-row-block" });
      block.setCssProps({ height: `${margin}px` });
      indices.set(block, blocks.length);
      blocks.push(block);
      observer.observe(block);
    }
    for (const index of mounted) syncBlock(blocks[index], rows.slice(index * size, (index + 1) * size));
    mount(0);
    mount(blocks.length - 1);
    if (focus !== undefined && focus >= 0) mount(Math.floor(focus / size));
  };
  sync(rows, focusedIndex);
  list.addEventListener("focusin", update);
  options.viewport.addEventListener("scroll", revealJump, { passive: true });
  return { list, update: sync, dispose: () => {
    disposed = true;
    stopObserving();
    list.removeEventListener("focusin", update);
    options.viewport.removeEventListener("scroll", revealJump);
  } };
}
