/*
 * Personal status and statistics checks (Nurmakhanbetov Arman).
 *
 * The member card must count one person's month, not the household's ledger.
 * These checks keep the dates, authorship and family boundaries visible, and
 * include the viewer whose empty row still belongs on the member list.
 */
import { test, assert, assertEqual } from "./harness";
import { emptyDb, movement } from "./fixtures";
import type { DB, Transaction } from "../src/types";
import { memberStatistics, memberStatus } from "../src/personalStats";

const db = emptyDb();
const PERIOD = "2026-11";
const OWNER = "usr_aigerim";
const ADMIN = "usr_dias";
const MEMBER = "usr_madina";
const VIEWER = "usr_bekzat";

function row(id: string, over: Partial<Transaction> = {}): Transaction {
  return movement({ id, createdBy: OWNER, ...over });
}

function withRows(rows: Transaction[]): DB {
  return { ...db, transactions: rows };
}

function withCreatedAt(userId: string, createdAt: string): DB {
  return { ...db, users: db.users.map((user) => user.id === userId ? { ...user, createdAt } : user) };
}

/* ------------------------------------------------------------------- totals */

test("personal stats", "ordinary totals count one member's selected month", () => {
  const scoped = withRows([
    row("tx_ps_1", { type: "income", amount: 300_000, categoryId: "cat_salary", date: "2026-11-20" }),
    row("tx_ps_2", { amount: 120_000, categoryId: "cat_groceries", date: "2026-11-06" }),
    row("tx_ps_3", { type: "income", amount: 50_000, categoryId: "cat_freelance", date: "2026-11-05" }),
    row("tx_ps_4", { amount: 40_000, categoryId: "cat_groceries", date: "2026-11-06" }),
    row("tx_ps_5", { amount: 40_000, categoryId: "cat_transport", date: "2026-11-30" }),
    row("tx_ps_6", { amount: 999_999, categoryId: "cat_groceries", date: "2026-10-31" }),
  ]);
  const before = JSON.stringify(scoped);
  const stats = memberStatistics(scoped, OWNER, PERIOD);
  assert(stats !== null, "the owner has a statistics row");
  assertEqual(stats.userId, OWNER, "the row belongs to the requested user");
  assertEqual(stats.name, "Aigerim Serikkyzy", "the member's real name is used");
  assertEqual(stats.role, "owner", "and the real role");
  assertEqual(stats.period, PERIOD, "the requested period is returned");
  assertEqual(stats.status, "active", "recorded movement means active");
  assertEqual(stats.income, 350_000, "both income rows count");
  assertEqual(stats.expense, 200_000, "only this month's expenses count");
  assertEqual(stats.net, 150_000, "net is income minus expense");
  assertEqual(stats.movements, 5, "income and expense rows are both movements");
  assertEqual(stats.imported, 0, "none of these rows came from a statement");
  assertEqual(stats.activeDays, 4, "the fifth, sixth, twentieth and thirtieth are four unique active days");
  assertEqual(stats.lastDate, "2026-11-30", "the latest date wins even when rows are unsorted");
  assertEqual(stats.topCategoryId, "cat_groceries", "two grocery rows add up to the top category");
  assertEqual(stats.topCategoryAmount, 160_000, "and their amount is the sum");
  assertEqual(JSON.stringify(scoped), before, "calculating statistics does not mutate the database");
});

/* ------------------------------------------------------------------ status */

test("personal stats", "new, active and inactive follow the selected month", () => {
  assertEqual(memberStatus(withRows([]), OWNER, PERIOD), "inactive", "an older member with no November rows is inactive");
  assertEqual(memberStatus(withRows([row("tx_ps_oct", { date: "2026-10-31" })]), OWNER, PERIOD), "inactive", "October activity does not activate November");

  const joined = withCreatedAt(OWNER, "2026-11-30T23:59:59Z");
  assertEqual(memberStatus(joined, OWNER, PERIOD), "new", "joining in November with no rows is new");
  const active = { ...joined, transactions: [row("tx_ps_first", { date: "2026-11-30" })] };
  assertEqual(memberStatus(active, OWNER, PERIOD), "active", "a first movement overrides the new label");
  assertEqual(memberStatistics(active, OWNER, PERIOD)?.status, "active", "statistics use the same status");
  assertEqual(memberStatus(withCreatedAt(OWNER, "2026-12-01"), OWNER, PERIOD), "inactive", "a future member is not new in November");
});

test("personal stats", "a viewer receives a zero row instead of disappearing", () => {
  const stats = memberStatistics(db, VIEWER, PERIOD);
  assert(stats !== null, "the viewer still has a member row");
  assertEqual(stats.userId, VIEWER, "the requested viewer is returned");
  assertEqual(stats.name, "Bekzat Serikuly", "with the viewer's name");
  assertEqual(stats.role, "viewer", "and role");
  assertEqual(stats.status, "inactive", "this older viewer has no activity");
  for (const value of [stats.income, stats.expense, stats.net, stats.movements, stats.imported, stats.activeDays, stats.topCategoryAmount]) {
    assertEqual(value, 0, "every numeric total starts at zero");
  }
  assertEqual(stats.lastDate, "", "no activity has no last date");
  assertEqual(stats.topCategoryId, "", "and no top category");
});

test("personal stats", "a member without operations has empty statistics", () => {
  const stats = memberStatistics(db, MEMBER, PERIOD)!;
  assertEqual(memberStatus(db, MEMBER, PERIOD), "inactive", "no selected-month operation means inactive");
  assertEqual(stats.movements, 0, "there are no movements");
  assertEqual(stats.activeDays, 0, "or active days");
  assertEqual(stats.lastDate, "", "the last date stays empty");
  assertEqual(stats.topCategoryId, "", "an empty expense list has no top category");
  assertEqual(stats.topCategoryAmount, 0, "and its amount is zero");
  assertEqual(stats.net, 0, "with no money moved, net is zero");
});

test("personal stats", "an unknown user returns null from both helpers", () => {
  assertEqual(memberStatus(db, "usr_missing", PERIOD), null, "an unknown user has no status");
  assertEqual(memberStatistics(db, "usr_missing", PERIOD), null, "or statistics row");
});

/* --------------------------------------------------------------- boundaries */

test("personal stats", "another family and another author cannot enter the totals", () => {
  const own = row("tx_ps_own", { type: "income", amount: 1_000, date: "2026-11-05" });
  const noise = [
    own,
    row("tx_ps_author", { createdBy: ADMIN, amount: 7_000, date: "2026-11-06" }),
    row("tx_ps_family", { familyId: "fam_other", amount: 9_000, date: "2026-11-07" }),
    row("tx_ps_period", { amount: 11_000, date: "2026-10-08" }),
  ];
  const stats = memberStatistics(withRows(noise), OWNER, PERIOD)!;
  assertEqual(stats.income, 1_000, "only the owner's own-family income counts");
  assertEqual(stats.expense, 0, "the other author, family and month add no expense");
  assertEqual(stats.net, 1_000, "net uses the same narrow scope");
  assertEqual(stats.movements, 1, "and only one movement belongs to this member");
  assertEqual(stats.activeDays, 1, "one included date is active");
  assertEqual(stats.lastDate, "2026-11-05", "foreign dates cannot become the last date");
  assertEqual(stats.topCategoryId, "", "foreign expenses cannot choose a top category");
  assertEqual(memberStatus(withRows(noise.slice(1)), OWNER, PERIOD), "inactive", "foreign rows alone do not activate the member");
});

/* ---------------------------------------------------------- imports and top */

test("personal stats", "only nonempty import keys count as imported rows", () => {
  const scoped = withRows([
    row("tx_ps_import_1", { amount: 1_000, date: "2026-11-01", importKey: "bank-1" }),
    row("tx_ps_import_2", { type: "income", amount: 2_000, date: "2026-11-02", importKey: "bank-2" }),
    row("tx_ps_manual_1", { amount: 300, date: "2026-11-03", importKey: "" }),
    row("tx_ps_manual_2", { amount: 400, date: "2026-11-04", importKey: null }),
    row("tx_ps_manual_3", { amount: 500, date: "2026-11-05", importKey: undefined }),
    row("tx_ps_import_author", { createdBy: ADMIN, date: "2026-11-06", importKey: "bank-3" }),
    row("tx_ps_import_family", { familyId: "fam_other", date: "2026-11-07", importKey: "bank-4" }),
    row("tx_ps_import_period", { date: "2026-10-08", importKey: "bank-5" }),
  ]);
  const stats = memberStatistics(scoped, OWNER, PERIOD)!;
  assertEqual(stats.imported, 2, "both imported income and expense count, but empty keys do not");
  assertEqual(stats.movements, 5, "manual and imported rows are all movements");
  assertEqual(stats.income, 2_000, "the imported income is included");
  assertEqual(stats.expense, 2_200, "and the imported expense plus manual expenses");
});

test("personal stats", "the top expense category is chosen by its summed amount", () => {
  const scoped = withRows([
    row("tx_ps_top_1", { amount: 60_000, categoryId: "cat_groceries", date: "2026-11-01" }),
    row("tx_ps_top_2", { amount: 100_000, categoryId: "cat_transport", date: "2026-11-02" }),
    row("tx_ps_top_3", { amount: 60_000, categoryId: "cat_groceries", date: "2026-11-03" }),
    row("tx_ps_top_income", { type: "income", amount: 500_000, categoryId: "cat_salary", date: "2026-11-04" }),
    row("tx_ps_top_old", { amount: 900_000, categoryId: "cat_groceries", date: "2026-10-05" }),
  ]);
  const stats = memberStatistics(scoped, OWNER, PERIOD)!;
  assertEqual(stats.topCategoryId, "cat_groceries", "two grocery expenses beat one larger transport expense");
  assertEqual(stats.topCategoryAmount, 120_000, "the winning amount is aggregated");
  assertEqual(stats.expense, 220_000, "income never enters the expense ranking");
});
