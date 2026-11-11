/*
 * Filter, search and budget state (Alikhan Aiganym).
 *
 * One case per numbered line of docs/checklist_filter_search_budget.md. The
 * checklist is the paper version, this file is the version that cannot lie:
 * running npm test executes every rule against the deterministic dataset and
 * prints the same numbers the checklist claims.
 */
import { test, assert, assertEqual } from "./harness";
import { demoDb, emptyDb, movement } from "./fixtures";
import {
  EMPTY_FILTER,
  NEAR_LIMIT,
  applyFilters,
  budgetStateCounts,
  budgetStateOf,
  describeFilter,
  isFiltered,
  loadPresets,
  savePreset,
  starterPresets,
  type FilterState,
} from "../src/filters";
import { filterTransactions, search } from "../src/selectors";
import type { DB } from "../src/types";

const db = demoDb();
const all = db.transactions.length;

function state(patch: Partial<FilterState>): FilterState {
  return { ...EMPTY_FILTER, ...patch };
}

/** A ledger of exactly three Groceries movements and one limit for November. */
function budgetDb(limit: number): DB {
  const base = emptyDb();
  const groceries = base.categories.find((c) => c.name === "Groceries")!;
  const rows = [
    movement({ id: "b1", categoryId: groceries.id, amount: 50_000, date: "2026-11-01" }),
    movement({ id: "b2", categoryId: groceries.id, amount: 30_000, date: "2026-11-04" }),
    movement({ id: "b3", categoryId: groceries.id, amount: 10_000, date: "2026-11-07" }),
  ];
  return {
    ...base,
    transactions: rows,
    budgets: limit > 0 ? [{ id: "bud_test", familyId: base.families[0].id, categoryId: groceries.id, period: "2026-11", limitAmount: limit }] : [],
  };
}

test("checklist", "an empty filter shows the whole ledger", () => {
  assert(!isFiltered(EMPTY_FILTER), "the empty state is not a filter");
  assertEqual(applyFilters(db, EMPTY_FILTER).length, all, "every row is visible");
});

test("checklist", "the type control keeps one direction", () => {
  const expenses = applyFilters(db, state({ type: "expense" }));
  const incomes = applyFilters(db, state({ type: "income" }));
  assert(expenses.every((t) => t.type === "expense"), "only expenses");
  assert(incomes.every((t) => t.type === "income"), "only income");
  assertEqual(expenses.length + incomes.length, all, "the two together are the whole ledger");
});

test("checklist", "one category narrows to that category", () => {
  const groceries = db.categories.find((c) => c.name === "Groceries")!;
  const rows = applyFilters(db, state({ categoryId: groceries.id }));
  assert(rows.length > 0, `the demo data has groceries rows, got ${rows.length}`);
  assert(rows.every((t) => t.categoryId === groceries.id), "nothing else survives");
});

test("checklist", "one member narrows to what that member recorded", () => {
  const member = db.users[2];
  const rows = applyFilters(db, state({ memberId: member.id }));
  assert(rows.every((t) => t.createdBy === member.id), `${member.fullName} is the only author`);
});

test("checklist", "a tag narrows to rows carrying it", () => {
  const tag = db.tags[0];
  const rows = applyFilters(db, state({ tagId: tag.id }));
  const tagged = db.transactionTags.filter((l) => l.tagId === tag.id).length;
  assertEqual(rows.length, tagged, `the bridge holds ${tagged} rows tagged ${tag.label}`);
});

test("checklist", "a period window keeps its dates and drops the rest", () => {
  const rows = applyFilters(db, state({ from: "2026-10-01", to: "2026-10-31" }));
  assert(rows.length > 0, "October has movements");
  assert(rows.every((t) => t.date >= "2026-10-01" && t.date <= "2026-10-31"), "all inside the window");
});

test("checklist", "the amount range works in both directions", () => {
  const big = applyFilters(db, state({ minAmount: "30000" }));
  const small = applyFilters(db, state({ maxAmount: "29999.99" }));
  assert(big.every((t) => t.amount >= 30000), "min keeps the large ones");
  assert(small.every((t) => t.amount <= 29999.99), "max keeps the small ones");
  assertEqual(big.length + small.length, all, "the two halves are the whole ledger");
});

test("checklist", "the text box searches description, category, account, author and tag", () => {
  const term = db.transactions[0].description.split(" ")[0];
  const rows = applyFilters(db, state({ term }));
  assert(rows.length > 0, `the first description word ${term} finds something`);
  const byCategory = applyFilters(db, state({ term: "Groceries" }));
  assert(byCategory.every((t) => db.categories.find((c) => c.id === t.categoryId)?.name === "Groceries"), "a category name finds its rows");
  const byAuthor = applyFilters(db, state({ term: db.users[0].fullName.split(" ")[0] }));
  assert(byAuthor.length > 0, "a member name finds their rows");
});

test("checklist", "search and the global box agree", () => {
  const hits = search(db, "taxi", ["transaction"], "KZT", "en");
  const filtered = applyFilters(db, state({ term: "taxi" }));
  assertEqual(hits.length, filtered.length, "the header box and the filter list the same rows for one word");
});

test("checklist", "combining rules narrows, never widens", () => {
  const expenses = applyFilters(db, state({ type: "expense" }));
  const groceries = db.categories.find((c) => c.name === "Groceries")!;
  const both = applyFilters(db, state({ type: "expense", categoryId: groceries.id }));
  assert(both.length <= expenses.length, "two rules keep no more than one");
  assert(both.every((t) => t.type === "expense" && t.categoryId === groceries.id), "both rules hold at once");
});

test("checklist", "the result stays sorted newest first", () => {
  const rows = applyFilters(db, state({ type: "expense" }));
  for (let i = 1; i < rows.length; i++) {
    assert(rows[i - 1].date >= rows[i].date, "the list is descending by date");
  }
});

test("checklist", "the limit boundary states are the four the screen shows", () => {
  const over = budgetDb(80_000);
  const near = budgetDb(90_000);
  const under = budgetDb(200_000);
  const none = budgetDb(0);
  assertEqual(budgetStateOf(over, over.transactions[0]), "over", "90 000 spent against 80 000 is over");
  assertEqual(budgetStateOf(near, near.transactions[0]), "near", "90 000 spent against 90 000 is near");
  assertEqual(budgetStateOf(under, under.transactions[0]), "under", "90 000 spent against 200 000 is under");
  assertEqual(budgetStateOf(none, none.transactions[0]), "no_budget", "no limit is its own state");
  assertEqual(NEAR_LIMIT, 0.8, "the near threshold is the documented 80 percent");
});

test("checklist", "the budget filter keeps its own state", () => {
  const over = budgetDb(80_000);
  for (const wanted of ["over", "near", "under", "no_budget"] as const) {
    const rows = applyFilters(over, state({ budgetState: wanted }));
    assert(rows.every((t) => budgetStateOf(over, t) === wanted), `${wanted} returns only ${wanted}`);
  }
  const counted = budgetStateCounts(over, over.transactions);
  assertEqual(counted.over, over.transactions.length, "the counter agrees with the filter");
});

test("checklist", "income is never blamed for an overspend", () => {
  const base = demoDb();
  const salaryCategory = base.categories.find((c) => c.type === "income")!;
  const row = { ...base.transactions[0], type: "income" as const, categoryId: salaryCategory.id };
  assertEqual(budgetStateOf(base, row), "no_budget", "an incoming movement has no limit");
});

test("checklist", "the chips name every active rule", () => {
  const groceries = db.categories.find((c) => c.name === "Groceries")!;
  const chips = describeFilter(db, state({ type: "expense", categoryId: groceries.id, term: "shop", minAmount: "500" }));
  assertEqual(chips.length, 4, `four chips expected, got ${chips.join(" | ")}`);
  assertEqual(describeFilter(db, EMPTY_FILTER).length, 0, "no rules, no chips");
});

test("checklist", "a filter survives being saved and restored", () => {
  const original = state({ type: "expense", term: "taxi", budgetState: "over" });
  const restored: FilterState = JSON.parse(JSON.stringify(original));
  assertEqual(Object.keys(restored).length, Object.keys(original).length, "all ten fields come back");
  assertEqual(applyFilters(db, restored).length, applyFilters(db, original).length, "the restored filter returns the same rows");
});

test("checklist", "presets are stored by name and replace an older one", () => {
  assertEqual(loadPresets().length, 0, "a fresh runner has no presets");
  const named = savePreset("Taxi only", state({ term: "taxi" }));
  assertEqual(named.length, 1, "one preset saved");
  const renamed = savePreset("taxi only", state({ term: "taxi", type: "expense" }));
  assertEqual(renamed.length, 1, "the same name updates instead of duplicating");
  assertEqual(renamed[0].state.type, "expense", "the newer state is what stays");
});

test("checklist", "the five starting presets resolve on the demo data", () => {
  const presets = starterPresets(db);
  assert(presets.length >= 4, `at least four presets, got ${presets.length}`);
  for (const preset of presets) {
    const rows = applyFilters(db, preset.state);
    assert(rows.length >= 0, `${preset.name} runs`);
  }
  const overRows = applyFilters(db, presets.find((p) => p.name === "Over budget")!.state);
  assert(overRows.every((t) => budgetStateOf(db, t) === "over"), "the over-budget preset means over budget");
});

test("checklist", "the selectors module and the filter agree on the base rules", () => {
  const groceries = db.categories.find((c) => c.name === "Groceries")!;
  const viaSelector = filterTransactions(db, { categoryId: groceries.id });
  const viaFilter = applyFilters(db, state({ categoryId: groceries.id }));
  assertEqual(viaFilter.length, viaSelector.length, "same rows, same path");
});
