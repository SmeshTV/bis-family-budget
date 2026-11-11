/*
 * Duplicate control (Baidildanov Almansur).
 *
 * The fingerprint is the only place that answers "have we recorded this before",
 * so these cases pin it down: what changes a key, what must not change it, and
 * what the plan says when a group of identical movements exists.
 */
import { readFileSync } from "node:fs";
import { test, assert, assertEqual } from "./harness";
import { demoDb, movement } from "./fixtures";
import {
  dedupePlan,
  duplicateGroups,
  fingerprint,
  hasDuplicate,
  importKeyFor,
  normaliseDescription,
} from "../src/dedupe";
import { analyzeBankImport, importDrafts } from "../src/import";
import { KASPI_CSV } from "../src/samples";
import type { Transaction } from "../src/types";

const base = demoDb();
const first = movement({ id: "dup_a", description: "Magnum Cash and Market", amount: 23480, date: "2026-11-02" });

test("duplicates", "the same movement hashes the same way twice", () => {
  const again = movement({ id: "dup_b", description: "Magnum Cash and Market", amount: 23480, date: "2026-11-02" });
  assertEqual(fingerprint(first), fingerprint(again), "identical facts, identical key");
});

test("duplicates", "noise in the description does not hide a duplicate", () => {
  const messy = movement({ id: "dup_c", description: "  MAGNUM   cash&market ", amount: 23480, date: "2026-11-02" });
  assertEqual(fingerprint(first), fingerprint(messy), "case, punctuation and spacing are ignored");
  assertEqual(normaliseDescription("  KBTU  Обучение! "), "kbtu обучение", "normalisation is what it says");
});

test("duplicates", "coins, not rounding: 1234.5 and 1234.50 are one amount", () => {
  const a = movement({ id: "amt_a", amount: 1234.5 });
  const b = movement({ id: "amt_b", amount: 1234.5 });
  assertEqual(fingerprint(a), fingerprint(b), "same money");
  const c = movement({ id: "amt_c", amount: 1234.51 });
  assert(fingerprint(a) !== fingerprint(c), "one tenge more is a different movement");
});

test("duplicates", "the four facts that make a movement are the four that change its key", () => {
  const byDate = movement({ id: "d", date: "2026-11-03", description: first.description, amount: first.amount, accountId: first.accountId });
  const byAccount = movement({ id: "e", date: first.date, description: first.description, amount: first.amount, accountId: base.accounts[1].id });
  const byType = movement({ id: "f", date: first.date, description: first.description, amount: first.amount, accountId: first.accountId, type: "income" });
  assert(fingerprint(first) !== fingerprint(byDate), "a different day is a different payment");
  assert(fingerprint(first) !== fingerprint(byAccount), "a different account is a different payment");
  assert(fingerprint(first) !== fingerprint(byType), "money in is not money out");
});

test("duplicates", "re-classifying a payment does not make it a second payment", () => {
  const recategorised = movement({ id: "g", categoryId: base.categories[4].id, description: first.description, amount: first.amount, date: first.date });
  assertEqual(fingerprint(first), fingerprint(recategorised), "the category is outside the key on purpose");
});

test("duplicates", "a group of identical rows keeps the oldest and drops the rest", () => {
  const newer = movement({ id: "dup_z", description: "Magnum Cash and Market", amount: 23480, date: "2026-11-02" });
  const rows: Transaction[] = [newer, first];
  const groups = duplicateGroups(rows);
  assertEqual(groups.length, 1, "one group of doubles");
  assertEqual(groups[0].rows.length, 2, "two rows inside it");
  assertEqual(groups[0].keeperId, first.id, "the row with the earlier date and smaller id survives");
  const plan = dedupePlan(rows);
  assertEqual(plan.keep.length, 1, "one row is kept");
  assertEqual(plan.drop.length, 1, "one row is dropped");
  assertEqual(plan.overstatement, 23480, "the double count would have added 23 480 tenge");
});

test("duplicates", "a clean ledger produces an empty plan", () => {
  const plan = dedupePlan(base.transactions);
  assertEqual(plan.groups.length, 0, `the demo dataset holds no doubles, found ${plan.groups.length}`);
  assertEqual(plan.drop.length, 0, "nothing to drop");
  assertEqual(plan.overstatement, 0, "no money double counted");
});

test("duplicates", "the store guard sees what the database index would see", () => {
  const rows: Transaction[] = [first];
  assert(hasDuplicate(rows, first), "the same row again is refused");
  assert(!hasDuplicate(rows, movement({ id: "h", description: "Other shop", amount: 990, date: "2026-11-04" })), "a different payment is allowed");
});

test("duplicates", "the key written into import_key equals the key the index guards", () => {
  assertEqual(importKeyFor(first), fingerprint(first), "import_key is the fingerprint");
  assert(/^fp_[0-9a-f]{8}$/.test(fingerprint(first)), `the key looks like a hash, got ${fingerprint(first)}`);
});

test("duplicates", "a repeated import inserts rows only the first time", () => {
  const ctx = { familyId: base.families[0].id, createdBy: base.users[0].id };
  const preview = analyzeBankImport(KASPI_CSV, base, ctx);
  const drafts = importDrafts(preview, ctx).map((d, i) => ({ ...d, id: `imp_${i}` }));
  const ledger = [...base.transactions, ...drafts];

  // The same upload a second time, against the ledger it just produced.
  const again = analyzeBankImport(KASPI_CSV, { ...base, transactions: ledger }, ctx);
  assertEqual(again.counts.new, 0, "the second pass accepts nothing");
  assertEqual(
    duplicateGroups(ledger).reduce((s, g) => s + g.rows.length - 1, 0),
    0,
    "the ledger after one import holds no duplicate keys",
  );
});

test("duplicates", "the database is told the same rule as the application", () => {
  const schema = readFileSync(new URL("../supabase/schema.sql", import.meta.url), "utf8");
  assert(/import_key\s+text/i.test(schema), "transactions carries import_key");
  assert(/create unique index[^;]*transactions\(family_id, import_key\)[^;]*where import_key is not null/is.test(schema), "a partial unique index guards the key");
  assert(/on conflict \(family_id, import_key\)[^;]*do nothing/is.test(schema), "import_movements() skips a colliding row instead of failing");
});
