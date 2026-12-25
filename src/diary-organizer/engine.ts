import { CORRECTION_GUIDANCE } from "../home/life/prompts";
import { redactDecisionText } from "../security/local-secrets";
import { diaryLifeEvidence, isDiaryMood, type DiaryMood } from "./life-extraction";
import { CAUSE } from "../core/error-copy";
import { diaryFingerprint, matchDiaryItem, sameCandidate } from "./identity";
import { dedupePrompt, DIARY_ORGANIZER_SYSTEM, extractionPrompt } from "./prompts";
import type { DiaryDedupeInput } from "./prompts";
import { emptyDiaryOrganizerState, readDiaryOrganizerState } from "./state";
import type {
  DiaryActionOptions, DiaryActionResult, DiaryCandidate, DiaryDocumentState,
  DiaryFinanceSnapshot, DiaryItem, DiaryOrganizerOptions, DiaryOrganizerPorts, DiaryOrganizerState, DiaryOrganizerSummary, DiaryTodoSnapshotEntry,
  DiarySource, DiaryWrittenRecord, DiaryWriteInput,
} from "./types";
import { dayDistance, diaryCandidateContext, financeDuplicateCandidates, localDate, validateDiaryExtraction, parseDiaryJson, validDiaryDate, validateDiaryCandidate, type DiaryEntryReview } from "./validation";

export const DIARY_ORGANIZER_DEFAULTS = {
  stableMs: 60 * 60 * 1000,
  retryMs: 6 * 60 * 60 * 1000,
  timeoutMs: 120 * 1000,
  maxPerRun: 5,
  maxDiaryChars: 24000,
} as const;

type Decision = { id: string; decision: "distinct" | "duplicate" | "uncertain"; matchedIds: string[]; reason: string };
/** 智能判断对一条候选的查重结论；matchedIds 是已有记录 id 或本批更早的候选序号（"#n"）。 */
type JudgedDedupe = { decision: "distinct" | "duplicate" | "uncertain"; matchedIds: string[]; reason: string };
interface DiaryJudgment { review: Map<number, DiaryEntryReview>; dedupe: Map<number, JudgedDedupe> | null }
const TODO_SAME = 0.8, TODO_MAYBE = 0.5;
const yuan = (cents: number) => (cents / 100).toFixed(2).replace(/\.00$/u, "");

export class DiaryOrganizerEngine {
  private state: DiaryOrganizerState = emptyDiaryOrganizerState();
  private initialization: Promise<void> | null = null;
  private initialized = false;
  private queue: Promise<unknown> = Promise.resolve();
  private active = false;
  private disposed = false;
  private controller: AbortController | null = null;
  private readonly options: { [K in keyof typeof DIARY_ORGANIZER_DEFAULTS]: number };

  constructor(private readonly ports: DiaryOrganizerPorts, options: DiaryOrganizerOptions = {}) {
    this.options = { ...DIARY_ORGANIZER_DEFAULTS, ...options };
  }

  get running(): boolean { return this.active; }
  get enabled(): boolean { return !this.disposed && this.ports.isEnabled(); }
  get mayHaveHistory(): boolean { return !this.initialized || this.state.enabledAt !== null || this.state.documents.length > 0; }

  async initialize(): Promise<void> {
    this.initialization ??= this.ports.loadState().then(raw => { this.state = readDiaryOrganizerState(raw); this.initialized = true; });
    await this.initialization;
  }

  /** Freeze the first enable date immediately, without scanning or invoking a model. */
  enable(): Promise<void> {
    return this.exclusive(async () => { await this.anchor(); });
  }

  private async anchor(): Promise<void> {
    if (this.state.enabledAt !== null) return;
    this.state.enabledAt = this.now();
    const start = new Date(this.now());
    start.setDate(start.getDate() - 7);
    this.state.startDate = localDate(start.getTime());
    await this.save();
  }

  dispose(): void {
    this.disposed = true;
    this.controller?.abort();
  }

  getState(): DiaryOrganizerState { return structuredClone(this.state); }

  getLifeEvidence(since: string, until: string) {
    return this.state.documents.flatMap(doc => doc.life && doc.date >= since && doc.date <= until
      ? [{ id: doc.id, path: doc.path, date: doc.date, updatedAt: doc.lifeUpdatedAt ?? doc.lastAttemptAt ?? doc.firstSeenAt, life: structuredClone(doc.life) }] : []);
  }

  correctMood(id: string, kind: DiaryMood): Promise<void> {
    return this.exclusive(async () => {
      const doc = this.state.documents.find(value => value.id === id);
      const previous = doc?.life;
      if (!this.ports.isEnabled() || !doc || !previous?.mood || !isDiaryMood(kind)) throw new Error("情绪记录已不可用。");
      doc.life = { ...previous, mood: { ...previous.mood, kind, corrected: true } };
      const previousTime = doc.lifeUpdatedAt;
      doc.lifeUpdatedAt = this.now();
      try { await this.save(); } catch (error) { doc.life = previous; doc.lifeUpdatedAt = previousTime; throw error; }
    });
  }

  getSummary(): DiaryOrganizerSummary {
    const items = structuredClone(this.state.items);
    return {
      writtenTodos: items.filter(item => item.status === "written" && item.candidate.type === "todo").length,
      writtenFinance: items.filter(item => item.status === "written" && item.candidate.type === "finance").length,
      review: items.filter(item => item.status === "review").length,
      pendingFinance: this.state.documents.filter(doc => doc.financePending).length,
      items,
    };
  }

  private now(): number { return this.ports.now?.() ?? Date.now(); }
  private id(): string { return this.ports.createId?.() ?? window.crypto?.randomUUID?.() ?? `diary-${this.now().toString(36)}-${Math.random().toString(36).slice(2)}`; }

  private async save(): Promise<void> {
    await this.ports.saveState(structuredClone(this.state));
    this.ports.onChange?.();
  }

  private exclusive<T>(work: () => Promise<T>): Promise<T> {
    const operation = this.queue.then(async () => {
      await this.initialize();
      if (this.disposed) throw new Error("日记整理已停止。");
      this.active = true;
      try { return await work(); } finally { this.active = false; }
    });
    this.queue = operation.catch(() => undefined);
    return operation;
  }

  /** Preserve document and extraction IDs on the host's Vault rename event. */
  renameDiary(oldPath: string, newPath: string): Promise<void> {
    return this.exclusive(async () => {
      const document = this.state.documents.find(doc => doc.path === oldPath);
      if (document) { document.path = newPath; await this.save(); }
    });
  }

  runOnce(): Promise<DiaryOrganizerSummary> {
    return this.exclusive(async () => {
      if (!this.ports.isEnabled() || this.ports.isBusy()) return this.getSummary();
      await this.anchor();
      await this.recoverWrites();
      const sources = (await this.ports.listDiaries()).filter(source => validDiaryDate(source.date)
        && source.date >= (this.state.startDate || "") && source.date <= localDate(this.now()))
        .sort((a, b) => a.date.localeCompare(b.date) || a.path.localeCompare(b.path));
      const availablePaths = new Set(sources.map(source => source.path));
      const ready: Array<{ doc: DiaryDocumentState; content: string }> = [];
      const limit = Math.max(0, Math.trunc(this.options.maxPerRun));
      for (const source of sources) {
        const content = await this.ports.readDiary(source.path);
        if (content === null) continue;
        const fingerprint = diaryFingerprint(content);
        const doc = this.observe(source, fingerprint, availablePaths);
        if (doc.observations < 2 || this.now() - doc.stableSince < this.options.stableMs) continue;
        if (doc.lastFailureAt !== undefined && this.now() - doc.lastFailureAt < this.options.retryMs) continue;
        if (doc.processedFingerprint === fingerprint && !(doc.financePending && this.ports.hasFinanceAccess())) continue;
        if (ready.length < limit) ready.push({ doc, content });
      }
      await this.save();
      for (const { doc, content } of ready) {
        if (!this.ports.isEnabled() || this.ports.isBusy() || this.disposed) break;
        try {
          await this.processDocument(doc, content);
        } catch (error) {
          doc.lastFailureAt = this.now();
          this.ports.log?.("日记整理暂未完成，六小时后重试", error);
          await this.save();
        }
      }
      return this.getSummary();
    });
  }

  private observe(source: DiarySource, fingerprint: string, availablePaths: Set<string>): DiaryDocumentState {
    let doc = this.state.documents.find(value => value.path === source.path
      || (!!source.identity && value.identity === source.identity));
    // A moved, unchanged file can be recognized even when the host missed a rename event.
    if (!doc) {
      const renamed = this.state.documents.filter(value => !availablePaths.has(value.path) && value.fingerprint === fingerprint);
      if (renamed.length === 1) doc = renamed[0];
    }
    if (!doc) {
      doc = { id: this.id(), path: source.path, identity: source.identity, date: source.date, fingerprint,
        stableSince: this.now(), firstSeenAt: this.now(), observations: 1, financePending: !this.ports.hasFinanceAccess() };
      this.state.documents.push(doc);
    } else {
      doc.path = source.path;
      doc.identity = source.identity ?? doc.identity;
      doc.date = source.date;
      doc.observations++;
      if (doc.fingerprint !== fingerprint) {
        doc.fingerprint = fingerprint;
        doc.stableSince = this.now();
        doc.lastFailureAt = undefined;
      }
      // A future/just-modified mtime never makes a newly observed file prematurely eligible.
      if (Number.isFinite(source.mtime) && source.mtime > doc.stableSince) doc.stableSince = Math.min(source.mtime, this.now());
    }
    return doc;
  }

  private async model(purpose: "extract" | "dedupe", prompt: string): Promise<string> {
    if (!this.ports.isEnabled() || this.ports.isBusy() || this.disposed) throw new Error("模型正在处理其他任务，日记整理已暂停。请稍后重试。");
    const controller = new AbortController();
    this.controller = controller;
    let timer: number | undefined;
    try {
      return await Promise.race([
        this.ports.generateText({ purpose, system: DIARY_ORGANIZER_SYSTEM, prompt, signal: controller.signal }),
        new Promise<never>((_, reject) => {
          timer = window.setTimeout(() => { controller.abort(); reject(new Error(CAUSE.providerTimeout[0])); }, this.options.timeoutMs);
          controller.signal.addEventListener("abort", () => reject(new Error("日记整理已取消。")), { once: true });
        }),
      ]);
    } finally {
      if (timer !== undefined) window.clearTimeout(timer);
      this.controller = null;
    }
  }

  private async processDocument(doc: DiaryDocumentState, content: string): Promise<void> {
    doc.lastAttemptAt = this.now();
    await this.save();
    const financeEnabled = this.ports.hasFinanceAccess();
    const finance = financeEnabled ? await this.ports.readFinanceSnapshot() : { entries: [], categories: [] };
    const todos = await this.ports.readTodoSnapshot();
    doc.truncated = content.length > this.options.maxDiaryChars;
    const modelContent = content.slice(0, this.options.maxDiaryChars);
    const examples = this.ports.correctionExamples?.().slice(-20) ?? [];
    const guidance = examples.length ? CORRECTION_GUIDANCE + JSON.stringify(examples) + "\n" : "";
    const response = parseDiaryJson(await this.model("extract", guidance + extractionPrompt({ content: modelContent, date: doc.date, truncated: doc.truncated, financeEnabled, finance })));
    const life = diaryLifeEvidence(response, modelContent);
    const extraction = validateDiaryExtraction(response);
    const candidates = extraction.candidates.filter(candidate => financeEnabled || candidate.type === "todo");
    if (!await this.sourceUnchanged(doc, content)) return;

    const judgment = await this.judgeDiary(candidates, content, finance, todos, doc.date);
    const existing = this.state.items.filter(item => item.documentId === doc.id);
    const used = new Set<string>();
    const current: DiaryItem[] = [];
    const candidateIndex = new Map<DiaryItem, number>();
    for (const [index, candidate] of candidates.entries()) {
      const match = matchDiaryItem(candidate, existing, used);
      let item = match.item;
      if (item) {
        used.add(item.id);
        if (item.status === "ignored" || item.status === "undone") continue;
        const changed = !sameCandidate(item.candidate, candidate);
        if (changed) {
          item.previousCandidate = structuredClone(item.candidate);
          item.candidate = structuredClone(candidate);
          item.revision++;
          item.reviewedDistinct = undefined;
          item.confirmation = undefined;
          if (item.written) {
            item.status = "review";
            item.reasons = ["原日记中的已写入内容发生变化，请核对后更新原记录"];
          } else {
            item.status = "pending";
            item.reasons = [];
          }
        }
        item.sourceFingerprint = doc.fingerprint;
        item.updatedAt = this.now();
        if (item.written || item.status === "review" && !changed) continue;
      } else {
        item = { id: this.id(), documentId: doc.id, candidate: structuredClone(candidate), status: "pending", reasons: [], revision: 1,
          createdAt: this.now(), updatedAt: this.now(), sourceFingerprint: doc.fingerprint };
        if (match.ambiguous) { item.status = "review"; item.reasons = ["无法唯一对应原有条目，请核对身份"]; }
        this.state.items.push(item);
        used.add(item.id);
      }
      const validation = validateDiaryCandidate(candidate, content, finance, judgment?.review.get(index));
      item.reasons = [...new Set([...item.reasons, ...validation.reasons])];
      candidateIndex.set(item, index);
      if (validation.ignore) item.status = "ignored";
      else if (item.reasons.length) item.status = "review";
      else current.push(item);
    }
    // Never delete/replace a written record because its source sentence disappeared.
    if (!doc.truncated && !extraction.incomplete) for (const item of existing) {
      const quote = typeof item.candidate.quote === "string" ? item.candidate.quote.trim() : "";
      if (!used.has(item.id) && item.written && item.status !== "undone" && item.status !== "ignored"
        && quote && !content.includes(quote) && (financeEnabled || item.candidate.type !== "finance")) {
        item.status = "review";
        item.reasons = ["原日记已找不到这条已写入内容，现有记录保持不变"];
        item.sourceFingerprint = doc.fingerprint;
        item.revision++;
      }
    }

    const dedupeInputs: DiaryDedupeInput[] = current.map(item => ({ id: item.id, candidate: item.candidate,
      financeMatches: item.candidate.type === "finance" ? financeDuplicateCandidates(item.candidate, finance.entries) : [],
      todoMatches: item.candidate.type === "todo" ? todos : [] }));
    // Every Todo receives the complete eligible snapshot, so paraphrased tasks are
    // compared semantically instead of being lost to a text-similarity prefilter.
    if (judgment?.dedupe) this.applyJudgedDedupe(judgment.dedupe, current, candidateIndex, dedupeInputs);
    else if (dedupeInputs.some(input => input.financeMatches.length || input.todoMatches.length)
      || current.length > new Set(current.map(item => item.candidate.type)).size) {
      await this.applyDedupe(modelContent, dedupeInputs, current);
    }
    await this.save();
    if (!await this.sourceUnchanged(doc, content)) return;
    for (const item of current) {
      if (item.status !== "pending") continue;
      if (!await this.sourceUnchanged(doc, content)) return;
      if (item.candidate.type === "finance") {
        // The batch review already confirmed these are separate events. Bind the
        // earlier writes' actual revisions before the ledger checks again.
        const financeCandidate = item.candidate;
        const earlier = current.filter(other => other !== item && other.status === "written" && other.written && other.candidate.type === "finance"
          && other.candidate.kind === financeCandidate.kind && other.candidate.currency === financeCandidate.currency
          && other.candidate.amountCents === financeCandidate.amountCents);
        item.reviewedDistinct = [...item.reviewedDistinct ?? [], ...earlier.map(other => ({ id: other.written!.id, version: other.written!.version }))];
      }
      await this.writeItem(item, doc);
    }
    if (!await this.sourceUnchanged(doc, content)) return;
    if (doc.life?.mood?.corrected) life.mood = doc.life.mood;
    doc.life = life;
    doc.lifeUpdatedAt = this.now();
    doc.financePending = !financeEnabled;
    if (extraction.incomplete) {
      // Keep successful writes and review entries. Unreadable candidates retry
      // through the same persisted backoff as other incomplete extraction results.
      if (doc.processedFingerprint === doc.fingerprint) doc.processedFingerprint = undefined;
      doc.lastFailureAt = this.now();
    } else {
      doc.processedFingerprint = doc.fingerprint;
      doc.lastFailureAt = undefined;
    }
    await this.save();
  }

  /**
   * 智能判断：一次请求同时问收支查重、待办查重和自动入账复查（服务器扣 1 次）。
   * 查重的题目超过接口上限（每类 20）时整篇查重仍交给模型；任何失败返回 null。
   */
  private async judgeDiary(candidates: readonly DiaryCandidate[], content: string, finance: DiaryFinanceSnapshot, todos: readonly DiaryTodoSnapshotEntry[], diaryDate: string): Promise<DiaryJudgment | null> {
    if (!this.ports.decideDiary || !candidates.length) return null;
    const entries: { id: string; text: string; date: string; candidate: string }[] = [];
    const expenses: { id: string; text: string; existing: string; date: string; candidate: string }[] = [], todoPairs: { id: string; a: string; b: string }[] = [];
    const pairOwner = new Map<string, { index: number; match: string }>();
    const safeContent = redactDecisionText(content, true);
    for (const [index, candidate] of candidates.entries()) {
      if (candidate.type === "finance") {
        if (!Number.isSafeInteger(candidate.amountCents) || candidate.amountCents <= 0 || !validDiaryDate(candidate.date) || typeof candidate.merchant !== "string") continue;
        // Mask before selecting the surrounding 100 characters, even when the
        // quotation starts inside a credential. Local validation keeps the raw diary.
        const position = content.indexOf(candidate.quote);
        const quote = position < 0 ? redactDecisionText(candidate.quote) : safeContent.slice(position, position + candidate.quote.length);
        const context = diaryCandidateContext({ ...candidate, quote }, safeContent) || quote;
        // 日记日期和抽出的这笔一起给，判断模型才能对上“昨晚打车 35”和已有的“11-07 23:40”。
        const facts = { date: diaryDate, candidate: `${candidate.merchant} ${yuan(candidate.amountCents)} 元 · ${candidate.date}` };
        if (entries.length < 20) entries.push({ id: `e${index}`, text: context, ...facts });
        for (const match of financeDuplicateCandidates(candidate, finance.entries)) {
          const id = `x${expenses.length}`;
          pairOwner.set(id, { index, match: match.id });
          expenses.push({ id, text: context, ...facts, existing: `${match.merchant} ${yuan(match.amountCents)} 元 · ${match.date}${match.description ? ` · ${match.description}` : ""}${match.source ? ` · ${match.source}` : ""}` });
        }
        for (const [earlierIndex, earlier] of candidates.slice(0, index).entries()) {
          if (earlier.type !== "finance" || earlier.kind !== candidate.kind || earlier.currency !== candidate.currency || earlier.amountCents !== candidate.amountCents
            || !validDiaryDate(earlier.date) || !validDiaryDate(candidate.date) || dayDistance(earlier.date, candidate.date) > 2) continue;
          const id = `x${expenses.length}`;
          pairOwner.set(id, { index, match: `#${earlierIndex}` });
          expenses.push({ id, text: context, ...facts, existing: `${earlier.merchant} ${yuan(earlier.amountCents)} 元 · ${earlier.date} · ${earlier.quote}` });
        }
      } else {
        if (typeof candidate.text !== "string" || !candidate.text.trim()) continue;
        for (const todo of todos) {
          const id = `t${todoPairs.length}`;
          pairOwner.set(id, { index, match: todo.id });
          todoPairs.push({ id, a: candidate.text, b: todo.text });
        }
        for (const [earlierIndex, earlier] of candidates.slice(0, index).entries()) {
          if (earlier.type !== "todo" || typeof earlier.text !== "string" || !earlier.text.trim()) continue;
          const id = `t${todoPairs.length}`;
          pairOwner.set(id, { index, match: `#${earlierIndex}` });
          todoPairs.push({ id, a: candidate.text, b: earlier.text });
        }
      }
    }
    const dedupeFits = expenses.length <= 20 && todoPairs.length <= 20;
    const request = { entries, ...(dedupeFits ? { expenses, todos: todoPairs } : {}) };
    if (!entries.length && !(dedupeFits && (expenses.length || todoPairs.length))) return null;
    const result = await this.ports.decideDiary(request).catch(() => null);
    if (!result) return null;
    const review = new Map<number, DiaryEntryReview>();
    for (const entry of result.entries) {
      const index = Number(entry.id.slice(1));
      if (entries.some(item => item.id === entry.id)) review.set(index, { self: entry.self, happened: entry.happened, amountClear: entry.amountClear });
    }
    if (!dedupeFits) return { review, dedupe: null };
    const dedupe = new Map<number, JudgedDedupe>();
    const answered = new Set([...result.expenses.map(item => item.id), ...result.todos.map(item => item.id)]);
    if ([...expenses, ...todoPairs].some(pair => !answered.has(pair.id))) return { review, dedupe: null };
    const verdict = (index: number, next: JudgedDedupe["decision"], match: string, reason: string) => {
      const previous = dedupe.get(index) ?? { decision: "distinct" as const, matchedIds: [], reason: "" };
      const rank = { distinct: 0, uncertain: 1, duplicate: 2 } as const;
      if (next !== "distinct") previous.matchedIds = [...new Set([...previous.matchedIds, match])];
      if (rank[next] > rank[previous.decision]) { previous.decision = next; previous.reason = reason; }
      dedupe.set(index, previous);
    };
    for (const item of result.expenses) {
      const owner = pairOwner.get(item.id)!, pair = expenses.find(value => value.id === item.id)!;
      verdict(owner.index, item.verdict, owner.match, `可能与「${pair.existing}」重复`);
    }
    for (const item of result.todos) {
      const owner = pairOwner.get(item.id)!, pair = todoPairs.find(value => value.id === item.id)!;
      verdict(owner.index, item.same >= TODO_SAME ? "duplicate" : item.same >= TODO_MAYBE ? "uncertain" : "distinct", owner.match, `可能与「${pair.b}」重复`);
    }
    return { review, dedupe };
  }

  private applyJudgedDedupe(dedupe: Map<number, JudgedDedupe>, items: DiaryItem[], candidateIndex: Map<DiaryItem, number>, inputs: DiaryDedupeInput[]): void {
    const itemByIndex = new Map([...candidateIndex].map(([item, index]) => [index, item]));
    for (const item of items) {
      const input = inputs.find(value => value.id === item.id)!;
      const judged = dedupe.get(candidateIndex.get(item)!);
      if (!judged || judged.decision === "distinct") {
        item.reviewedDistinct = input.financeMatches.map(value => ({ id: value.id, version: value.version }));
        continue;
      }
      // "#n" → the earlier candidate's item id in this batch.
      item.duplicateRecordIds = judged.matchedIds.map(id => id.startsWith("#") ? itemByIndex.get(Number(id.slice(1)))?.id ?? id : id);
      if (judged.decision === "duplicate") { item.status = "ignored"; item.reasons = ["已存在同一条记录", judged.reason]; }
      else { item.status = "review"; item.reasons = ["可能与已有记录重复", judged.reason]; }
    }
    for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
      const a = items[i]; const b = items[j];
      if (a.status === "pending" && b.status === "pending" && sameCandidate(a.candidate, b.candidate)) {
        b.status = "review"; b.reasons = ["本批次存在相同候选，请核对是否同一条"];
      }
    }
  }

  private async applyDedupe(content: string, inputs: DiaryDedupeInput[], items: DiaryItem[]): Promise<void> {
    const raw = parseDiaryJson(await this.model("dedupe", dedupePrompt(content, inputs)));
    const decisions = raw && typeof raw === "object" && Array.isArray((raw as { decisions?: unknown }).decisions)
      ? (raw as { decisions: Decision[] }).decisions : [];
    for (const item of items) {
      const input = inputs.find(value => value.id === item.id)!;
      const matches = decisions.filter(value => value && value.id === item.id);
      const decision = matches.length === 1 ? matches[0] : undefined;
      const allowed = new Set([...input.financeMatches.map(value => value.id), ...input.todoMatches.map(value => value.id), ...items.filter(value => value.id !== item.id).map(value => value.id)]);
      if (!decision || !["distinct", "duplicate", "uncertain"].includes(decision.decision)
        || !Array.isArray(decision.matchedIds) || decision.matchedIds.some(id => !allowed.has(id))) {
        item.status = "review"; item.reasons = ["查重结果不完整，需要你核对"]; continue;
      }
      item.duplicateRecordIds = decision.matchedIds;
      if (decision.decision === "duplicate" && decision.matchedIds.length) {
        item.status = "ignored"; item.reasons = ["已存在同一条记录", decision.reason || "模型确认重复"];
      } else if (decision.decision !== "distinct") {
        item.status = "review"; item.reasons = ["可能与已有记录重复", decision.reason || "无法确定是否同一笔"];
      } else {
        item.reviewedDistinct = input.financeMatches.map(value => ({ id: value.id, version: value.version }));
      }
    }
    // Identical extracted events are never allowed to become two automatic writes,
    // even if the second model contradicts its own instructions.
    for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
      const a = items[i]; const b = items[j];
      if (a.status === "pending" && b.status === "pending" && sameCandidate(a.candidate, b.candidate)) {
        b.status = "review"; b.reasons = ["本批次存在相同候选，请核对是否同一条"];
      }
    }
  }

  private async sourceUnchanged(doc: DiaryDocumentState, expected: string): Promise<boolean> {
    if (!this.ports.isEnabled() || this.disposed) return false;
    const latest = await this.ports.readDiary(doc.path);
    if (latest === expected) return true;
    if (latest !== null) doc.fingerprint = diaryFingerprint(latest);
    doc.stableSince = this.now();
    doc.processedFingerprint = undefined;
    await this.save();
    return false;
  }

  private async find(item: DiaryItem): Promise<DiaryWrittenRecord | null> {
    return item.candidate.type === "finance"
      ? this.ports.findFinance(item.id, item.written?.id) : this.ports.findTodo(item.id, item.written?.id);
  }

  private input(item: DiaryItem, doc: DiaryDocumentState): DiaryWriteInput<DiaryCandidate> {
    return { extractionId: item.id, diaryPath: doc.path, diaryDate: doc.date, sourceFingerprint: doc.fingerprint,
      candidate: structuredClone(item.candidate), reviewedDistinct: item.reviewedDistinct };
  }

  private async writeItem(item: DiaryItem, doc: DiaryDocumentState, updating = false): Promise<void> {
    if (!this.ports.isEnabled() || (item.candidate.type === "finance" && !this.ports.hasFinanceAccess())) return;
    const source = await this.ports.readDiary(doc.path);
    if (source === null || diaryFingerprint(source) !== item.sourceFingerprint) throw new Error("原日记已变化，本条未写入。请重新整理该日记。");
    if (!updating) {
      const found = await this.find(item);
      if (found) { item.written = found; item.writtenAt ??= item.updatedAt; item.status = "written"; item.writeIntent = false; await this.save(); return; }
    }
    item.writeIntent = true;
    await this.save();
    let receipt: DiaryWrittenRecord;
    if (item.candidate.type === "finance") {
      const input = this.input(item, doc) as DiaryWriteInput<typeof item.candidate>;
      if (updating && item.written) {
        if (!this.ports.updateFinance) throw new Error("当前账本无法更新原记录。请在账本中手动修改。");
        receipt = await this.ports.updateFinance(item.written.id, item.written.version, input);
      } else receipt = await this.ports.writeFinance(input);
    } else {
      const input = this.input(item, doc) as DiaryWriteInput<typeof item.candidate>;
      if (updating && item.written) {
        if (!this.ports.updateTodo) throw new Error("当前待办无法更新原记录。请在待办中手动修改。");
        receipt = await this.ports.updateTodo(item.written.id, item.written.version, input);
      } else receipt = await this.ports.writeTodo(input);
    }
    item.written = receipt;
    const verified = await this.find(item);
    if (!verified || verified.id !== receipt.id || verified.version !== receipt.version) {
      item.status = "review"; item.reasons = ["写后核对未通过，请检查实际记录"];
    } else { item.status = "written"; item.writtenAt = this.now(); item.reasons = []; item.previousCandidate = undefined; }
    item.writeIntent = false;
    item.updatedAt = this.now();
    item.revision++;
    await this.save();
  }

  private async recoverWrites(): Promise<void> {
    let changed = false;
    for (const item of this.state.items) {
      if (item.undoIntent) {
        const current = await this.find(item);
        if (!current) { item.status = "undone"; item.reasons = []; }
        else { item.status = "review"; item.reasons = ["撤销未完成，请核对后再试"]; }
        item.undoIntent = false; item.revision++; changed = true;
      } else if (item.writeIntent) {
        const current = await this.find(item);
        if (item.written) {
          item.status = "review"; item.reasons = ["上次更新中断，请核对原记录后确认"];
        } else if (current) {
          item.written = current; item.writtenAt ??= item.updatedAt; item.status = "written"; item.reasons = [];
        } else item.status = "pending";
        item.writeIntent = false; item.revision++; changed = true;
      } else if (item.status === "written") {
        const current = await this.find(item);
        if (!current) {
          // A user deletion is respected and must never be resurrected.
          item.status = "undone"; item.reasons = ["目标记录已删除"]; item.revision++; changed = true;
        } else if (current.version !== item.written?.version) {
          // Keep the AI receipt so undo can explain that the record was edited.
          // It remains a written record until the user explicitly requests an action.
        }
      }
    }
    if (changed) await this.save();
  }

  confirm(id: string, options: DiaryActionOptions = {}): Promise<DiaryActionResult> {
    return this.exclusive(async () => {
      const item = this.state.items.find(value => value.id === id);
      if (!item) return { status: "blocked", reason: "该条目已删除。请刷新列表后重试。" };
      if (!this.ports.isEnabled()) return { status: "blocked", reason: "日记自动整理未开启。请先开启后重试。", item: structuredClone(item) };
      if (item.status === "ignored" || item.status === "undone") return { status: "blocked", reason: "该条目已忽略或撤销，无需再次处理。", item: structuredClone(item) };
      if (options.expectedRevision !== undefined && options.expectedRevision !== item.revision
        && options.acknowledgedRevision !== item.revision) return this.changed(item, ["条目已变化，请核对最新内容"]);
      const doc = this.state.documents.find(value => value.id === item.documentId)!;
      const content = await this.ports.readDiary(doc.path);
      if (content === null || diaryFingerprint(content) !== item.sourceFingerprint) return this.changed(item, ["原日记已变化，等待重新整理后再确认"]);
      if (options.candidate && !sameCandidate(options.candidate, item.candidate)) {
        if (options.candidate.type !== item.candidate.type) return { status: "blocked", reason: "无法更改条目类型。请保持原类型后重新提交。", item: structuredClone(item) };
        item.candidate = structuredClone(options.candidate);
        item.revision++;
      }
      if (item.candidate.type === "finance" && !this.ports.hasFinanceAccess()) return { status: "blocked", reason: CAUSE.proRequired[0], item: structuredClone(item) };
      const finance = item.candidate.type === "finance" ? await this.ports.readFinanceSnapshot() : { entries: [], categories: [] };
      const validation = validateDiaryCandidate(item.candidate, content, finance);
      const hardReasons = validation.reasons.filter(reason => ["原文引用未通过核对", "金额必须是正整数分", "收支日期无效", "币种无效", "交易对象不明确", "分类未对应到已启用分类", "待办内容为空", "待办日期无效", "收支类型无效", "金额与原文不一致"].includes(reason));
      if (hardReasons.length || validation.ignore) return { status: "blocked", reason: [...hardReasons, ...(validation.ignore ? ["该内容不是可确认的本人已发生收支"] : [])].join("；"), item: structuredClone(item) };
      if (item.written) {
        const current = await this.find(item);
        if (!current) return { status: "blocked", reason: "原记录已删除，该条目不会重新记入。", item: structuredClone(item) };
        if (current.version !== item.written.version) {
          if (options.acknowledgedRevision !== item.revision || item.confirmation?.action !== "confirm" || item.confirmation.recordVersion !== current.version) {
            item.revision++;
            item.reasons = ["实际记录已被编辑", current.summary];
            item.confirmation = { action: "confirm", revision: item.revision, recordVersion: current.version };
            await this.save();
            return this.changed(item, item.reasons, current);
          }
          item.written = current;
        }
        if (!item.previousCandidate && item.status === "written") return { status: "done", item: structuredClone(item) };
      }
      if (item.candidate.type === "finance") {
        const matches = financeDuplicateCandidates(item.candidate, finance.entries).filter(entry => entry.id !== item.written?.id);
        const known = new Map((item.reviewedDistinct || []).map(entry => [entry.id, entry.version]));
        if (matches.some(entry => known.get(entry.id) !== entry.version)) {
          if (options.acknowledgedRevision !== item.revision) {
            item.reviewedDistinct = matches.map(entry => ({ id: entry.id, version: entry.version }));
            item.revision++;
            item.reasons = ["存在同金额、相近日期的账目，请确认是独立一笔", ...matches.map(entry => `${entry.date} ${entry.merchant} ${entry.amountCents / 100} ${entry.currency}`)];
            await this.save();
            return this.changed(item, item.reasons);
          }
          item.reviewedDistinct = matches.map(entry => ({ id: entry.id, version: entry.version }));
        }
      }
      try {
        await this.writeItem(item, doc, !!item.written);
      } catch (error) {
        item.status = "review";
        item.reasons = [error instanceof Error ? error.message : "写入未完成，请核对后再试"];
        await this.save();
        return { status: "blocked", reason: item.reasons[0], item: structuredClone(item) };
      }
      return item.status === "written" ? { status: "done", item: structuredClone(item) }
        : { status: "blocked", reason: item.reasons.join("；"), item: structuredClone(item) };
    });
  }

  ignore(id: string): Promise<DiaryActionResult> {
    return this.exclusive(async () => {
      const item = this.state.items.find(value => value.id === id);
      if (!item) return { status: "blocked", reason: "该条目已删除。请刷新列表后重试。" };
      item.status = "ignored"; item.reasons = ["你已忽略该条"]; item.revision++; item.updatedAt = this.now();
      await this.save();
      return { status: "done", item: structuredClone(item) };
    });
  }

  undo(id: string, options: DiaryActionOptions = {}): Promise<DiaryActionResult> {
    return this.exclusive(async () => {
      const item = this.state.items.find(value => value.id === id);
      if (!item || !item.written) return { status: "blocked", reason: "该条目没有可撤销的写入。" };
      if (options.expectedRevision !== undefined && options.expectedRevision !== item.revision
        && options.acknowledgedRevision !== item.revision) return this.changed(item, ["条目已变化，请核对最新内容"]);
      const current = await this.find(item);
      if (!current) {
        item.status = "undone"; item.undoIntent = false; item.revision++;
        await this.save();
        return { status: "done", item: structuredClone(item) };
      }
      if (current.version !== item.written.version && (options.acknowledgedRevision !== item.revision || item.confirmation?.action !== "undo" || item.confirmation.recordVersion !== current.version)) {
        item.revision++;
        item.reasons = ["写入后记录已被编辑、勾选或关联账单", `写入时：${item.written.summary}`, `当前：${current.summary}`];
        item.confirmation = { action: "undo", revision: item.revision, recordVersion: current.version };
        await this.save();
        return this.changed(item, item.reasons, current);
      }
      item.undoIntent = true;
      await this.save();
      const result = item.candidate.type === "finance"
        ? await this.ports.undoFinance(current.id, current.version) : await this.ports.undoTodo(current.id, current.version);
      if (!result.deleted || await this.find(item)) {
        item.undoIntent = false; item.revision++;
        item.reasons = ["记录在撤销前发生变化，请重新核对"];
        await this.save();
        return this.changed(item, item.reasons, result.current);
      }
      item.undoIntent = false; item.status = "undone"; item.reasons = []; item.revision++; item.updatedAt = this.now();
      await this.save();
      return { status: "done", item: structuredClone(item) };
    });
  }

  private changed(item: DiaryItem, changes: string[], current?: DiaryWrittenRecord): DiaryActionResult {
    return { status: "needs_confirmation", item: structuredClone(item), changes, ...(current ? { current } : {}) };
  }
}
