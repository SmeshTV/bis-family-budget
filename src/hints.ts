/*
 * Smart hints for one-line entry (Nurzhamalov Almansur).
 *
 * The parser still invents nothing. This separate module looks at movements the
 * same family already recorded and offers a small number of buttons beside an
 * unfinished draft. A person presses a button or ignores it, so history can make
 * entry faster without silently changing what the sentence means.
 *
 * A suggestion needs two matching movements and a clear winner. Exact repeated
 * descriptions may also suggest the usual amount. Another family's rows are
 * never read, and inactive categories are never offered.
 */
import type { Category, DB, Transaction, TxType } from "./types";
import type { OneLineDraft } from "./oneLine";

export type HintKind = "category" | "frequent_category" | "account" | "amount";

export interface SmartHint {
  kind: HintKind;
  /** Category id, account id, or a numeric amount depending on kind. */
  value: string | number;
  label: string;
  /** Message key the screen resolves, followed by the supporting row count. */
  reason: "hint_history_category" | "hint_frequent_category" | "hint_history_account" | "hint_usual_amount";
  count: number;
}

const STOP_WORDS = new Set([
  "the", "and", "for", "with", "from", "today", "yesterday", "buy", "paid", "payment",
  "сегодня", "вчера", "купил", "купила", "оплата", "перевод", "покупка",
  "бүгін", "кеше", "сатып", "алу", "төлем", "аударым",
]);

/** Words that identify a merchant or note, not the date and amount around it. */
export function hintWords(text: string): string[] {
  return Array.from(new Set(
    text
      .toLowerCase()
      .replace(/ё/g, "е")
      .replace(/[^a-zа-яәғқңөұүһі0-9]+/giu, " ")
      .split(/\s+/)
      .filter((word) => word.length >= 3 && !STOP_WORDS.has(word) && !/^\d+$/.test(word)),
  ));
}

function related(a: Transaction, words: string[]): boolean {
  if (!words.length) return false;
  const stored = new Set(hintWords(a.description));
  return words.some((word) => stored.has(word));
}

function winner(values: Array<{ key: string; count: number; latest: string }>): { key: string; count: number } | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => b.count - a.count || b.latest.localeCompare(a.latest) || a.key.localeCompare(b.key));
  if (sorted[0].count < 2) return null;
  if (sorted[1] && sorted[1].count === sorted[0].count) return null;
  return sorted[0];
}

function tally(rows: Transaction[], keyOf: (row: Transaction) => string): Array<{ key: string; count: number; latest: string }> {
  const map = new Map<string, { count: number; latest: string }>();
  for (const row of rows) {
    const key = keyOf(row);
    if (!key) continue;
    const current = map.get(key) ?? { count: 0, latest: "" };
    map.set(key, { count: current.count + 1, latest: row.date > current.latest ? row.date : current.latest });
  }
  return Array.from(map, ([key, value]) => ({ key, ...value }));
}

/** Suggestions only. The parsed draft is not changed here. */
export function hintsForDraft(db: DB, familyId: string, draft: OneLineDraft): SmartHint[] {
  const rows = db.transactions.filter((t) => t.familyId === familyId);
  const words = hintWords(draft.description);
  const similar = rows.filter((row) => related(row, words));
  const hints: SmartHint[] = [];

  if (!draft.categoryId) {
    const active = new Set(db.categories.filter((c) => c.familyId === familyId && c.isActive && c.type === draft.type).map((c) => c.id));
    const category = winner(tally(similar.filter((row) => row.type === draft.type && active.has(row.categoryId)), (row) => row.categoryId));
    const found = category ? db.categories.find((c) => c.id === category.key) : undefined;
    if (category && found) {
      hints.push({ kind: "category", value: found.id, label: found.name, reason: "hint_history_category", count: category.count });
    }
  }

  const accounts = new Set(db.accounts.filter((a) => a.familyId === familyId).map((a) => a.id));

  if (!draft.categoryId && !hints.some((hint) => hint.kind === "category")) {
    // Almansur's next-week promise: when the merchant words name nothing, the
    // most-used category of this family can still be offered - same two-row
    // evidence and clear-winner rule as every other hint, and it stays a
    // button, never a silent fill.
    const activeIds = new Set(db.categories.filter((c) => c.familyId === familyId && c.isActive && c.type === draft.type).map((c) => c.id));
    const frequent = winner(tally(rows.filter((row) => row.type === draft.type && activeIds.has(row.categoryId)), (row) => row.categoryId));
    const frequentRow = frequent ? db.categories.find((c) => c.id === frequent.key) : undefined;
    if (frequent && frequentRow) {
      hints.push({ kind: "frequent_category", value: frequentRow.id, label: frequentRow.name, reason: "hint_frequent_category", count: frequent.count });
    }
  }

  const otherAccount = similar.filter((row) => row.type === draft.type && accounts.has(row.accountId) && row.accountId !== draft.accountId);
  const account = winner(tally(otherAccount, (row) => row.accountId));
  const accountRow = account ? db.accounts.find((a) => a.id === account.key) : undefined;
  if (account && accountRow && draft.accountId) {
    hints.push({ kind: "account", value: accountRow.id, label: accountRow.name, reason: "hint_history_account", count: account.count });
  }

  if (draft.amount === null && words.length > 0) {
    const exactWords = hintWords(draft.description).sort().join(" ");
    const exact = rows.filter((row) => row.type === draft.type && hintWords(row.description).sort().join(" ") === exactWords);
    const amounts = tally(exact, (row) => String(row.amount));
    const usual = winner(amounts);
    if (usual) {
      hints.push({ kind: "amount", value: Number(usual.key), label: String(usual.key), reason: "hint_usual_amount", count: usual.count });
    }
  }

  return hints;
}

/** An explicit button press. Missing fields and recognised chips stay truthful. */
export function applySmartHint(draft: OneLineDraft, hint: SmartHint, categories: Category[]): OneLineDraft {
  const field = hint.kind === "frequent_category" ? "category" : hint.kind;
  const next = { ...draft, found: [...draft.found], missing: draft.missing.filter((f) => f !== field) };
  if (hint.kind === "category" || hint.kind === "frequent_category") {
    const category = categories.find((c) => c.id === hint.value && c.isActive);
    if (!category) return draft;
    next.categoryId = category.id;
    next.type = category.type;
    if (!next.found.includes("category")) next.found.push("category");
  } else if (hint.kind === "account") {
    next.accountId = String(hint.value);
    if (!next.found.includes("account")) next.found.push("account");
  } else {
    next.amount = Number(hint.value);
    if (!next.found.includes("amount")) next.found.push("amount");
  }
  return next;
}

/** Kept for tests and explanations: income never receives an expense category. */
export function hintMatchesType(hint: SmartHint, type: TxType, categories: Category[]): boolean {
  return hint.kind !== "category" && hint.kind !== "frequent_category" || categories.some((c) => c.id === hint.value && c.type === type);
}
