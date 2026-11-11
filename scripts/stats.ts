/*
 * The numbers quoted in docs/checklist_filter_search_budget.md and
 * docs/bank_import_analysis.md, printed from the real demo dataset instead of
 * typed by hand. Run it with:
 *
 *   npx esbuild scripts/stats.ts --bundle --format=esm --platform=node --outfile=.build/stats.mjs
 *   node .build/stats.mjs
 */
import { buildSeedDb } from "../src/seed";
import {
  EMPTY_FILTER,
  applyFilters,
  budgetStateCounts,
  describeFilter,
  starterPresets,
  type FilterState,
} from "../src/filters";
import { parseBankStatement, suggestMapping } from "../src/import";
import { KASPI_CSV, HALYK_CSV, FREEDOM_CSV, GENERIC_CSV } from "../src/samples";
import { dedupePlan } from "../src/dedupe";

const db = buildSeedDb();
const all = db.transactions;

const count = (label: string, value: number | string) => console.log(`${label.padEnd(34)} ${value}`);

console.log("--- dataset");
count("transactions", all.length);
count("income", all.filter((t) => t.type === "income").length);
count("expense", all.filter((t) => t.type === "expense").length);
count("categories", db.categories.length);
count("budget rows", db.budgets.length);
count("tags", db.tags.length);

console.log("\n--- single rules on the demo ledger");
const withFilter = (patch: Partial<FilterState>) => applyFilters(db, { ...EMPTY_FILTER, ...patch }).length;
count("type = expense", withFilter({ type: "expense" }));
count("type = income", withFilter({ type: "income" }));
const groceries = db.categories.find((c) => /^grocer/i.test(c.name))!;
count(`category = ${groceries.name}`, withFilter({ categoryId: groceries.id }));
const firstMember = db.users[1]!;
count(`member = ${firstMember.fullName}`, withFilter({ memberId: firstMember.id }));
const weekly = db.tags.find((t) => /weekly/i.test(t.label));
if (weekly) count(`tag = #${weekly.label}`, withFilter({ tagId: weekly.id }));
count("period 2026-10", withFilter({ from: "2026-10-01", to: "2026-10-31" }));
count("amount >= 30 000", withFilter({ minAmount: "30000" }));
count("amount <= 29 999.99", withFilter({ maxAmount: "29999.99" }));
count("amount >= 20 000 (preset)", withFilter({ type: "expense", minAmount: "20000" }));
count("term = taxi", withFilter({ term: "taxi" }));
count("term = magnit", withFilter({ term: "magnit" }));
count("term = Dias", withFilter({ term: "dias" }));

console.log("\n--- combined rules");
count("expense + groceries", withFilter({ type: "expense", categoryId: groceries.id }));
count("october + expense", withFilter({ from: "2026-10-01", to: "2026-10-31", type: "expense" }));
count("groceries + magnit", withFilter({ categoryId: groceries.id, term: "magnit" }));
count("expense + groceries + over", withFilter({ type: "expense", categoryId: groceries.id, budgetState: "over" }));
count("near + min 20 000", withFilter({ budgetState: "near", minAmount: "20000" }));

console.log("\n--- budget states over the whole ledger");
const states = budgetStateCounts(db, all);
for (const [k, v] of Object.entries(states)) count(k, v);

console.log("\n--- chips");
const chipState: FilterState = {
  ...EMPTY_FILTER,
  type: "expense",
  categoryId: groceries.id,
  term: "magnit",
  minAmount: "5000",
};
count("rows for four rules", applyFilters(db, chipState).length);
console.log(describeFilter(db, chipState).join(" | "));

console.log("\n--- starter presets");
for (const p of starterPresets(db)) count(p.name, applyFilters(db, p.state).length);

console.log("\n--- bank statements");
for (const [name, text] of [["kaspi", KASPI_CSV], ["halyk", HALYK_CSV], ["freedom", FREEDOM_CSV], ["generic", GENERIC_CSV]] as const) {
  const parsed = parseBankStatement(text);
  const expenses = parsed.rows.filter((r) => r.direction === "expense").length;
  const income = parsed.rows.filter((r) => r.direction === "income").length;
  const mapped = parsed.rows.filter((r) => suggestMapping(r, db, parsed.format).confident).length;
  const sum = parsed.rows.reduce((s, r) => s + (r.direction === "expense" ? r.amount : 0), 0);
  console.log(
    `${name.padEnd(9)} format=${parsed.format.padEnd(8)} rows=${String(parsed.rows.length).padStart(2)} ` +
      `exp=${expenses} inc=${income} keyword=${mapped}/${parsed.rows.length} ` +
      `expense_total=${sum.toFixed(2)} problems=${parsed.problems.length}`,
  );
}

console.log("\n--- duplicate control");
const kaspi = parseBankStatement(KASPI_CSV);
const asTx = kaspi.rows.map((r, i) => ({
  id: `row_${i}`,
  familyId: db.families[0].id,
  categoryId: groceries.id,
  accountId: db.accounts[0].id,
  createdBy: db.users[0].id,
  type: r.direction,
  amount: r.amount,
  description: r.description,
  date: r.date,
  recurrence: "none" as const,
  isRecurring: false,
}));
const plan = dedupePlan(asTx);
console.log(`kaspi file rows=${kaspi.rows.length} groups=${plan.groups.length} drop=${plan.drop.length} overstatement=${plan.overstatement}`);
console.log(`clean ledger groups=${dedupePlan(all).groups.length}`);
