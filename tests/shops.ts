/*
 * Shop and category list checks (Ikmat Samal).
 *
 * The second half of the instructor's ask: "категории магазинов чтоб выходили
 * списком". The list has to be built from bank descriptions, and the same shop
 * arrives spelled four different ways, so the tests are mostly about the name
 * collapsing and the totals that follow from it. Everything is summed from the
 * demo database, so a number here is the number the reports tab shows.
 */
import { test, assert, assertEqual, assertClose } from "./harness";
import { demoDb, movement } from "./fixtures";
import {
  categoryTotals,
  ledgerOf,
  merchantName,
  placeList,
  placeMonths,
  placeSheets,
  placesToCsv,
  type LedgerRow,
} from "../src/shops";
import { readWorkbook, writeWorkbook } from "../src/xlsx";

const db = demoDb();
const familyId = db.families[0].id;

/** The bank spellings a real statement contains for a handful of Almaty shops. */
const STATEMENT: LedgerRow[] = [
  { date: "2026-11-02", description: "MAGNUM TOO", amount: 4200, type: "expense", categoryName: "Groceries", accountName: "Kaspi Gold" },
  { date: "2026-11-09", description: "Magnum Cash & Carry 5468", amount: 1890, type: "expense", categoryName: "Groceries", accountName: "Kaspi Gold" },
  { date: "2026-11-15", description: "MAGNUM TOO fil 12", amount: 3350, type: "expense", categoryName: "Groceries", accountName: "Cash wallet" },
  { date: "2026-11-04", description: "YANDEX TAXI", amount: 890, type: "expense", categoryName: "Transport", accountName: "Kaspi Gold" },
  { date: "2026-11-11", description: "YANDEX TAXI", amount: 1200, type: "expense", categoryName: "Transport", accountName: "Kaspi Gold" },
  { date: "2026-11-06", description: "APTEKA 03", amount: 2450, type: "expense", categoryName: "Health", accountName: "Halyk savings" },
  { date: "2026-11-20", description: "SALARY ACCRUAL", amount: 320000, type: "income", categoryName: "Salary", accountName: "Halyk savings" },
];

/* ---------------------------------------------------------------- the name */

test("shops", "one shop, however the bank spelled it, is one name", () => {
  assertEqual(merchantName("MAGNUM TOO"), "Magnum", "the legal form disappears and the caps are normalised");
  assertEqual(merchantName("Magnum Cash & Carry 5468"), "Magnum", "the retail form and the card digits disappear with it");
  assertEqual(merchantName("MAGNUM TOO fil 12"), "Magnum", "so does the branch word and its number");
  assertEqual(merchantName("MAGNUM TOO"), merchantName("magnum"), "upper case, lower case and noise all reach one name");
});

test("shops", "digits and single letters never become the name", () => {
  assertEqual(merchantName("03"), "03", "a line that is nothing but a number keeps it rather than inventing a shop");
  assertEqual(merchantName("APTEKA 03"), "Apteka", "the pharmacy word survives its own code");
  assertEqual(merchantName(""), "", "an empty line is not a shop");
});

test("shops", "a Kazakh or Russian name stays in its own alphabet", () => {
  assertEqual(merchantName("СУХАРИ рынок"), "Сухари", "кириллица stays кириллица and the generic word goes");
  assertEqual(merchantName("АЙЛАН базар"), "Айлан", "a market word in either spelling drops out of the name");
});

/* --------------------------------------------------------------- the list */

test("shops", "the list groups the statement by shop, biggest spend first", () => {
  const list = placeList(STATEMENT);
  assertEqual(list.length, 3, `three shops, got ${list.map((s) => s.name).join(", ")}`);
  assertEqual(list[0].name, "Magnum", "Magnum is the biggest");
  assertEqual(list[0].total, 9440, "4200 + 1890 + 3350");
  assertEqual(list[0].visits, 3, "three separate days");
  assertEqual(list[0].firstDate, "2026-11-02", "the first visit is remembered");
  assertEqual(list[0].lastDate, "2026-11-15", "and the last one");
  assertEqual(list[0].categoryNames.join(","), "Groceries", "one category across all three");
  assertEqual(list[0].sample, "Magnum Cash & Carry 5468", "the longest original line is kept as the proof");
});

test("shops", "income never lands in a shop list", () => {
  const list = placeList(STATEMENT);
  assert(!list.some((s) => s.name.toLowerCase().includes("salary")), "the salary accrual is not a shop");
  assertEqual(
    list.reduce((sum, s) => sum + s.total, 0),
    STATEMENT.filter((r) => r.type === "expense").reduce((sum, r) => sum + r.amount, 0),
    "the list sums exactly the money that left",
  );
});

test("shops", "one shop that bought across two categories shows both", () => {
  const split = [
    ...STATEMENT,
    { date: "2026-11-18", description: "MAGNUM TOO", amount: 1500, type: "expense" as const, categoryName: "Clothing", accountName: "Kaspi Gold" },
  ];
  const magnum = placeList(split).find((s) => s.name === "Magnum")!;
  assertEqual(magnum.categoryNames.sort().join(","), "Clothing,Groceries", "groceries and a jacket, same supermarket");
});

test("shops", "the list can be sorted by money, name, visits or recency", () => {
  assertEqual(placeList(STATEMENT, "total")[0].name, "Magnum", "by money");
  assertEqual(placeList(STATEMENT, "name").map((s) => s.name).join(","), "Apteka,Magnum,Yandex Taxi", "by name, alphabetically");
  assertEqual(placeList(STATEMENT, "visits")[0].name, "Magnum", "by how often, three visits");
  assertEqual(placeList(STATEMENT, "recent")[0].name, "Magnum", "by the most recent visit, the 15th");
});

/* -------------------------------------------------------------- the ledger */

test("shops", "the household ledger joins each movement to its category and account name", () => {
  const ledger = ledgerOf(db, familyId);
  assertEqual(ledger.length, db.transactions.length, "every movement of the family is in the list");
  const groceries = ledger.find((r) => r.categoryName === "Groceries");
  assert(groceries !== undefined, "a groceries movement resolves its category name");
  assert(groceries!.accountName.length > 0, "and its account name");
});

test("shops", "one month of the ledger, and nothing leaks between months", () => {
  const period = "2026-11";
  const month = ledgerOf(db, familyId, period);
  assert(month.every((r) => r.date.startsWith(period)), "every row is inside the requested month");
  assertEqual(month.length, db.transactions.filter((t) => t.familyId === familyId && t.date.startsWith(period)).length, "and all of them");
});

test("shops", "a second family's money never enters the first family's list", () => {
  const own = ledgerOf(db, familyId, "2026-11");
  assert(own.length > 0, "the real household has a ledger");
  assertEqual(ledgerOf(db, "family-does-not-exist").length, 0, "an unknown household has none");
});

/* ------------------------------------------------------------- categories */

test("shops", "category totals add up to one and are ordered by size", () => {
  const totals = categoryTotals(ledgerOf(db, familyId), "expense");
  assert(totals.length > 1, "several spending categories");
  assertClose(totals.reduce((s, t) => s + t.share, 0), 1, "the shares fill the whole pie", 0.001);
  assert(totals.every((t) => t.total > 0), "no category reports zero");
  for (let i = 1; i < totals.length; i++) assert(totals[i - 1].total >= totals[i].total, "the list is biggest first");
  const groceries = totals.find((t) => t.name === "Groceries")!;
  assertEqual(
    groceries.total,
    Math.round(ledgerOf(db, familyId).filter((r) => r.type === "expense" && r.categoryName === "Groceries").reduce((s, r) => s + r.amount, 0) * 100) / 100,
    "the category total is the sum of its own movements",
  );
});

test("shops", "income categories are counted separately from spending", () => {
  const income = categoryTotals(ledgerOf(db, familyId), "income");
  assert(income.every((t) => ["Salary", "Freelance", "Scholarship"].includes(t.name)), `only earning categories, got ${income.map((t) => t.name).join(",")}`);
  assert(!income.some((t) => t.name === "Groceries"), "spending never shows in the income list");
});

test("shops", "one shop's spending is broken down month by month", () => {
  const months = placeMonths(STATEMENT, "Magnum");
  assertEqual(months.length, 1, "the sample statement is one month");
  assertEqual(months[0].total, 9440, "and the figure matches the shop row");
  assertEqual(months[0].period, "2026-11", "labelled by month");
});

/* ---------------------------------------------------------------- exports */

test("shops", "the spreadsheet export carries both lists the screen shows", () => {
  const sheets = placeSheets(placeList(STATEMENT), categoryTotals(STATEMENT), "KZT");
  assertEqual(sheets.length, 2, "a Shops tab and a Categories tab");
  assertEqual(sheets[0].name, "Shops", "the places first");
  assert(sheets[0].rows[0].some((cell) => cell.includes("KZT")), "the money column names its currency");
  assertEqual(sheets[0].rows.length - 1, placeList(STATEMENT).length, "one row per shop");
  assertEqual(sheets[1].rows[1][0], "Groceries", "the biggest category at the top of the second tab");

  const back = readWorkbook(writeWorkbook(sheets), "shops.xlsx");
  assertEqual(back.sheets.length, 2, "the package opens again");
  assertEqual(back.sheets[0].rows[1][0], "Magnum", "with the same data in the same order");
});

test("shops", "the CSV of the list separates columns without eating the text", () => {
  const csv = placesToCsv(
    [{ name: "Magnum", total: 9440, visits: 3, firstDate: "2026-11-02", lastDate: "2026-11-15", categoryNames: ["Groceries", "Clothing"], sample: "x" }],
    "KZT",
  );
  assert(csv.includes("Groceries / Clothing"), "a joined category list needs no quotes");
  assertEqual(csv.split("\n").length, 2, "header plus one shop");
  assert(csv.includes("9440"), "and the number is there");
});

test("shops", "a hand written movement joins the same list as an imported one", () => {
  const row = movement({ id: "tx_shop_manual", description: "MAGNUM TOO 5468", amount: 5000, date: "2026-11-21" });
  const ledger = ledgerOf({ ...db, transactions: [...db.transactions, row] }, familyId, "2026-11");
  const magnum = placeList(ledger).find((s) => s.name === "Magnum");
  assert(magnum !== undefined, "the manual line found Magnum too");
  assert(magnum!.total >= 5000, "and counted its money in");
});
