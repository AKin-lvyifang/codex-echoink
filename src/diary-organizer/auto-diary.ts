import { AUTO_DIARY_PROMPT } from "../home/life/prompts";
import { parseModelJson } from "../core/model-json";
import { redactEchoInkLocalSecretsV1 } from "../security/local-secrets";
import { isSyncDeviceId } from "../sync/types";
import { validTodoDate } from "../home/todo-completions";
import type { AutoDiaryStatus } from "../home/life/contracts";
import { lifeDay, shiftDay } from "../home/life/day";
import { usableId } from "../home/life/conversations";
import { journalSignals, type DailySignal } from "../home/life/insights";
import { diaryLifeEvidence } from "./life-extraction";
import { diaryFingerprint } from "./identity";
import type { JournalWriter } from "./journal-writer";

type Switch = { at: number; device: string; value: boolean };
export interface DiaryShared {
  policy?: Switch;
  excluded: Record<string, Switch>;
  completed: Record<string, string>;
}
export interface DiaryLocal extends DiaryShared {
  attempts: Record<string, { at: number; failures: number }>;
  signals: DailySignal[];
  notice?: Extract<AutoDiaryStatus, { state: "done" | "failed" }>;
}
export type Material = { source: "chat" | "jot"; id: string; text: string };
export interface LifeModel {
  status(): { available: boolean; xiaoecho: boolean };
  busy(): boolean;
  generate(system: string, prompt: string, signal: AbortSignal): Promise<string>;
}
interface AutoPorts {
  device: string; writer: JournalWriter; model: LifeModel;
  now(): Date;
  ready(): Promise<void>;
  change(): Promise<void>;
  notify(): void;
  refresh(): Promise<void>;
  materials(day: string, excluded: ReadonlySet<string>): Promise<Material[]>;
  todos(day: string): Promise<string[]>;
  examples(): readonly string[];
}

const THIRTY_MINUTES = 30 * 60_000;
export const emptyDiary = (): DiaryLocal => ({ excluded: {}, completed: {}, attempts: {}, signals: [] });
const validSwitch = (s: Switch) => s && isSyncDeviceId(s.device) && typeof s.value === "boolean" && Number.isSafeInteger(s.at) && s.at > 0;
export function validDiaryShared(data: DiaryShared) {
  return !!data && (!data.policy || validSwitch(data.policy)) && !!data.excluded && !!data.completed
    && Object.entries(data.excluded).every(([id, s]) => usableId(id) && validSwitch(s))
    && Object.entries(data.completed).every(([day, fingerprint]) => validTodoDate(day) && typeof fingerprint === "string" && /^[\w-]+$/u.test(fingerprint));
}
const newer = (s: Switch, previous?: Switch) => !previous || s.at > previous.at || s.at === previous.at && s.device > previous.device;
export class AutoDiary {
  readonly state = emptyDiary();
  private flight?: Promise<void>;
  private controller?: AbortController;
  private timer?: number;
  private closed = false;
  private paused = false;
  private runningDay?: string;
  private revision = 0;
  constructor(private ports: AutoPorts) {}

  get busy() { return !!this.flight; }
  get owner() { return this.state.policy?.value ? this.state.policy.device : undefined; }
  get local() { return this.owner === this.ports.device; }
  get status(): AutoDiaryStatus {
    if (!this.owner) return { state: "off" };
    if (this.runningDay) return { state: "running", day: this.runningDay };
    return this.state.notice ?? { state: "idle" };
  }
  get excluded() { return new Set(Object.keys(this.state.excluded).filter(id => this.state.excluded[id].value)); }
  shared(): DiaryShared {
    const { policy, excluded, completed } = this.state;
    return { policy, excluded, completed };
  }
  merge(data: DiaryShared) {
    if (!validDiaryShared(data)) return;
    let changed = false;
    if (data.policy && newer(data.policy, this.state.policy) && data.policy.device !== this.ports.device) {
      this.state.policy = data.policy;
      this.state.notice = undefined; changed = true;
    }
    for (const [id, value] of Object.entries(data.excluded)) if (newer(value, this.state.excluded[id])) {
      this.state.excluded[id] = value; changed = true;
    }
    for (const [day, fingerprint] of Object.entries(data.completed)) if (!this.state.completed[day]) {
      this.state.completed[day] = fingerprint;
      if (day === this.runningDay) changed = true;
    }
    if (changed) this.cancel();
  }
  private stamp(value: boolean, previous?: Switch): Switch {
    return { device: this.ports.device, value, at: Math.max(this.ports.now().getTime(), (previous?.at ?? 0) + 1) };
  }
  async enable(value: boolean) {
    await this.ports.ready();
    if (value && !this.ports.model.status().available) throw new Error("请先在模型服务中配置可用模型");
    const { policy, notice } = this.state;
    this.cancel(); this.state.policy = this.stamp(value, policy); this.state.notice = undefined;
    try { await this.ports.change(); }
    catch (error) {
      this.state.policy = policy; this.state.notice = notice;
      this.ports.notify(); throw error;
    }
  }
  async exclude(id: string, value: boolean) {
    if (!usableId(id) || id === "__proto__") throw new Error("会话不可用");
    await this.ports.ready();
    this.cancel(); this.state.excluded[id] = this.stamp(value, this.state.excluded[id]);
    await this.ports.change();
  }
  async dismiss() {
    if (this.state.notice?.state === "done") { this.state.notice = undefined; await this.ports.change(); }
  }
  start() {
    if (this.closed || this.timer !== undefined) return;
    const step = () => {
      if (this.closed) return;
      void this.run().catch(() => {});
      this.timer = window.setTimeout(step, THIRTY_MINUTES);
    };
    this.timer = window.setTimeout(step, 120_000);
  }
  visibility(visible: boolean) {
    this.paused = !visible;
    if (!visible) this.cancel();
    else void this.run().catch(() => {});
  }
  private cancel() { this.revision++; this.controller?.abort(); }
  dispose() { this.closed = true; this.cancel(); if (this.timer !== undefined) window.clearTimeout(this.timer); }
  run(manual?: string): Promise<void> {
    if (this.flight) return this.flight;
    if (this.closed || this.paused || !this.local || this.ports.model.busy()) return Promise.resolve();
    this.flight = this.drain(manual).finally(() => { this.flight = undefined; this.runningDay = undefined; this.ports.notify(); });
    return this.flight;
  }
  private async drain(manual?: string) {
    const today = lifeDay(this.ports.now());
    const days = Array.from({ length: 7 }, (_, index) => shiftDay(today, -index - 1));
    if (manual && !days.includes(manual)) throw new Error("只能补写最近七天");
    await this.ports.refresh();
    for (const day of manual ? [manual] : days) {
      if (this.closed || this.paused || !this.local || this.ports.model.busy()) return;
      if (this.state.completed[day]) continue;
      const attempt = this.state.attempts[day];
      if (!manual && attempt && (attempt.failures >= 4 || this.ports.now().getTime() - attempt.at < THIRTY_MINUTES)) continue;
      const token = this.revision;
      const controller = this.controller = new AbortController();
      const valid = () => !this.closed && !this.paused && token === this.revision && !controller.signal.aborted && this.local && !this.state.completed[day];
      const guard = () => { if (!valid() || this.ports.model.busy()) throw new Error("自动日记已暂停"); };
      try {
        const target = await this.ports.writer.inspect(day);
        guard();
        if (target.info.hasAuto) {
          this.state.completed[day] = target.info.fingerprint;
          delete this.state.attempts[day];
          this.state.notice = { state: "done", day, path: target.path };
          await this.ports.change();
          continue;
        }
        const material = await this.ports.materials(day, this.excluded);
        for (const jot of target.info.jots) material.push({ id: "jot-" + diaryFingerprint(jot.time + jot.text), source: "jot", text: jot.text });
        if (!material.length) continue;
        const completed = await this.ports.todos(day);
        guard();
        if (!this.ports.model.status().available) throw new Error("模型不可用");
        this.runningDay = day; this.ports.notify();
        const prompt = redactEchoInkLocalSecretsV1(JSON.stringify({ day, materials: material.map(({ text }) => text), completed, examples: this.ports.examples() }));
        const raw = parseModelJson(await this.ports.model.generate(AUTO_DIARY_PROMPT, prompt, controller.signal)) as { summary?: unknown };
        guard();
        if (typeof raw?.summary !== "string" || !raw.summary.trim() || raw.summary.length > 12000) throw new Error("日记格式异常");
        const life = diaryLifeEvidence(raw, material.map(m => m.text).join("\n"));
        const signals: DailySignal[] = [];
        for (const item of material) {
          const mood = life.mood && item.text.includes(life.mood.quote) ? life.mood : undefined;
          const body = life.body.filter(entry => item.text.includes(entry.quote));
          if (mood || body.length) signals.push(...journalSignals([{ id: item.id, date: day, updatedAt: this.ports.now().getTime(), life: { mood, body } }], item.source));
        }
        await this.ports.refresh();
        guard();
        const saved = await this.ports.writer.summary(target, redactEchoInkLocalSecretsV1(raw.summary), guard);
        this.state.completed[day] = saved.fingerprint;
        this.state.signals.push(...signals);
        delete this.state.attempts[day];
        if (!this.state.notice || day >= this.state.notice.day) this.state.notice = { state: "done", day, path: saved.path };
        await this.ports.change();
      } catch {
        if (!valid() || this.ports.model.busy()) return;
        this.state.attempts[day] = { failures: (attempt?.failures ?? 0) + 1, at: this.ports.now().getTime() };
        this.state.notice = { state: "failed", day, message: this.ports.model.status().available ? "自动日记未能保存，请检查日记设置后重试" : "请先配置可用模型" };
        await this.ports.change();
        return;
      } finally { this.controller = undefined; this.runningDay = undefined; }
    }
  }
}
