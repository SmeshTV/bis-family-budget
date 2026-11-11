/*
 * Filter, search and budget state (Alikhan Aiganym).
 *
 * The Transactions screen has one question box in the header and a list of
 * everything, which is not an answer to "show me the taxi rides that pushed the
 * transport limit over this month". This module keeps the whole filter in one
 * plain object so it can be serialised, restored, named, saved and tested, and
 * the checklist in docs/checklist_filter_search_budget.md is written against
 * exactly these fields.
 *
 * No React, no DOM, no storage surprises: applyFilters(db, state) is a pure
 * function, so every checklist case has a matching assertion a test runner can
 * execute on any machine.
 */
import type { DB, Transaction } from "./types";
import { periodOf } from "./types";
import { filterTransactions, tagIdsFor } from "./selectors";

export interface FilterState {
  from: string;
  to: string;
  type: string;
  categoryId: string;
  memberId: string;
  tagId: string;
  term: string;
  /** "", "over", "near", "under", "no_budget" — how the row's category sits. */
  budgetState: string;
  minAmount: string;
  maxAmount: string;
}

export const EMPTY_FILTER: FilterState = {
  from: "",
  to: "",
  type: "all",
  categoryId: "all",
  memberId: "all",
  tagId: "all",
  term: "",
  budgetState: "",
  minAmount: "",
  maxAmount: "",
};

export type BudgetState = "over" | "near" | "under" | "no_budget";

/** A category that has used at least 80 % of its monthly limit is "near". */
export const NEAR_LIMIT = 0.8;

export function isFiltered(state: FilterState): boolean {
  return (
    state.from !== "" ||
    state.to !== "" ||
    state.type !== "all" ||
    state.categoryId !== "all" ||
    state.memberId !== "all" ||
    state.tagId !== "all" ||
    state.term.trim() !== "" ||
    state.budgetState !== "" ||
    state.minAmount !== "" ||
    state.maxAmount !== ""
  );
}

/**
 * The budget position of the month a movement belongs to, not of the movement
 * itself: a supermarket receipt is "over" when Groceries has already passed its
 * limit for that month.
 */
export function budgetStateOf(db: DB, tx: Transaction): BudgetState {
  if (tx.type !== "expense") return "no_budget";
  const period = periodOf(tx.date);
  const limit = db.budgets.find((b) => b.categoryId === tx.categoryId && b.period === period)?.limitAmount ?? 0;
  if (limit <= 0) return "no_budget";
  const used = db.transactions.reduce(
    (sum, t) =>
      t.type === "expense" && t.categoryId === tx.categoryId && periodOf(t.date) === period ? sum + t.amount : sum,
    0,
  );
  const ratio = used / limit;
  if (ratio > 1) return "over";
  if (ratio >= NEAR_LIMIT) return "near";
  return "under";
}

function matchesTerm(tx: Transaction, db: DB, term: string): boolean {
  const q = term.trim().toLowerCase();
  if (!q) return true;
  const category = db.categories.find((c) => c.id === tx.categoryId)?.name ?? "";
  const account = db.accounts.find((a) => a.id === tx.accountId)?.name ?? "";
  const author = db.users.find((u) => u.id === tx.createdBy)?.fullName ?? "";
  const tags = tagIdsFor(db, tx.id).map((id) => db.tags.find((t) => t.id === id)?.label ?? "").join(" ");
  return `${tx.description} ${category} ${account} ${author} ${tags} ${tx.amount}`.toLowerCase().includes(q);
}

export function applyFilters(db: DB, state: FilterState): Transaction[] {
  const min = state.minAmount === "" ? null : Number(state.minAmount);
  const max = state.maxAmount === "" ? null : Number(state.maxAmount);
  return filterTransactions(db, {
    from: state.from || undefined,
    to: state.to || undefined,
    type: state.type,
    categoryId: state.categoryId,
    memberId: state.memberId,
  })
    .filter((t) => (state.tagId === "all" ? true : tagIdsFor(db, t.id).includes(state.tagId)))
    .filter((t) => (min !== null && Number.isFinite(min) ? t.amount >= min : true))
    .filter((t) => (max !== null && Number.isFinite(max) ? t.amount <= max : true))
    .filter((t) => matchesTerm(t, db, state.term))
    .filter((t) => (state.budgetState === "" ? true : budgetStateOf(db, t) === state.budgetState));
}

/** How many movements sit in each budget state, for the counters above a list. */
export function budgetStateCounts(db: DB, rows: Transaction[]): Record<BudgetState, number> {
  const counts: Record<BudgetState, number> = { over: 0, near: 0, under: 0, no_budget: 0 };
  for (const tx of rows) counts[budgetStateOf(db, tx)]++;
  return counts;
}

/** The chips the screen shows, so it is always obvious which rules are active. */
export function describeFilter(db: DB, state: FilterState): string[] {
  const chips: string[] = [];
  if (state.from) chips.push(`from ${state.from}`);
  if (state.to) chips.push(`to ${state.to}`);
  if (state.type !== "all") chips.push(state.type);
  if (state.categoryId !== "all") {
    chips.push(db.categories.find((c) => c.id === state.categoryId)?.name ?? state.categoryId);
  }
  if (state.memberId !== "all") {
    chips.push(db.users.find((u) => u.id === state.memberId)?.fullName ?? state.memberId);
  }
  if (state.tagId !== "all") chips.push(`#${db.tags.find((t) => t.id === state.tagId)?.label ?? ""}`);
  if (state.term.trim()) chips.push(`"${state.term.trim()}"`);
  if (state.budgetState) chips.push(`budget ${state.budgetState}`);
  if (state.minAmount) chips.push(`min ${state.minAmount}`);
  if (state.maxAmount) chips.push(`max ${state.maxAmount}`);
  return chips;
}

/* ------------------------------------------------------------------ presets */

export interface FilterPreset {
  id: string;
  name: string;
  state: FilterState;
}

const PRESET_KEY = "fbt.filters.v1";

export function loadPresets(): FilterPreset[] {
  try {
    const raw = localStorage.getItem(PRESET_KEY);
    const parsed = raw ? (JSON.parse(raw) as FilterPreset[]) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function savePreset(name: string, state: FilterState): FilterPreset[] {
  const trimmed = name.trim().toLowerCase();
  const without = loadPresets().filter((p) => p.name.toLowerCase() !== trimmed);
  const next = [
    ...without,
    { id: `flt_${Date.now().toString(36)}`, name: name.trim(), state: { ...state } },
  ].slice(-8);
  try {
    localStorage.setItem(PRESET_KEY, JSON.stringify(next));
  } catch {
    /* a private window keeps the presets in memory for this session only */
  }
  return next;
}

export function removePreset(id: string): FilterPreset[] {
  const next = loadPresets().filter((p) => p.id !== id);
  try {
    localStorage.setItem(PRESET_KEY, JSON.stringify(next));
  } catch {
    /* as above */
  }
  return next;
}

/**
 * The five starting points the checklist proves work. The ids are resolved
 * through the live database rather than hardcoded, because the offline demo
 * uses readable ids and PostgreSQL uses uuids, and a preset that matches
 * nothing would look like a broken filter.
 */
export function starterPresets(db: DB): FilterPreset[] {
  const groceries = db.categories.find((c) => /^grocer/i.test(c.name));
  const weekly = db.tags.find((t) => /weekly/i.test(t.label));
  const presets: FilterPreset[] = [
    { id: "flt_over", name: "Over budget", state: { ...EMPTY_FILTER, budgetState: "over" } },
    { id: "flt_big", name: "Big spendings", state: { ...EMPTY_FILTER, type: "expense", minAmount: "20000" } },
    { id: "flt_income", name: "Money in", state: { ...EMPTY_FILTER, type: "income" } },
  ];
  if (groceries) {
    presets.splice(2, 0, { id: "flt_groceries", name: "Groceries", state: { ...EMPTY_FILTER, categoryId: groceries.id } });
  }
  if (weekly) {
    presets.push({ id: "flt_weekly", name: "Tagged weekly", state: { ...EMPTY_FILTER, tagId: weekly.id } });
  }
  return presets;
}
