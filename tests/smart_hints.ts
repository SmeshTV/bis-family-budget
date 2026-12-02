/*
 * Smart-hint checks for Almansur's one-line entry.
 *
 * The parser's old promises still hold: no amount and no category are invented.
 * These cases prove the separate suggestion layer learns only from this family,
 * needs repeated evidence, and changes a draft only after an explicit choice.
 */
import { test, assert, assertEqual } from "./harness";
import { demoDb, movement } from "./fixtures";
import { parseOneLine, type OneLineContext } from "../src/oneLine";
import { applySmartHint, hintMatchesType, hintsForDraft, hintWords } from "../src/hints";
import type { DB, Transaction } from "../src/types";

const db = demoDb();
const familyId = db.families[0].id;
const ctx: OneLineContext = {
  categories: db.categories,
  accounts: db.accounts,
  today: "2026-11-15",
  defaultAccountId: db.accounts[0].id,
};
const groceries = db.categories.find((c) => c.name === "Groceries")!;
const kaspi = db.accounts.find((a) => a.name === "Kaspi Gold")!;

function history(patch: Partial<Transaction> = {}, count = 3): DB {
  const rows = Array.from({ length: count }, (_, i) => movement({
    id: `hint_tx_${i}`,
    familyId,
    categoryId: groceries.id,
    accountId: kaspi.id,
    createdBy: db.users[0].id,
    type: "expense",
    amount: 4200,
    description: "Magnum Cash&Carry",
    date: `2026-11-${String(8 + i).padStart(2, "0")}`,
    ...patch,
  }));
  return { ...db, transactions: rows };
}

test("smart hints", "merchant words ignore case, punctuation and empty filler", () => {
  assertEqual(hintWords("MAGNUM TOO, fil 12").join(","), "magnum,too,fil", "shop words survive punctuation");
  assertEqual(hintWords("сегодня купил продукты").join(","), "продукты", "date and purchase filler are removed");
});

test("smart hints", "two matching movements suggest their category and account", () => {
  const draft = parseOneLine("12.11 4200 Magnum TOO", ctx);
  const hints = hintsForDraft(history(), familyId, draft);
  const category = hints.find((h) => h.kind === "category")!;
  const account = hints.find((h) => h.kind === "account")!;
  assertEqual(category.value, groceries.id, "the repeated merchant points at Groceries");
  assertEqual(category.count, 3, "and says how many rows support it");
  assertEqual(account.value, kaspi.id, "the same history points at Kaspi");
  assertEqual(draft.categoryId, null, "the original draft is still untouched");
});

test("smart hints", "one old row is not enough to guess a category", () => {
  const draft = parseOneLine("4200 Magnum", ctx);
  assert(!hintsForDraft(history({}, 1), familyId, draft).some((h) => h.kind === "category"), "one row stays a coincidence");
});

test("smart hints", "a tie offers no category", () => {
  const mixed = history({}, 4);
  const transport = db.categories.find((c) => c.name === "Transport")!;
  mixed.transactions = [
    ...mixed.transactions.slice(0, 2),
    ...mixed.transactions.slice(2).map((t) => ({ ...t, categoryId: transport.id })),
  ];
  const draft = parseOneLine("4200 Magnum", ctx);
  assert(!hintsForDraft(mixed, familyId, draft).some((h) => h.kind === "category"), "equal evidence is not a winner");
});

test("smart hints", "an exact repeated note may suggest the usual amount", () => {
  const draft = parseOneLine("Magnum Cash&Carry", ctx);
  const amount = hintsForDraft(history(), familyId, draft).find((h) => h.kind === "amount")!;
  assertEqual(amount.value, 4200, "the repeated exact amount is offered");
  assertEqual(amount.count, 3, "with the number of matching entries");
  assertEqual(draft.amount, null, "but never written into the draft by the reader");
});

test("smart hints", "pressing a hint completes only the field it names", () => {
  const draft = parseOneLine("4200 Magnum", ctx);
  const hint = hintsForDraft(history(), familyId, draft).find((h) => h.kind === "category")!;
  const next = applySmartHint(draft, hint, db.categories);
  assertEqual(next.categoryId, groceries.id, "the chosen category is applied");
  assertEqual(next.amount, 4200, "the parsed amount is unchanged");
  assert(!next.missing.includes("category"), "and the draft no longer asks for it");
  assert(next.found.includes("category"), "the chosen value is shown as recognised");
});

test("smart hints", "a switched-off category is never suggested or applied", () => {
  const parked = { ...db, categories: db.categories.map((c) => c.id === groceries.id ? { ...c, isActive: false } : c) };
  const draft = parseOneLine("4200 Magnum", ctx);
  assert(!hintsForDraft({ ...parked, transactions: history().transactions }, familyId, draft).some((h) => h.kind === "category"), "inactive categories are excluded from evidence");
  const stale: Parameters<typeof applySmartHint>[1] = { kind: "category", value: groceries.id, label: "Groceries", reason: "hint_history_category", count: 3 };
  assertEqual(applySmartHint(draft, stale, parked.categories).categoryId, null, "a stale button cannot restore it");
});

test("smart hints", "another household's history cannot influence this draft", () => {
  const rival = history({ familyId: "fam_rival", createdBy: "usr_rival" });
  const draft = parseOneLine("4200 Magnum", ctx);
  assert(!hintsForDraft(rival, familyId, draft).some((h) => h.kind === "category"), "the rival rows are outside the family scope");
});

test("smart hints", "an income line cannot receive an expense category", () => {
  const salary = db.categories.find((c) => c.name === "Salary")!;
  const draft = parseOneLine("+300000 Salary bonus", { ...ctx, categories: db.categories.filter((c) => c.type !== "income") });
  const wrong: Parameters<typeof hintMatchesType>[0] = { kind: "category", value: groceries.id, label: "Groceries", reason: "hint_history_category", count: 3 };
  assert(!hintMatchesType(wrong, draft.type, db.categories), "the expense category does not match income");
  const right: Parameters<typeof hintMatchesType>[0] = { ...wrong, value: salary.id, label: "Salary" };
  assert(hintMatchesType(right, "income", db.categories), "the income category does");
});

/* --------------------------------------- Almansur's next-week promise: the most-used category */

test("smart hints", "words that match nothing offer the family's most-used category", () => {
  const draft = parseOneLine("12.11 4200 Zhorjian random merchant", ctx);
  assert(!hintsForDraft(history(), familyId, draft).some((h) => h.kind === "category"), "the merchant itself matches no stored row");
  const hints = hintsForDraft(demoDb(), familyId, draft);
  const frequent = hints.find((h) => h.kind === "frequent_category")!;
  assertEqual(frequent.label, "Groceries", "the demo's most-used expense category is Groceries");
  assert(frequent.count >= 2, "and the two-row evidence rule still holds");
});

test("smart hints", "a merchant hint and a frequent hint never stack", () => {
  const draft = parseOneLine("12.11 4200 Magnum", ctx);
  const hints = hintsForDraft(history(), familyId, draft);
  assert(hints.some((h) => h.kind === "category"), "the merchant history wins");
  assert(!hints.some((h) => h.kind === "frequent_category"), "the generic hint stays out of the way");
});

test("smart hints", "the frequent hint fills the same category field when pressed", () => {
  const draft = parseOneLine("12.11 4200 Zhorjian random merchant", ctx);
  const frequent = hintsForDraft(demoDb(), familyId, draft).find((h) => h.kind === "frequent_category")!;
  const next = applySmartHint(draft, frequent, db.categories);
  assertEqual(next.categoryId, groceries.id, "pressing it fills the category like any other button");
  assert(!next.missing.includes("category"), "the missing-field list is named by category, not by the hint label");
  assert(next.found.includes("category"), "and the chip shows it as recognised");
});

test("smart hints", "one row of history is too thin for the frequent hint too", () => {
  const thin = { ...demoDb(), transactions: [movement({ id: "hint_thin", familyId, categoryId: groceries.id })] };
  const draft = parseOneLine("12.11 4200 Zhorjian random merchant", ctx);
  assert(!hintsForDraft(thin, familyId, draft).some((h) => h.kind === "frequent_category"), "the same two-row rule guards both hints");
});
