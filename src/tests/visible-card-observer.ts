export function taskPreviewIntersections(doc: Document) {
  const win = doc.defaultView!;
  const previous = win.IntersectionObserver;
  const observers = new Set<{ targets: Set<Element>; callback: IntersectionObserverCallback }>();
  win.IntersectionObserver = class {
    readonly targets = new Set<Element>();
    constructor(readonly callback: IntersectionObserverCallback) { observers.add(this); }
    observe(element: Element) { this.targets.add(element); }
    unobserve(element: Element) { this.targets.delete(element); }
    disconnect() { observers.delete(this); }
  } as unknown as typeof IntersectionObserver;
  const deliver = (pending: typeof observers, ids: string[]) => {
      for (const observer of pending) observer.callback(Array.from(observer.targets).map(target => {
        const { task, taskId } = (target as HTMLElement).dataset;
        const isIntersecting = ids.includes(taskId ?? task ?? "");
        return { target, isIntersecting, intersectionRatio: isIntersecting ? 1 : 0 } as IntersectionObserverEntry;
      }), observer as unknown as IntersectionObserver);
  };
  return {
    reveal(...ids: string[]) { deliver(observers, ids); },
    defer(...ids: string[]) {
      const pending = new Set(observers);
      return () => deliver(pending, ids);
    },
    dispose() { win.IntersectionObserver = previous; }
  };
}
