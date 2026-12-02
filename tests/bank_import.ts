/*
 * Bank import (Ikmat Samal).
 *
 * The parser and the decision table, checked against the three sample files in
 * src/samples.ts. Every case here has a line in docs/bank_import_analysis.md,
 * so the system analysis and the code are proved by the same run.
 */
import { test, assert, assertEqual } from "./harness";
import { demoDb, emptyDb } from "./fixtures";
import {
  analyzeBankImport,
  applyImportChoices,
  detectFormat,
  importDrafts,
  normaliseAmount,
  normaliseDate,
  parseBankStatement,
  suggestMapping,
} from "../src/import";
import { FREEDOM_CSV, GENERIC_CSV, HALYK_CSV, KASPI_CSV } from "../src/samples";
import { buildSeedDb } from "../src/seed";

const db = demoDb();
const ctx = { familyId: buildSeedDb().families[0].id, createdBy: buildSeedDb().users[0].id };

test("bank import", "the file says which bank it came from", () => {
  assertEqual(detectFormat(KASPI_CSV), "kaspi", "Kaspi export");
  assertEqual(detectFormat(HALYK_CSV), "halyk", "Halyk export");
  assertEqual(detectFormat(FREEDOM_CSV), "freedom", "Freedom export");
  assertEqual(detectFormat(GENERIC_CSV), "generic", "plain csv");
});

test("bank import", "amounts read the way a Kazakh bank prints them", () => {
  assertEqual(normaliseAmount("-23 480,00"), -23480, "space thousands, comma decimal");
  assertEqual(normaliseAmount("1,234.56"), 1234.56, "english grouping");
  assertEqual(normaliseAmount("18 400.00"), 18400, "decimal point");
  assertEqual(normaliseAmount("(350)"), -350, "accounting brackets");
  assertEqual(normaliseAmount("₸900"), 900, "currency sign");
  assertEqual(normaliseAmount(""), null, "empty cell is not a number");
});

test("bank import", "dates arrive in one shape", () => {
  assertEqual(normaliseDate("02.11.2026"), "2026-11-02", "day first european");
  assertEqual(normaliseDate("2026-10-01T12:33:00"), "2026-10-01", "iso with time");
  assertEqual(normaliseDate("1/2/2026"), "2026-02-01", "day first, month second");
  assertEqual(normaliseDate("no date at all"), null, "unreadable stays null");
});

test("bank import", "the kaspi statement parses, the title row is skipped", () => {
  const parsed = parseBankStatement(KASPI_CSV);
  assertEqual(parsed.format, "kaspi", "format");
  assertEqual(parsed.rows.length, 11, `11 movements expected, got ${parsed.rows.length}`);
  assertEqual(parsed.rows[0].date, "2026-11-02", "first date");
  assertEqual(parsed.rows[0].amount, 23480, "first amount, absolute value");
  assertEqual(parsed.rows[0].direction, "expense", "a minus is an expense");
  const salaries = parsed.rows.filter((r) => r.direction === "income");
  assertEqual(salaries.length, 1, "exactly one incoming movement, the salary");
});

test("bank import", "a two column statement reads debit and credit", () => {
  const parsed = parseBankStatement(HALYK_CSV);
  assertEqual(parsed.format, "halyk", "format");
  assertEqual(parsed.rows.length, 12, "twelve movements");
  const pension = parsed.rows.find((r) => /пенсии/i.test(r.description));
  assert(Boolean(pension), "the pension row survived");
  assertEqual(pension!.direction, "income", "a credit column value is money in");
  assertEqual(pension!.amount, 125000, "the amount comes from the credit column");
  const utilities = parsed.rows.find((r) => /омунал/i.test(r.description));
  assertEqual(utilities!.direction, "expense", "a debit column value is money out");
});

test("bank import", "a file with no header is refused with a reason", () => {
  const empty = parseBankStatement("");
  assert(empty.problems.includes("empty_file"), "empty text says empty_file");
  const junk = parseBankStatement("hello,world\njust,two");
  assert(junk.problems.includes("no_header"), "no recognisable columns says no_header");
  assertEqual(junk.rows.length, 0, "nothing is invented");
});

test("bank import", "the decision table puts a merchant in a category", () => {
  const cases: Array<[string, string]> = [
    ["Магнум Cash&Market", "Groceries"],
    ["Суhари", "Groceries"],
    ["Yandex Taxi", "Transport"],
    ["Gazprom Neft бензин", "Transport"],
    ["Kcell", "Utilities"],
    ["Аптека Плюс", "Health"],
    ["KBTU обучение", "Education"],
    ["Netflix подписка", "Entertainment"],
    ["Зачисление зарплаты", "Salary"],
  ];
  for (const [description, expected] of cases) {
    const direction = expected === "Salary" ? "income" : "expense";
    const suggestion = suggestMapping(
      { line: 1, date: "2026-11-02", description, amount: 1000, direction, accountHint: "", raw: "" },
      db,
      "kaspi",
    );
    assertEqual(suggestion.categoryName, expected, `${description} -> ${expected}`);
    assert(suggestion.confident, `${description} matched without guessing`);
  }
});

test("bank import", "an unknown merchant stays for the person to decide", () => {
  const suggestion = suggestMapping(
    { line: 1, date: "2026-11-02", description: "ИП Кобаев Б.", amount: 500, direction: "expense", accountHint: "", raw: "" },
    db,
    "generic",
  );
  assertEqual(suggestion.confident, false, "no keyword, no confidence");
  assertEqual(suggestion.categoryId, "", "nothing is filed under a wrong category");
});

test("bank import", "the account is picked from the bank that issued the file", () => {
  const kaspi = suggestMapping(
    { line: 1, date: "2026-11-02", description: "Магнум", amount: 500, direction: "expense", accountHint: "****9012", raw: "" },
    db,
    "kaspi",
  );
  assert(/kaspi/i.test(kaspi.accountName), `kaspi rows land on the Kaspi account, got ${kaspi.accountName}`);
  const halyk = suggestMapping(
    { line: 1, date: "2026-11-02", description: "Магнум", amount: 500, direction: "expense", accountHint: "", raw: "" },
    db,
    "halyk",
  );
  assert(/halyk/i.test(halyk.accountName), `halyk rows land on the Halyk account, got ${halyk.accountName}`);
});

test("bank import", "the same receipt twice inside one file is one movement", () => {
  const preview = analyzeBankImport(KASPI_CSV, emptyDb(), ctx);
  assertEqual(preview.counts.duplicate, 1, `the repeated Magnum line is a duplicate, counts ${JSON.stringify(preview.counts)}`);
  assertEqual(preview.rows.length, 11, "eleven lines read");
  const duplicates = preview.rows.filter((r) => r.status === "duplicate");
  assertEqual(duplicates.length, 1, "exactly one duplicate row");
  assert(/Магнум/i.test(duplicates[0].source.description), "the duplicate is the second Magnum receipt");
});

test("bank import", "uploading a statement twice brings nothing new", () => {
  const first = analyzeBankImport(KASPI_CSV, emptyDb(), ctx);
  const drafts = importDrafts(first, ctx);
  assert(drafts.length >= 8, `eight accepted rows expected, got ${drafts.length}`);
  const after = { ...emptyDb(), transactions: drafts.map((d, i) => ({ ...d, id: `imp_${i}` })) };
  const second = analyzeBankImport(KASPI_CSV, after, ctx);
  assertEqual(second.counts.new, 0, `a re-upload accepts nothing, got ${second.counts.new}`);
  assertEqual(second.counts.duplicate, first.counts.new + first.counts.duplicate, "everything already recorded");
});

test("bank import", "amounts that map to no category are not imported silently", () => {
  const preview = analyzeBankImport(GENERIC_CSV, emptyDb(), ctx);
  assertEqual(preview.rows.length, 4, "four lines");
  assertEqual(preview.counts.needs_category, 1, "the unknown merchant is held back");
  const drafts = importDrafts(preview, ctx);
  assertEqual(drafts.length, preview.counts.new, "only accepted rows become drafts");
  for (const draft of drafts) {
    assert(draft.categoryId !== "" && draft.accountId !== "", "a draft needs both a category and an account");
    assert(Boolean(draft.importKey), "a draft carries its duplicate key");
  }
});

test("bank import", "the totals the screen prints add up", () => {
  const preview = analyzeBankImport(KASPI_CSV, emptyDb(), ctx);
  const expectedNew = preview.rows
    .filter((r) => r.status === "new")
    .reduce((s, r) => s + r.source.amount, 0);
  assertEqual(preview.totals.newAmount, expectedNew, "new total is the sum of accepted rows");
  assert(preview.totals.duplicateAmount > 0, "the duplicate has a money value to show");
});

test("bank import", "a manually picked category makes the held row importable", () => {
  const base = emptyDb();
  const preview = analyzeBankImport(GENERIC_CSV, base, ctx);
  const held = preview.rows.find((r) => r.status === "needs_category")!;
  const groceries = base.categories.find((c) => c.name === "Groceries")!;
  const chosen = applyImportChoices(preview, { [held.source.line]: groceries.id }, base, ctx.familyId);
  const row = chosen.rows.find((r) => r.source.line === held.source.line)!;
  assertEqual(row.status, "new", "the explicit choice completes the row");
  assertEqual(row.suggestion.categoryId, groceries.id, "the selected category is used");
  assertEqual(row.note, "manual_category", "the preview says the person chose it");
  assertEqual(chosen.counts.needs_category, 0, "nothing is waiting for a category now");
  assertEqual(importDrafts(chosen, ctx).length, chosen.counts.new, "the accepted draft includes the chosen row");
});

test("bank import", "another family's category cannot be picked for this import", () => {
  const base = emptyDb();
  const preview = analyzeBankImport(GENERIC_CSV, base, ctx);
  const held = preview.rows.find((r) => r.status === "needs_category")!;
  const foreign = { ...base.categories[0], id: "cat_foreign", familyId: "fam_other" };
  const chosen = applyImportChoices(preview, { [held.source.line]: foreign.id }, { ...base, categories: [...base.categories, foreign] }, ctx.familyId);
  assertEqual(chosen.rows.find((r) => r.source.line === held.source.line)?.status, "needs_category", "the foreign category is refused");
});

test("bank import", "choosing a category never turns a repeated line into new money", () => {
  const base = emptyDb();
  const repeated = "date,description,amount\n2026-11-08,Unknown merchant 5211,7 777\n2026-11-08,Unknown merchant 5211,7 777";
  const preview = analyzeBankImport(repeated, base, ctx);
  const groceries = base.categories.find((c) => c.name === "Groceries")!;
  const chosen = applyImportChoices(preview, { [preview.rows[0].source.line]: groceries.id }, base, ctx.familyId);
  assertEqual(chosen.counts.new, 1, "only the first copy is new");
  assertEqual(chosen.counts.duplicate, 1, "the repeated copy stays a duplicate");
  assertEqual(chosen.totals.newAmount, 7777, "the money is counted once");
});

test("bank import", "a category deleted after preview is checked again before saving", () => {
  const base = emptyDb();
  const preview = analyzeBankImport(GENERIC_CSV, base, ctx);
  const row = preview.rows.find((r) => /Magnum/i.test(r.source.description))!;
  const removed = { ...base, categories: base.categories.filter((c) => c.id !== row.suggestion.categoryId) };
  const checked = applyImportChoices(preview, {}, removed, ctx.familyId);
  assertEqual(checked.rows.find((r) => r.source.line === row.source.line)?.status, "needs_category", "the stale category is not written");
});
