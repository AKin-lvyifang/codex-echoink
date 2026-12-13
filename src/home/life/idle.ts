/** Yield before reading or projecting the next batch. Aborting cancels a queued wake-up. */
export function lifeIdleSlice(win: Window, signal: AbortSignal): Promise<() => boolean> {
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const supportsIdle = typeof win.requestIdleCallback === "function";
    let id: number;
    const cancel = () => {
      if (supportsIdle) win.cancelIdleCallback(id);
      else win.clearTimeout(id);
      reject(new DOMException("Life work paused", "AbortError"));
    };
    const ready = (deadline?: IdleDeadline) => {
      signal.removeEventListener("abort", cancel);
      const budget = deadline && !deadline.didTimeout ? Math.min(7, deadline.timeRemaining()) : 4;
      const end = win.performance.now() + budget;
      resolve(() => !signal.aborted && win.performance.now() < end);
    };
    id = supportsIdle ? win.requestIdleCallback(ready, { timeout: 100 }) : win.setTimeout(ready, 0);
    signal.addEventListener("abort", cancel, { once: true });
  });
}
