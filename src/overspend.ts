/*
 * The overspend warning (Ikmat Samal).
 *
 * The budgets screen already shows a category that passed its limit after the
 * fact. The instructor's new ask is different: warn the person before the
 * money lands. Every place a movement is written from - the transaction form,
 * the one-line draft and the bank import preview - asks this module the same
 * question: given the ledger as it stands, would this expense push its
 * category past the monthly limit?
 *
 * The answer is a warning, never a block. A family may legitimately decide to
 * exceed a limit; refusing the write would turn a planning tool into a wall.
 * The rule that keeps the number honest:
 *   - only expenses warn, income never does,
 *   - only a category with a limit for that movement's period warns,
 *   - editing a movement excludes the old row, so fixing a typo to a smaller
 *     amount clears the warning instead of counting the row twice,
 *   - the boundary is strict: spending exactly up to the limit is not overspent.
 */
import type { DB, TxType } from "./types";
import { periodOf } from "./types";

export interface OverspendDraft {
  type: TxType;
  amount: number;
  date: string;
  categoryId: string;
}

export interface OverspendWarning {
  categoryId: string;
  categoryName: string;
  period: string;
  limit: number;
  usedBefore: number;
  usedAfter: number;
  overBy: number;
}

/** A short draft or a real transaction: the same rule reads both. */
export function overspendWarning(
  db: DB,
  draft: OverspendDraft,
  ignoreTransactionId = "",
): OverspendWarning | null {
  if (draft.type !== "expense") return null;
  if (!(draft.amount > 0) || !draft.categoryId || !draft.date) return null;
  const period = periodOf(draft.date);
  const budget = db.budgets.find((b) => b.categoryId === draft.categoryId && b.period === period);
  if (!budget || !(budget.limitAmount > 0)) return null;

  let usedBefore = 0;
  for (const t of db.transactions) {
    if (t.id === ignoreTransactionId) continue;
    if (t.type !== "expense" || t.categoryId !== draft.categoryId) continue;
    if (periodOf(t.date) !== period) continue;
    usedBefore += t.amount;
  }

  const usedAfter = usedBefore + draft.amount;
  if (usedAfter <= budget.limitAmount) return null;

  const category = db.categories.find((c) => c.id === draft.categoryId);
  return {
    categoryId: draft.categoryId,
    categoryName: category?.name ?? draft.categoryId,
    period,
    limit: budget.limitAmount,
    usedBefore,
    usedAfter,
    overBy: Math.round((usedAfter - budget.limitAmount) * 100) / 100,
  };
}

/** How far a category is from its limit before any new row: used, limit, room. */
export function categoryBudgetState(db: DB, categoryId: string, period: string): { used: number; limit: number; remaining: number } | null {
  const budget = db.budgets.find((b) => b.categoryId === categoryId && b.period === period);
  if (!budget || !(budget.limitAmount > 0)) return null;
  let used = 0;
  for (const t of db.transactions) {
    if (t.type === "expense" && t.categoryId === categoryId && periodOf(t.date) === period) used += t.amount;
  }
  return { used, limit: budget.limitAmount, remaining: Math.max(0, budget.limitAmount - used) };
}

/**
 * The import screen flags rows per line; the ledger grows as rows are accepted,
 * so each row sees the rows above it. This walks the accepted new rows in file
 * order and returns the line numbers that break a limit, with the totals the
 * banner prints.
 *
 * Only rows marked "new" count: duplicates never move money twice.
 */
export interface ImportOverspendRow {
  line: number;
  type: TxType;
  amount: number;
  date: string;
  categoryId: string;
}

export interface ImportOverspendReport {
  /** Line numbers of rows that push their category past the limit. */
  lines: number[];
  /** Sum of those rows, so the banner can say how much money is involved. */
  amount: number;
}

export function importOverspendReport(db: DB, rows: ImportOverspendRow[]): ImportOverspendReport {
  const ledger = [...db.transactions];
  const lines: number[] = [];
  let amount = 0;
  for (const row of rows) {
    const check = overspendWarning({ ...db, transactions: ledger }, row);
    if (check) {
      lines.push(row.line);
      amount += row.amount;
    }
    if (row.type === "expense" && row.categoryId) {
      ledger.push({
        id: `preview_${row.line}`,
        familyId: "",
        categoryId: row.categoryId,
        accountId: "",
        createdBy: "",
        type: "expense",
        amount: row.amount,
        description: "",
        date: row.date,
        recurrence: "none",
        isRecurring: false,
        importKey: null,
      });
    }
  }
  return { lines, amount: Math.round(amount * 100) / 100 };
}
