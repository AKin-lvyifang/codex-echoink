import { isHomeNotePath } from "./home-note-visibility";


export type HomeActivityKind = "created" | "modified" | "reopened";
export interface HomeActivityEvent { path: string; kind: HomeActivityKind; at: number; date: string }
export interface HomeActivityTouch { path: string; date: string; hour: number; at: number }
export interface HomeActivitySnapshot {
  startedAt: number;
  events: readonly HomeActivityEvent[];
  touches?: readonly HomeActivityTouch[];
  error: "" | "read" | "write";
}
export const HOME_ACTIVITY_TOUCH_LIMIT = 16_384;

interface StoredActivity {
  version: 1;
  startedAt: number;
  opened: string[];
  events: HomeActivityEvent[];
  touches?: HomeActivityTouch[];
}

export function homeActivityDate(at: number): string {
  const d = new Date(at);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function isNotePath(value: unknown): value is string {
  return typeof value === "string" && value.endsWith(".md") && !value.startsWith("/")
    && !value.split("/").some((part) => part === ".." || part.startsWith("."));
}

/** One plugin-owned stream shared by all home leaves; never stores note content. */
export interface HomeActivityStorage {
  read(): Promise<string | null>;
  write(bytes: string): Promise<void>;
}

export class HomeActivityCore {
  private startedAt: number;
  // The insertion order caps history by edit time. A move reuses the same key,
  // so it neither makes an old edit recent nor requires reindexing all hours.
  private readonly touches = new Map<number, HomeActivityTouch>();
  private readonly touchKeysByPath = new Map<string, Map<string, number>>();
  private nextTouchKey = 0;
  private pendingTouches?: HomeActivityTouch[];
  private touchCleanupDate = "";
  private readonly events = new Map<string, HomeActivityEvent>();
  private readonly eventKeysByPath = new Map<string, Set<string>>();
  private readonly opened = new Set<string>();
  private currentPath: string | null = null;
  private readonly listeners = new Set<() => void>();
  private timer: number | null = null;
  private writes: Promise<void> = Promise.resolve();
  private dirty = false;
  private disposed = false;
  private writable = true;
  private error: HomeActivitySnapshot["error"] = "";

  constructor(private readonly storage: HomeActivityStorage, private readonly now: () => number = Date.now) {
    this.startedAt = now();
  }

  async initialize(): Promise<void> {
    try {
      const bytes = await this.storage.read();
      if (bytes === null) return;
      const raw: unknown = JSON.parse(bytes);
      const data = raw as Partial<StoredActivity> | null;
      if (!data || data.version !== 1 || !Number.isFinite(data.startedAt)
        || !Array.isArray(data.events) || !Array.isArray(data.opened)) throw new Error("Invalid activity data");
      this.startedAt = data.startedAt!;
      for (const p of data.opened) if (isNotePath(p)) this.opened.add(p);
      for (const e of data.events) {
        if (!e || !isNotePath(e.path) || !["created", "modified", "reopened"].includes(e.kind)
          || !Number.isFinite(e.at) || e.at < this.startedAt || e.date !== homeActivityDate(e.at)) continue;
        this.setEvent({ path: e.path, kind: e.kind, at: e.at, date: e.date });
      }
      // The workbench's regular history and plugin startup do not need hourly statistics.
      if (Array.isArray(data.touches)) this.pendingTouches = data.touches;
    } catch {
      this.error = "read";
      this.writable = false; // Preserve unreadable bytes for recovery.
    }
  }

  snapshot(includeTouches = true, sortEvents = true): HomeActivitySnapshot {
    if (includeTouches && this.prepareTouches() && !this.disposed) this.changed();
    const events = [...this.events.values()];
    if (sortEvents) events.sort((a, b) => b.at - a.at);
    return { startedAt: this.startedAt, events, ...(includeTouches && this.touches.size ? { touches: [...this.touches.values()] } : {}), error: this.error };
  }
  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  }
  record(path: string, kind: "created" | "modified"): void {
    if (!isNotePath(path) || this.disposed) return;
    this.add(path, kind);
  }
  /** Actual editor edits only. Vault writes also include plugin and sync activity. */
  touch(path: string): void {
    if (this.disposed || !isNotePath(path) || !isHomeNotePath(path)) return;
    const at = this.now();
    this.prepareTouches();
    this.addTouch({ path, at, date: homeActivityDate(at), hour: new Date(at).getHours() });
    this.changed();
  }
  open(path: string | null): void {
    if (this.disposed || path === this.currentPath) return;
    this.currentPath = path;
    if (!isNotePath(path)) return;
    if (this.opened.has(path)) this.add(path, "reopened");
    else {
      this.opened.add(path);
      this.changed();
    }
  }
  restoreOpen(path: string | null): void {
    this.currentPath = path;
    if (isNotePath(path) && !this.opened.has(path)) {
      this.opened.add(path);
      this.changed();
    }
  }
  rename(oldPath: string, newPath: string, isFile = false): void {
    if (this.disposed || oldPath === newPath) return;
    const paths = this.activityPaths(oldPath, isFile);
    if (this.currentPath && this.matches(this.currentPath, oldPath, isFile)) {
      this.currentPath = newPath + this.currentPath.slice(oldPath.length);
    }
    if (!paths.length) return;
    // Remove original keys first so overlapping directory names cannot move
    // a just-inserted event twice.
    const moved = paths.map(path => ({
      target: newPath + path.slice(oldPath.length),
      events: this.removeEvents(path),
      hours: this.detachHours(path),
      opened: this.opened.delete(path)
    }));
    for (const { target, events, opened, hours } of moved) {
      if (hours) {
        const allowed = isNotePath(target) && isHomeNotePath(target);
        for (const key of hours.values()) {
          if (allowed) this.addTouch({ ...this.touches.get(key)!, path: target }, key);
          else this.touches.delete(key);
        }
      }
      if (!isNotePath(target)) continue;
      if (opened) this.opened.add(target);
      for (const event of events) {
        const next = { ...event, path: target };
        const previous = this.events.get(this.key(next));
        if (!previous || next.at > previous.at) this.setEvent(next);
      }
    }
    this.changed();
  }
  delete(path: string, isFile = false): void {
    if (this.disposed) return;
    if (this.currentPath && this.matches(this.currentPath, path, isFile)) this.currentPath = null;
    const paths = this.activityPaths(path, isFile);
    if (!paths.length) return;
    for (const affected of paths) {
      this.removeEvents(affected);
      for (const key of this.detachHours(affected)?.values() ?? []) this.touches.delete(key);
      this.opened.delete(affected);
    }
    this.changed();
  }
  async flush(): Promise<void> {
    if (this.timer !== null) window.clearTimeout(this.timer);
    this.timer = null;
    if (this.pruneTouches()) this.dirty = true;
    if (!this.dirty || !this.writable) { this.emit(); return this.writes; }
    this.dirty = false;
    const bytes = JSON.stringify({ version: 1, startedAt: this.startedAt, opened: [...this.opened], events: [...this.events.values()], ...(this.pendingTouches?.length ? { touches: this.pendingTouches } : this.touches.size ? { touches: [...this.touches.values()] } : {}) } satisfies StoredActivity);
    this.writes = this.writes.then(async () => {
      try {
        await this.storage.write(bytes);
        this.error = "";
      } catch {
        this.error = "write";
        this.dirty = true;
      }
    });
    await this.writes;
    this.emit();
  }
  async dispose(): Promise<void> {
    this.disposed = true;
    await this.flush();
    this.listeners.clear();
  }
  private prepareTouches(): boolean {
    const pending = this.pendingTouches;
    this.pendingTouches = undefined;
    if (pending) {
      const valid = pending.filter(touch => touch && isNotePath(touch.path) && isHomeNotePath(touch.path)
        && Number.isFinite(touch.at) && Number.isInteger(touch.hour) && touch.hour >= 0 && touch.hour <= 23
        && /^\d{4}-\d{2}-\d{2}$/u.test(touch.date));
      // Old files were unbounded and a repeated edit did not move its entry.
      valid.sort((a, b) => a.at - b.at);
      for (const touch of valid) this.addTouch(touch);
    }
    const pruned = this.pruneTouches();
    return pruned || !!pending && pending.length !== this.touches.size;
  }

  private detachHours(path: string): Map<string, number> | undefined {
    const hours = this.touchKeysByPath.get(path);
    if (hours) this.touchKeysByPath.delete(path);
    return hours;
  }
  private removeTouch(key: number): void {
    const touch = this.touches.get(key)!;
    const hours = this.touchKeysByPath.get(touch.path)!;
    hours.delete(touch.date + ":" + touch.hour);
    if (!hours.size) this.touchKeysByPath.delete(touch.path);
    this.touches.delete(key);
  }
  private addTouch(touch: HomeActivityTouch, movedKey?: number): void {
    let hours = this.touchKeysByPath.get(touch.path);
    if (!hours) { hours = new Map(); this.touchKeysByPath.set(touch.path, hours); }
    const slot = touch.date + ":" + touch.hour;
    const previous = hours.get(slot);
    if (previous !== undefined) {
      if (this.touches.get(previous)!.at >= touch.at) {
        if (movedKey !== undefined) this.touches.delete(movedKey);
        return;
      }
      this.touches.delete(previous);
    }
    const key = movedKey ?? this.nextTouchKey++;
    hours.set(slot, key);
    this.touches.set(key, touch);
    if (this.touches.size > HOME_ACTIVITY_TOUCH_LIMIT) {
      const oldest = this.touches.keys().next();
      if (!oldest.done) this.removeTouch(oldest.value);
    }
  }
  private pruneTouches(): boolean {
    const now = this.now(), today = homeActivityDate(now);
    if (this.pendingTouches || today === this.touchCleanupDate) return false;
    this.touchCleanupDate = today;
    const cutoff = new Date(now);
    cutoff.setDate(cutoff.getDate() - 400);
    const date = homeActivityDate(cutoff.getTime());
    let changed = false;
    for (const [key, value] of this.touches) if (value.date < date) { this.removeTouch(key); changed = true; }
    return changed;
  }
  private key(e: HomeActivityEvent): string { return `${e.date}\0${e.kind}\0${e.path}`; }
  private setEvent(event: HomeActivityEvent): void {
    const key = this.key(event);
    this.events.set(key, event);
    let keys = this.eventKeysByPath.get(event.path);
    if (!keys) { keys = new Set(); this.eventKeysByPath.set(event.path, keys); }
    keys.add(key);
  }
  private removeEvents(path: string): HomeActivityEvent[] {
    const removed: HomeActivityEvent[] = [];
    for (const key of this.eventKeysByPath.get(path) ?? []) {
      const event = this.events.get(key);
      if (event) removed.push(event);
      this.events.delete(key);
    }
    this.eventKeysByPath.delete(path);
    return removed;
  }
  private matches(candidate: string, path: string, isFile: boolean): boolean {
    return candidate === path || (!isFile && candidate.startsWith(`${path}/`));
  }
  private activityPaths(path: string, isFile: boolean): string[] {
    if (this.pendingTouches && (!isFile || isNotePath(path))) this.prepareTouches();
    if (isFile) return this.eventKeysByPath.has(path) || this.opened.has(path) || this.touchKeysByPath.has(path) ? [path] : [];
    const affected = new Set<string>();
    for (const candidate of this.eventKeysByPath.keys()) if (this.matches(candidate, path, false)) affected.add(candidate);
    for (const candidate of this.touchKeysByPath.keys()) if (this.matches(candidate, path, false)) affected.add(candidate);
    for (const candidate of this.opened) if (this.matches(candidate, path, false)) affected.add(candidate);
    return [...affected];
  }
  private add(path: string, kind: HomeActivityKind): void {
    const at = this.now();
    const event = { path, kind, at, date: homeActivityDate(at) };
    this.setEvent(event);
    this.changed();
  }
  private changed(): void {
    this.dirty = true;
    if (this.timer !== null) window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => { this.timer = null; void this.flush(); }, 650);
  }
  private emit(): void { for (const listener of this.listeners) listener(); }
}
