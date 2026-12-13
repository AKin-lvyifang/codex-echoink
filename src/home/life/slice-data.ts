import type CodexForObsidianPlugin from "../../main";
import type { PersonalMemoryRecord } from "../../harness/memory/personal-memory-contracts";
import { effectiveFinanceBudget } from "../../lifestyle/finance-budget";
import { financeMonthTotals } from "../../lifestyle/finance-monthly";
import { loadKnowledgeLifeCounts, type KnowledgeLifeWork } from "../knowledge-page-data";
import { localTodoDate } from "../todo-completions";
import { workbenchHasPro, workbenchProModuleEnabled } from "../workbench-module-lock";
import type { LifeCopy } from "./controls";

export const LIFE_SLICES = ["finance", "memory", "english-diary", "knowledge-base"] as const;
export type LifeSliceId = (typeof LIFE_SLICES)[number];
export type SliceGate = "ready" | "locked" | "disabled";
export interface SliceSummary {
  value?: string;
  detail?: string;
  ratio?: number;
  state?: "partial" | "unconfigured";
}

export function lifeSliceGate(plugin: CodexForObsidianPlugin, id: LifeSliceId): SliceGate {
  if (id !== "finance" && id !== "english-diary") return "ready";
  if (!workbenchHasPro(plugin)) return "locked";
  return workbenchProModuleEnabled(plugin, id) ? "ready" : "disabled";
}

export function currentMemoryCounts(records: readonly PersonalMemoryRecord[], month: string) {
  const byId = new Map(records.map(record => [record.id, record]));
  const active = records.filter(record => record.status === "current");
  let created: number | null = 0;
  for (const record of active) {
    let original = record;
    const seen = new Set([record.id]);
    while (original.supersedes) {
      const ancestor = byId.get(original.supersedes);
      if (!ancestor || seen.has(ancestor.id)) { created = null; break; }
      seen.add(ancestor.id); original = ancestor;
    }
    if (created === null) break;
    const date = new Date(original.date);
    if (!Number.isFinite(date.getTime())) { created = null; break; }
    if (localTodoDate(date).startsWith(month)) created++;
  }
  return { active: active.length, pinned: active.filter(record => record.pinned).length, created };
}

export async function readLifeSlice(plugin: CodexForObsidianPlugin, id: LifeSliceId, now: Date, t: LifeCopy, work?: KnowledgeLifeWork): Promise<SliceSummary> {
  const month = localTodoDate(now).slice(0, 7);
  switch (id) {
    case "finance": {
      const { finance, store } = plugin.lifestyle;
      const [snapshot, data] = await Promise.all([finance.ledger.readSnapshots({ notify: false }), store.readFresh()]);
      if (finance.ledger.issues().length) return { state: "partial" };
      const [total] = financeMonthTotals(snapshot.map(record => record.entry), [month], localTodoDate(now));
      const budget = effectiveFinanceBudget(data, month)?.totalCents;
      const currency = new Intl.NumberFormat(plugin.settings.settingsLanguage, { style: "currency", currency: "CNY", minimumFractionDigits: 0, maximumFractionDigits: 2 });
      return { value: currency.format(total.spentCents / 100), ...(budget && budget > 0
        ? { detail: currency.format(budget / 100), ratio: total.spentCents / budget }
        : { detail: t("未设预算", "No budget set") }) };
    }
    case "memory": {
      const { records } = await plugin.getEchoInkPersonalMemoryState();
      const { active, pinned, created } = currentMemoryCounts(records, month);
      const fixed = t(`已固定 ${pinned} 条核心画像`, `${pinned} pinned`);
      const detail = !active ? t("暂无长期记忆", "No long-term memories") : created === null ? fixed : `${t(`本月新增 ${created} 条`, `${created} new this month`)} · ${fixed}`;
      return { value: t(`${active} 条`, `${active} memories`), detail };
    }
    case "english-diary": {
      const repository = plugin.englishDiary?.api?.repository;
      if (!repository?.listSavedDiaries) throw new Error("english_diary_unavailable");
      const settings = plugin.settings.englishDiary;
      if (!settings.englishDirectory || !settings.expressionDirectory) return { state: "unconfigured" };
      const [diaries, expressions] = await Promise.allSettled([repository.listSavedDiaries(), repository.listExpressions("", undefined, { readOnly: true })]);
      const known = diaries.status === "fulfilled" && !diaries.value.errors.length;
      const entries = diaries.status === "fulfilled" ? diaries.value.entries.filter(entry => !entry.missingEnglish) : [];
      const incomplete = !known || entries.some(entry => !entry.date);
      if (incomplete && expressions.status === "rejected" && !entries.length) throw new Error("english_diary_partial");
      const count = new Set(entries.filter(entry => entry.date.startsWith(month)).map(entry => entry.id)).size;
      const saved = expressions.status === "fulfilled" ? new Set(expressions.value.map(entry => entry.id)).size : null;
      return { value: incomplete ? undefined : t(`本月 ${count} 篇`, `${count} this month`),
        detail: saved === null ? undefined : t(`累计收藏 ${saved} 条表达`, `${saved} saved expressions`),
        state: incomplete || saved === null ? "partial" : undefined };
    }
    case "knowledge-base": {
      const counts = await loadKnowledgeLifeCounts(plugin, work);
      if (counts.unconfigured) return { state: "unconfigured" };
      if (counts.outputs === null && counts.pending === null && !counts.partial) throw new Error("knowledge_counts_unavailable");
      return { value: counts.outputs === null ? undefined : t(`${counts.outputs} 篇知识成果`, `${counts.outputs} knowledge notes`),
        detail: counts.pending === null ? undefined : t(`${counts.pending} 篇待整理笔记`, `${counts.pending} to organize`),
        state: counts.configurationMissing || counts.partial || counts.outputs === null || counts.pending === null ? "partial" : undefined };
    }
  }
}
