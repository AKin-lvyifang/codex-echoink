import { listFolderNames, readJsonIfPresent, writeJsonVerified, type SyncFs } from "../../sync/fs";
import { SYNC_DEVICES_DIR, SYNC_ROOT } from "../../sync/types";
import { validTodoDate } from "../todo-completions";
import { LIFE_PROFILE_KEYS, lifeDays, normalizeRetirementAge, validExpectedAge, validLifeStamp, validRetirementAge, type LifeDay, type LifeSettings } from "./settings";

type Mirror = Pick<LifeSettings, "birthDate" | "expectedAge" | "retirementAge" | "profileUpdatedAt" | "days">;
const fileName = "life.json";
const validDevice = (value: string) => /^[\w-]{1,180}$/u.test(value);
const canonical = (value: unknown) => JSON.stringify(value);

export function lifeMirrorPayload(settings: LifeSettings): Mirror {
  const { birthDate, expectedAge, retirementAge, profileUpdatedAt, days } = settings;
  return { birthDate, expectedAge, retirementAge, profileUpdatedAt, days: [...days].sort((a, b) => a.id.localeCompare(b.id)) };
}

function parseMirror(raw: unknown, deviceId: string): Mirror | null {
  if (!raw || typeof raw !== "object") return null;
  const file = raw as { schema?: unknown; deviceId?: unknown; state?: Partial<Mirror> };
  const state = file.state;
  if (file.schema !== "echoink-life-v1" || file.deviceId !== deviceId || !state || !state.profileUpdatedAt
    || !Array.isArray(state.days) || !(state.birthDate === "" || validTodoDate(state.birthDate))
    || !validExpectedAge(state.expectedAge ?? NaN) || !(state.retirementAge === null || validRetirementAge(state.retirementAge ?? NaN))
    || !LIFE_PROFILE_KEYS.every(key => validLifeStamp(state.profileUpdatedAt?.[key]))) return null;
  return { birthDate: state.birthDate, expectedAge: state.expectedAge!, retirementAge: state.retirementAge!,
    profileUpdatedAt: state.profileUpdatedAt, days: lifeDays(state.days) };
}

/** A tombstone wins ties; independent fields and different dates can merge without overwriting each other. */
export function mergeLifeSettings(current: LifeSettings, incoming: readonly Mirror[]): LifeSettings {
  const next: LifeSettings = { ...current, profileUpdatedAt: { ...current.profileUpdatedAt } };
  const days = new Map<string, LifeDay>();
  const newer = (value: LifeDay, prior: LifeDay) => value.updatedAt !== prior.updatedAt ? value.updatedAt > prior.updatedAt
    : ("deleted" in value) !== ("deleted" in prior) ? "deleted" in value : canonical(value) > canonical(prior);
  const mergeDay = (value: LifeDay) => {
    const prior = days.get(value.id);
    if (!prior || newer(value, prior)) days.set(value.id, value);
  };
  const mergeProfile = <K extends (typeof LIFE_PROFILE_KEYS)[number]>(key: K, profile: Mirror) => {
    const updated = profile.profileUpdatedAt[key], prior = next.profileUpdatedAt[key];
    if (updated < prior) return;
    if (updated === prior) {
      const defaults = { birthDate: "", expectedAge: 80, retirementAge: null };
      if (!updated && profile[key] === defaults[key] && next[key] !== defaults[key]) return;
      if ((updated || next[key] !== defaults[key]) && canonical(profile[key]) <= canonical(next[key])) return;
    }
    Object.assign(next, { [key]: profile[key] });
    next.profileUpdatedAt[key] = updated;
  };
  for (const day of current.days) mergeDay(day);
  for (const remote of incoming) {
    const profile = { ...remote, retirementAge: normalizeRetirementAge(remote.retirementAge, remote.profileUpdatedAt.retirementAge) };
    for (const key of LIFE_PROFILE_KEYS) mergeProfile(key, profile);
    for (const day of remote.days) mergeDay(day);
  }
  next.days = [...days.values()].sort((a, b) => a.id.localeCompare(b.id));
  return canonical(lifeMirrorPayload(next)) === canonical(lifeMirrorPayload(current)) ? current : next;
}

export class LifeDeviceMirror {
  private timer: number | undefined;
  private flight: Promise<void> | undefined;
  private dirty = false;
  private closed = false;

  constructor(private readonly fs: SyncFs, private readonly deviceId: string,
    private readonly settings: () => LifeSettings, private readonly commit: (update: (current: LifeSettings) => LifeSettings) => Promise<void>,
    private readonly onError: () => void) {
    if (!validDevice(deviceId)) throw new Error("Invalid Life mirror device ID");
  }

  note(path: string): void {
    const parent = path === SYNC_ROOT || path === SYNC_DEVICES_DIR;
    const child = path.startsWith(`${SYNC_DEVICES_DIR}/`) ? path.slice(SYNC_DEVICES_DIR.length + 1) : "";
    if (parent || child && (!child.includes("/") || child.endsWith(`/${fileName}`))) this.schedule();
  }

  schedule(): void {
    if (this.closed) return;
    this.dirty = true;
    if (this.timer !== undefined || this.flight) return;
    this.timer = window.setTimeout(() => { this.timer = undefined; void this.refresh().catch(this.onError); }, 180);
  }

  refresh(): Promise<void> {
    if (this.closed) return Promise.resolve();
    if (this.flight) { this.dirty = true; return this.flight; }
    this.dirty = false;
    this.flight = this.exchange().finally(() => { this.flight = undefined; if (this.dirty) this.schedule(); });
    return this.flight;
  }

  dispose(): void { this.closed = true; if (this.timer !== undefined) window.clearTimeout(this.timer); }

  private async exchange(): Promise<void> {
    const remote: Mirror[] = [];
    for (const id of await listFolderNames(this.fs, SYNC_DEVICES_DIR)) {
      if (!validDevice(id) || id === this.deviceId) continue;
      if (this.closed) return;
      const state = parseMirror(await readJsonIfPresent(this.fs, `${SYNC_DEVICES_DIR}/${id}/${fileName}`), id);
      if (state) remote.push(state);
    }
    if (this.closed) return;
    if (remote.length) await this.commit(current => mergeLifeSettings(current, remote));
    if (this.closed) return;
    const file = `${SYNC_DEVICES_DIR}/${this.deviceId}/${fileName}`;
    const value = { schema: "echoink-life-v1", deviceId: this.deviceId, state: lifeMirrorPayload(this.settings()) };
    const previous = await readJsonIfPresent(this.fs, file);
    if (!this.closed && canonical(previous) !== canonical(value)) await writeJsonVerified(this.fs, file, value);
  }
}
