/*
 * Overspend warning checks (Ikmat Samal).
 *
 * The warning must fire exactly when a new expense pushes a category over its
 * monthly limit, must never fire for income or a category without a limit, and
 * must survive an edit: fixing an amount downwards clears the warning instead
 * of counting the old row twice.
 */
import { test, assert, assertEqual } from "./harness";
import { emptyDb, movement } from "./fixtures";
import type { Budget, DB } from "../src/types";
import { categoryBudgetState, importOverspendReport, overspendWarning } from "../src/overspend";

const FAMILY = "fam_001";
const PERIOD = "2026-11";
const GROCERIES = "cat_groceries";

function dbWithBudgets(budgets: Budget[]): DB {
  return { ...emptyDb(), budgets };
}

const limit = (amount: number): Budget => ({
  id: "bud_test",
  familyId: FAMILY,
  categoryId: GROCERIES,
  period: PERIOD,
  limitAmount: amount,
});

const draft = (over: Partial<{ amount: number; date: string; categoryId: string }> = {}) => ({
  type: "expense" as const,
  amount: 5_000,
  date: "2026-11-15",
  categoryId: GROCERIES,
  ...over,
});

test("overspend", "an expense inside the limit warns nobody, the exact limit still does not", () => {
  const db = dbWithBudgets([limit(20_000)]);
  assert(overspendWarning(db, draft({ amount: 5_000 })) === null, "5 000 of a 20 000 limit is quiet");
  assert(overspendWarning(db, draft({ amount: 20_000 })) === null, "reaching the limit exactly is not overspending");
});

test("overspend", "crossing the limit names the category, the period and the amount over", () => {
  const db = {
    ...dbWithBudgets([limit(20_000)]),
    transactions: [
      movement({ id: "tx_os_1", amount: 9_000, categoryId: GROCERIES, date: "2026-11-03" }),
      movement({ id: "tx_os_2", amount: 4_000, categoryId: GROCERIES, date: "2026-11-09" }),
    ],
  };
  const warning = overspendWarning(db, draft({ amount: 8_500 }));
  assert(warning !== null, "13 000 already spent plus 8 500 passes the 20 000 limit");
  assertEqual(warning.categoryId, GROCERIES, "the warning belongs to the category being charged");
  assertEqual(warning.categoryName, "Groceries", "and carries its real name for the screen");
  assertEqual(warning.period, PERIOD, "for the movement's month");
  assertEqual(warning.limit, 20_000, "the limit is shown as it was set");
  assertEqual(warning.usedBefore, 13_000, "used before counts the two earlier November rows");
  assertEqual(warning.usedAfter, 21_500, "used after adds the new expense");
  assertEqual(warning.overBy, 1_500, "the overshoot is the visible number");
});

test("overspend", "income and a category without a limit never warn", () => {
  const db = dbWithBudgets([limit(10_000)]);
  assert(overspendWarning(db, { ...draft({ amount: 999_999 }), type: "income" }) === null, "income cannot overspend");
  assert(overspendWarning(db, draft({ categoryId: "cat_transport" })) === null, "no limit for transport means no warning");
  assert(overspendWarning(emptyDb(), draft({ amount: 999_999 })) === null, "a ledger with no budgets stays silent");
});

test("overspend", "a limit belongs to one month only", () => {
  const db = {
    ...dbWithBudgets([limit(10_000)]),
    transactions: [movement({ id: "tx_os_oct", amount: 9_500, categoryId: GROCERIES, date: "2026-10-20" })],
  };
  assert(overspendWarning(db, draft({ date: "2026-11-15", amount: 2_000 })) === null, "October usage does not press November's limit");
  const withNovember = { ...db, transactions: [...db.transactions, movement({ id: "tx_os_nov", amount: 9_500, categoryId: GROCERIES, date: "2026-11-02" })] };
  assert(overspendWarning(withNovember, draft({ amount: 2_000 })) !== null, "the same 2 000 crosses when November itself already spent 9 500");
});

test("overspend", "editing a row excludes the old version, downwards clears the warning", () => {
  const db = {
    ...dbWithBudgets([limit(20_000)]),
    transactions: [movement({ id: "tx_os_edit", amount: 18_000, categoryId: GROCERIES, date: "2026-11-10" })],
  };
  assert(overspendWarning(db, draft({ amount: 5_000 })) !== null, "without the edit id the old 18 000 still counts and the row crosses");
  const lowered = overspendWarning(db, draft({ amount: 5_000 }), "tx_os_edit");
  assert(lowered === null, "ignoring the edited row, the new 5 000 stays under the limit");
  const raised = overspendWarning(db, { type: "expense", amount: 25_000, date: "2026-11-10", categoryId: GROCERIES }, "tx_os_edit");
  assert(raised !== null && raised.usedBefore === 0, "a single edited row never counts its old value twice");
  assertEqual(raised.overBy, 5_000, "and the overshoot is measured from the limit alone");
});

test("overspend", "the import report grows the ledger row by row", () => {
  const db = dbWithBudgets([limit(10_000)]);
  const report = importOverspendReport(db, [
    { line: 2, type: "expense", amount: 6_000, date: "2026-11-05", categoryId: GROCERIES },
    { line: 3, type: "expense", amount: 6_000, date: "2026-11-06", categoryId: GROCERIES },
    { line: 4, type: "income", amount: 50_000, date: "2026-11-07", categoryId: "cat_salary" },
  ]);
  assertEqual(report.lines.length, 1, "each row alone fits, but together they break the limit on the second line");
  assertEqual(report.lines[0], 3, "line 3 is the row that crosses it");
  assertEqual(report.amount, 6_000, "the banner sums only the crossing rows");
});

test("overspend", "the budget state helper reports used, limit and room", () => {
  const db = {
    ...dbWithBudgets([limit(20_000)]),
    transactions: [movement({ id: "tx_os_state", amount: 7_500, categoryId: GROCERIES, date: "2026-11-04" })],
  };
  const state = categoryBudgetState(db, GROCERIES, PERIOD);
  assertEqual(state.used, 7_500, "used reads the same ledger the warning reads");
  assertEqual(state.limit, 20_000, "limit comes from the budget row");
  assertEqual(state.remaining, 12_500, "room is what is left");
  assert(categoryBudgetState(db, "cat_transport", PERIOD) === null, "no limit means no state");
});

test("overspend", "warning nobody mutates nothing", () => {
  const db = {
    ...dbWithBudgets([limit(1_000)]),
    transactions: [movement({ id: "tx_os_frozen", amount: 500, categoryId: GROCERIES })],
  };
  const before = JSON.stringify(db);
  const warning = overspendWarning(db, draft({ amount: 501 }));
  importOverspendReport(db, [{ line: 9, type: "expense", amount: 501, date: "2026-11-15", categoryId: GROCERIES }]);
  assert(warning !== null, "501 on top of 500 crosses a 1 000 limit");
  assertEqual(JSON.stringify(db), before, "reading the ledger to warn never changes it");
});
