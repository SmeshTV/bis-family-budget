/*
 * One line entry checks (Nurzhamalov Almansur).
 *
 * The instructor's line for this part was "чтоб транзакция приходила единой",
 * so the screen has to accept a movement as one spoken sentence. These checks
 * walk the five rules the parser promises, in the order the promises are made:
 * date, amount, category, account, note, and last of all the two things that
 * must never be invented.
 */
import { test, assert, assertEqual } from "./harness";
import { demoDb } from "./fixtures";
import type { Transaction } from "../src/types";
import {
  draftIsComplete,
  draftSummary,
  draftToTransaction,
  parseLines,
  parseOneLine,
  renderOneLine,
  type OneLineContext,
} from "../src/oneLine";

const db = demoDb();
const TODAY = "2026-11-15"; // a Sunday, which makes the weekday rule observable
const ctx: OneLineContext = {
  categories: db.categories,
  accounts: db.accounts,
  today: TODAY,
  defaultAccountId: db.accounts[0].id,
};

const idOf = (kind: "cat" | "acc", name: string): string => {
  const row = kind === "cat"
    ? db.categories.find((c) => c.name === name)
    : db.accounts.find((a) => a.name === name);
  if (!row) throw new Error(`${name} is not in the demo seed`);
  return row.id;
};

function one(line: string, over: Partial<OneLineContext> = {}) {
  return parseOneLine(line, { ...ctx, ...over });
}

test("one line", "the example from the plan parses into a complete movement", () => {
  const d = one("12.11 4200 groceries kaspi weekly shopping");
  assertEqual(d.date, "2026-11-12", "the leading dd.mm is the date");
  assertEqual(d.amount, 4200, "the next number is the amount");
  assertEqual(d.type, "expense", "an unsigned number against a spending category is money going out");
  assertEqual(d.categoryId, idOf("cat", "Groceries"), "the category word found the real category");
  assertEqual(d.accountId, idOf("acc", "Kaspi Gold"), "kaspi found the card");
  assertEqual(d.description, "weekly shopping", "the leftovers are the note");
  assert(draftIsComplete(d), `the draft should be saveable, missing: ${d.missing.join(",")}`);
  assertEqual(d.found.join(","), "date,amount,category,account,note", "everything the line gave us is listed");
});

test("one line", "a line with no date is dated today", () => {
  assertEqual(one("4200 groceries").date, TODAY, "today is the fallback, not a guess");
});

test("one line", "date words are understood in all three languages", () => {
  assertEqual(one("today 100 groceries").date, TODAY, "today");
  assertEqual(one("сегодня 100 groceries").date, TODAY, "сегодня");
  assertEqual(one("бүгін 100 groceries").date, TODAY, "бүгін");
  assertEqual(one("вчера 100 groceries").date, "2026-11-14", "вчера is one day back");
  assertEqual(one("кеше 100 groceries").date, "2026-11-14", "кеше is one day back");
  assertEqual(one("yesterday 100 groceries").date, "2026-11-14", "yesterday");
});

test("one line", "a weekday word means the last time that day passed", () => {
  // 2026-11-15 is a Sunday, so Friday was the 13th and Monday is still ahead.
  assertEqual(one("fri 1500 transport").date, "2026-11-13", "fri reached back two days");
  assertEqual(one("жұма 1500 transport").date, "2026-11-13", "жұма is the same day in Kazakh");
  assertEqual(one("пн 1500 transport").date, "2026-11-09", "the Monday of the same week, not next week");
});

test("one line", "the three written date forms all work", () => {
  assertEqual(one("12.11 500 groceries").date, "2026-11-12", "dd.mm");
  assertEqual(one("12/11/2025 500 groceries").date, "2025-11-12", "dd.mm.yyyy");
  assertEqual(one("2025-11-12 500 groceries").date, "2025-11-12", "yyyy-mm-dd");
});

test("one line", "a dd.mm that has not arrived this year belongs to last year", () => {
  assertEqual(one("20.12 500 groceries").date, "2025-12-20", "the app does not record the future");
});

test("one line", "a dot between digits is a date, a thousands dot is an amount", () => {
  assertEqual(one("1.500 groceries").amount, 1500, "1.500 is one thousand five hundred");
  assertEqual(one("1.500 groceries").date, TODAY, "and not a day of September");
  assertEqual(one("12.11 500 groceries").amount, 500, "the real amount still comes from the next token");
  assertEqual(one("4 200 groceries").amount, 4200, "a thousands space is one number");
  assertEqual(one("31.02 500 groceries").date, TODAY, "a day that does not exist is not a date");
});

test("one line", "k and к mean thousands, and a sign sets the direction", () => {
  assertEqual(one("2,5к groceries").amount, 2500, "2,5к is two and a half thousand");
  assertEqual(one("3k groceries").amount, 3000, "3k is three thousand");
  assertEqual(one("-4200 groceries").type, "expense", "a minus is money going out");
  assertEqual(one("+15000 salary").type, "income", "a plus is money coming in");
  assertEqual(one("+ 15000 salary").type, "income", "a detached plus still reads");
  assertEqual(one("- 4200 groceries").amount, 4200, "the sign is not part of the number");
});

test("one line", "a category word works in English, Russian and Kazakh", () => {
  assertEqual(one("4200 продукты").categoryId, idOf("cat", "Groceries"), "продукты");
  assertEqual(one("12400 коммуналка").categoryId, idOf("cat", "Utilities"), "коммуналка");
  assertEqual(one("3200 жарық kaspi").categoryId, idOf("cat", "Utilities"), "жарық");
  assertEqual(one("1500 такси").categoryId, idOf("cat", "Transport"), "такси");
  assertEqual(one("8000 стипендия").categoryId, idOf("cat", "Scholarship"), "стипендия");
  assertEqual(one("6500 аптека").categoryId, idOf("cat", "Health"), "аптека");
});

test("one line", "the category decides the direction when the line gives no sign", () => {
  assertEqual(one("120000 salary").type, "income", "a salary is not an expense");
  assertEqual(one("5000 freelance").type, "income", "freelance income");
  assertEqual(one("4200 groceries").type, "expense", "groceries are");
});

test("one line", "an account is found by its real name or by one word of it", () => {
  assertEqual(one("4200 groceries kaspi").accountId, idOf("acc", "Kaspi Gold"), "kaspi");
  assertEqual(one("4200 groceries cash").accountId, idOf("acc", "Cash wallet"), "one word of Cash wallet");
  assertEqual(one("4200 groceries halyk").accountId, idOf("acc", "Halyk savings"), "halyk");
  assertEqual(one("4200 groceries қолма-қол").accountId, idOf("acc", "Cash wallet"), "қолма-қол");
});

test("one line", "a line with no account falls back to the default one", () => {
  assertEqual(one("4200 groceries").accountId, ctx.defaultAccountId, "the screen passes the account the person is on");
});

test("one line", "punctuation does not break a word", () => {
  const d = one("12.11, 4.200₸ groceries (kaspi).");
  assertEqual(d.amount, 4200, "the tens of thousands separator and the currency sign are ignored");
  assertEqual(d.categoryId, idOf("cat", "Groceries"), "groceries with a comma is still groceries");
  assertEqual(d.accountId, idOf("acc", "Kaspi Gold"), "kaspi inside brackets is still the card");
});

test("one line", "an amount is never invented", () => {
  const d = one("groceries kaspi weekly shopping");
  assertEqual(d.amount, null, "no number in the line, no number in the draft");
  assert(d.missing.includes("amount"), "the draft says the amount is still wanted");
  assert(!draftIsComplete(d), "and the screen has nothing to save");
});

test("one line", "a category is never guessed", () => {
  const d = one("1200 подарок бабушке");
  assertEqual(d.categoryId, null, "nothing in the line names a category");
  assert(d.missing.includes("category"), "the draft says the category is still wanted");
  assertEqual(d.amount, 1200, "the part it could read it did read");
  assertEqual(d.description, "подарок бабушке", "the rest became the note");
});

test("one line", "a category the family switched off cannot be matched", () => {
  const parked = {
    ...ctx,
    categories: ctx.categories.map((c) => (c.name === "Groceries" ? { ...c, isActive: false } : c)),
  };
  const d = parseOneLine("4200 groceries", parked);
  assertEqual(d.categoryId, null, "an inactive category is not offered");
  assert(d.missing.includes("category"), "and the draft says so");
});

test("one line", "several lines at once are several movements", () => {
  const pasted = [
    "# 15 ноября",
    "12.11 4200 groceries kaspi weekly shopping",
    "",
    "+15000 зарплата kaspi",
    "вчера 1200 такси",
  ].join("\n");
  const drafts = parseLines(pasted, ctx);
  assertEqual(drafts.length, 3, "blank lines and comments are not movements");
  assert(drafts.every(draftIsComplete), "each of the three carries an amount and a category");
  assertEqual(drafts[1].type, "income", "the plus survived the paste");
  assertEqual(drafts[2].date, "2026-11-14", "and the date word resolved per line");
});

test("one line", "only a complete draft becomes a row", () => {
  assertEqual(draftToTransaction(one("groceries"), ctx, { familyId: "fam", userId: "usr" }), null, "an empty draft saves nothing");
  const tx = draftToTransaction(one("12.11 4200 groceries kaspi weekly shopping"), ctx, {
    familyId: db.families[0].id,
    userId: db.users[0].id,
  })!;
  assert(tx !== null, "a complete draft becomes a movement");
  assertEqual(tx.familyId, db.families[0].id, "the row belongs to the family");
  assertEqual(tx.createdBy, db.users[0].id, "and to the person typing it");
  assertEqual(tx.categoryId, idOf("cat", "Groceries"), "the category it found");
  assertEqual(tx.amount, 4200, "the number it read");
  assertEqual(tx.recurrence, "none", "a hand written line is not recurring");
  assertEqual(tx.importKey ?? null, null, "and it is not a bank movement");
});

test("one line", "a saved row renders back to the same line", () => {
  const draft = one("12.11 4200 groceries kaspi weekly shopping");
  const tx = draftToTransaction(draft, ctx, { familyId: db.families[0].id, userId: db.users[0].id })!;
  const line = renderOneLine(tx, ctx);
  assertEqual(line, "2026-11-12 -4200 Groceries Kaspi Gold weekly shopping", `got ${line}`);
  const again = parseOneLine(line, ctx);
  assertEqual(again.amount, tx.amount, "the amount round trips");
  assertEqual(again.date, tx.date, "the date round trips");
  assertEqual(again.categoryId, tx.categoryId, "the category round trips");
  assertEqual(again.accountId, tx.accountId, "the account round trips");
  assertEqual(again.type, tx.type, "and so does the direction");
});

test("one line", "today is left out of a rendered line because it is the default", () => {
  const tx: Transaction = {
    id: "tx_today",
    familyId: db.families[0].id,
    categoryId: idOf("cat", "Transport"),
    accountId: idOf("acc", "Cash wallet"),
    createdBy: db.users[0].id,
    type: "expense",
    amount: 800,
    description: "bus",
    date: TODAY,
    recurrence: "none",
    isRecurring: false,
    importKey: null,
  };
  assertEqual(renderOneLine(tx, ctx), "-800 Transport Cash wallet bus", "no date, because today is implied");
});

test("one line", "the screen hint names what is still missing", () => {
  // ru-RU puts a thin non-breaking space between the digit groups, so the
  // expected string is built the same way the hint is built.
  const grouped = (1200).toLocaleString("ru-RU");
  assertEqual(draftSummary(one("1200 такси")), `2026-11-15 · -${grouped}`, "a complete draft shows only the reading");
  assert(draftSummary(one("такси")).includes("amount"), "an unpriced line says the amount is wanted");
  assert(draftSummary(one("1200 подарок")).includes("category"), "an uncategorised line says the category is wanted");
});

test("one line", "an empty line reads as nothing", () => {
  const d = one("   ");
  assertEqual(d.amount, null, "no amount");
  assertEqual(d.categoryId, null, "no category");
  assertEqual(d.date, TODAY, "today");
  assertEqual(d.description, "", "and no note");
});
