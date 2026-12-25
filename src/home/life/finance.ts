import { effectiveFinanceBudget } from "../../lifestyle/finance-budget";
import { effectiveFinanceEntries } from "../../lifestyle/finance-domain";
import { financeMonthFacts } from "../../lifestyle/finance-monthly";
import type { FinanceEntry, LifestyleData } from "../../lifestyle/store-core";
import type { LifeFinanceSummary } from "./contracts";

export function lifeFinanceSummary(entries: readonly FinanceEntry[], data: Pick<LifestyleData, "budgets" | "financeDefaultBudget">,
  today: string): LifeFinanceSummary | null {
  const usable = effectiveFinanceEntries(entries, "", today);
  let month = "", todayCount = 0;
  for (const entry of usable) {
    if (entry.kind !== "expense" && entry.kind !== "refund" && entry.kind !== "income") continue;
    if (entry.date.slice(0, 7) > month) month = entry.date.slice(0, 7);
    if (entry.kind === "expense" && entry.date.slice(0, 10) === today) todayCount++;
  }
  if (!month) return null;
  const budget = effectiveFinanceBudget(data, month);
  const facts = financeMonthFacts(usable, month, [], budget, [], today);
  const months = facts.recent.map(item => ({ month: item.month, cents: item.spentCents }));
  return {
    mode: todayCount ? "today" : month === today.slice(0, 7) ? "month" : "latest", month,
    amountCents: todayCount ? facts.days.find(day => day.date === today)!.cents : facts.spentCents,
    expenseCount: todayCount || facts.expenseCount, monthSpentCents: facts.spentCents,
    budgetCents: budget?.totalCents ?? null, budgetRatio: budget && budget.totalCents > 0 ? facts.spentCents / budget.totalCents : null,
    categories: facts.categories.filter(category => category.cents > 0).map(({ name, cents, share }) => ({ name, cents, share })),
    months, previousFiveAverageCents: Math.round(months.slice(0, 5).reduce((total, item) => total + item.cents, 0) / 5)
  };
}
