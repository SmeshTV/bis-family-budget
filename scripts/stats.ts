/*
 * The numbers quoted in docs/checklist_filter_search_budget.md,
 * docs/bank_import_analysis.md and docs/Task13_each_member_did_EN_RU.md,
 * printed from the real demo dataset instead of typed by hand. Run it with:
 *
 *   npx esbuild scripts/stats.ts --bundle --format=esm --platform=node --outfile=.build/stats.mjs
 *   node .build/stats.mjs
 *
 * or, simpler, `npm run docs:stats`.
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
import { parseLines, draftIsComplete, type OneLineContext } from "../src/oneLine";
import { statementFileKind, statementTextFromBytes, textToGrid, writeWorkbook } from "../src/xlsx";
import { categoryTotals, ledgerOf, placeList } from "../src/shops";
import { activityFor, badgesFor, bestStreak, budgetOutcomes, familyGoal, leaderboard, streakOn, totalPoints } from "../src/gamify";
import { memberStatistics, memberStatus } from "../src/personalStats";
import { memberActivities } from "../src/activity";
import { overspendWarning } from "../src/overspend";
import { hintsForDraft, applySmartHint } from "../src/hints";
import { putCategoryChoice, recalledCategory } from "../src/categoryMemory";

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

/* ------------------------------------------------------------------ this week */

const FAMILY = db.families[0].id;
const CURRENCY = db.families[0].currency;
const catName = (id: string | null) => db.categories.find((c) => c.id === id)?.name ?? "-";
const accName = (id: string | null) => db.accounts.find((a) => a.id === id)?.name ?? "-";

console.log("\n--- one line per movement");
const lineCtx: OneLineContext = {
  categories: db.categories,
  accounts: db.accounts,
  today: "2026-11-12",
  defaultAccountId: db.accounts.find((a) => a.name === "Cash wallet")!.id,
};
const lines = [
  "12.11 4200 продукты каспи weekly shopping",
  "today 1200 taxi",
  "05/11 +280000 зарплата",
  "monday 3500 аптека",
  "кофе",
];
for (const line of parseLines(lines.join("\n"), lineCtx)) {
  console.log(
    `${line.raw.padEnd(38)} ${line.date} ${line.type === "expense" ? "-" : "+"}${String(line.amount ?? "?").padEnd(8)} ` +
      `${catName(line.categoryId).padEnd(14)} ${accName(line.accountId).padEnd(15)} ` +
      `${draftIsComplete(line) ? "complete" : "missing: " + line.missing.join(",")}`,
  );
}
console.log(`lines typed=${lines.length} complete=${parseLines(lines.join("\n"), lineCtx).filter(draftIsComplete).length}`);

console.log("\n--- statements as spreadsheets");
const grid = textToGrid(KASPI_CSV);
const bytes = writeWorkbook([{ name: "Kaspi Gold", rows: grid }]);
const back = statementTextFromBytes(bytes, "kaspi-statement.xlsx");
const fromXlsx = parseBankStatement(back.text);
const kaspiTotal = kaspi.rows.reduce((s, r) => s + (r.direction === "expense" ? r.amount : 0), 0);
const xlsxTotal = fromXlsx.rows.reduce((s, r) => s + (r.direction === "expense" ? r.amount : 0), 0);
console.log(`kaspi csv rows=${kaspi.rows.length} total=${kaspiTotal.toFixed(2)} | same file as .xlsx bytes=${bytes.length} rows=${fromXlsx.rows.length} total=${xlsxTotal.toFixed(2)} identical=${kaspiTotal === xlsxTotal && kaspi.rows.length === fromXlsx.rows.length}`);
console.log(`problems reading that workbook: ${back.problems.length}`);
const ole2 = new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0, 0, 0, 0]);
console.log(`legacy .xls kind=${statementFileKind("bank.xls", ole2)} (refused with an instruction, never guessed)`);

console.log("\n--- shops, from the same ledger the reports use");
const ledger = ledgerOf(db, FAMILY);
const places = placeList(ledger);
const shopSpend = places.reduce((s, p) => s + p.total, 0);
const ledgerSpend = ledger.filter((r) => r.type === "expense").reduce((s, r) => s + r.amount, 0);
console.log(`movements in the ledger=${ledger.length} distinct shops=${places.length} shop_total=${shopSpend.toFixed(2)} ledger_expense=${ledgerSpend.toFixed(2)} equal=${shopSpend === ledgerSpend}`);
for (const p of places.slice(0, 5)) {
  console.log(`${p.name.padEnd(22)} ${CURRENCY} ${p.total.toFixed(0).padStart(8)} visits=${String(p.visits).padStart(2)} last=${p.lastDate} categories=${p.categoryNames.join(",")}`);
}
const cats = categoryTotals(ledger);
console.log(`categories in the list=${cats.length}`);
for (const c of cats.slice(0, 3)) console.log(`${c.name.padEnd(22)} share=${(c.share * 100).toFixed(1)}% total=${c.total.toFixed(2)}`);

console.log("\n--- gamification on the demo ledger");
const TODAY = "2026-11-16";
const PERIOD = "2026-11";
const board = leaderboard(db, TODAY, PERIOD, "ru", FAMILY);
const outcomes = budgetOutcomes(db, PERIOD, FAMILY);
const kept = outcomes.filter((o) => o.kept).length;
console.log(`budgets for ${PERIOD}=${outcomes.length} kept=${kept} over=${outcomes.length - kept} discipline bonus=${kept * 25} points, the same for every member`);
for (const row of board) {
  const days = activityFor(db, row.userId);
  console.log(
    `${row.name.padEnd(20)} points=${String(row.points).padStart(4)} movements=${String(row.movements).padStart(3)} ` +
      `active_days=${String(row.activeDays).padStart(2)} best_streak=${String(row.bestStreak).padStart(2)} ` +
      `streak_today=${String(streakOn(days, TODAY)).padStart(2)} badges=${row.badges.filter((b) => b.earned).length}/${row.badges.length}`,
  );
}
const owner = db.users.find((u) => u.role === "owner")!;
const ownerDays = activityFor(db, owner.id);
console.log(`owner activity: ${ownerDays.length} days written, ${totalPoints(ownerDays)} points from recording alone, longest run ${bestStreak(ownerDays)} days`);
console.log(`badges a member can earn=${badgesFor({ movements: 35, streak: 0, bestStreak: 8, activeDays: 27, budgetKept: kept, budgetsTotal: outcomes.length, periodsCovered: 6, imported: 11 }, "ru").length}`);
const goal = familyGoal(db, PERIOD, undefined, FAMILY);
console.log(`${PERIOD}: income-spent saved=${goal.saved} target=${goal.target} reached=${goal.reached} (no goal typed, so nothing is called a success)`);

console.log("\n--- one household cannot see another");
console.log(`board for this device=${board.length} members, board asked for a family that is not here=${leaderboard(db, TODAY, PERIOD, "ru", "fam_does_not_exist").length}`);
console.log(`shops of a second family on the same database=${ledgerOf(db, "fam_does_not_exist").length} rows`);
console.log(`budget limits measured for the wrong family=${budgetOutcomes(db, PERIOD, "fam_does_not_exist").length}`);

console.log("\n--- personal status and statistics");
for (const user of db.users.filter((row) => row.familyId === FAMILY)) {
  const stats = memberStatistics(db, user.id, PERIOD);
  if (!stats) continue;
  const flow = stats.income + stats.expense;
  const incomeShare = flow > 0 ? Math.round(stats.income / flow * 100) : 0;
  console.log(
    `${stats.name.padEnd(20)} status=${memberStatus(db, user.id, PERIOD)!.padEnd(8)} ` +
      `income=${String(stats.income).padStart(7)} expense=${String(stats.expense).padStart(7)} ` +
      `net=${String(stats.net).padStart(7)} movements=${String(stats.movements).padStart(2)} ` +
      `active_days=${String(stats.activeDays).padStart(2)} imported=${String(stats.imported).padStart(2)} ` +
      `income_share=${String(incomeShare).padStart(3)}% top=${catName(stats.topCategoryId)}`,
  );
}
console.log(`personal rows read for an unknown member=${memberStatistics(db, "member_does_not_exist", PERIOD)}`);

console.log("\n--- smart suggestions from existing movements");
const hintDraft = parseLines(lines[0], lineCtx)[0];
const smartHints = hintsForDraft(db, FAMILY, hintDraft);
for (const hint of smartHints) {
  console.log(`${hint.kind.padEnd(9)} value=${String(hint.value).padEnd(12)} evidence=${String(hint.count).padStart(2)} reason=${hint.reason}`);
}
const accountHint = smartHints.find((hint) => hint.kind === "account");
if (accountHint) {
  const before = hintDraft.accountId;
  const after = applySmartHint(hintDraft, accountHint, db.categories).accountId;
  console.log(`explicit account suggestion: ${accName(before)} -> ${accName(after)}`);
}

console.log("\n--- category memory is a suggestion only");
const memory = putCategoryChoice({}, "Магнит", groceries.id, "expense", db.categories, "2026-11-16T09:00:00.000Z");
const recalled = recalledCategory(memory, "Магнит", "expense", db.categories);
console.log(`saved choices=${Object.keys(memory).length} recalled=${recalled?.name ?? "-"} wrong_type=${recalledCategory(memory, "Магнит", "income", db.categories)?.name ?? "-"}`);
console.log(`demo ledger unchanged=${all.length} transactions`);

console.log("\n--- overspend warning lands before the row does");
const groceryBudget = db.budgets.find((b) => b.categoryId === groceries.id && b.period === PERIOD);
if (groceryBudget) {
  const spent = db.transactions
    .filter((t) => t.type === "expense" && t.categoryId === groceries.id && t.date.slice(0, 7) === PERIOD)
    .reduce((s, t) => s + t.amount, 0);
  const fills = overspendWarning(db, { type: "expense", amount: groceryBudget.limitAmount - spent, date: `${PERIOD}-27`, categoryId: groceries.id });
  const breaks = overspendWarning(db, { type: "expense", amount: groceryBudget.limitAmount - spent + 1, date: `${PERIOD}-27`, categoryId: groceries.id });
  console.log(`Groceries ${PERIOD}: spent=${spent} limit=${groceryBudget.limitAmount}`);
  console.log(`filling the limit exactly warns=${fills !== null}; one tenge more warns=${breaks !== null}${breaks ? `, over_by=${breaks.overBy}` : ""}`);
}
console.log(`income never warns=${overspendWarning(db, { type: "income", amount: 999_999_999, date: `${PERIOD}-27`, categoryId: groceries.id }) === null}`);

console.log("\n--- smart hint for the most-used category");
const plainDraft = parseLines("12.11 4200 Zhorjian mystery store", lineCtx)[0];
const plain = hintsForDraft(db, FAMILY, plainDraft).find((h) => h.kind === "frequent_category");
console.log(`merchant matches nothing, frequent hint=${plain?.label ?? "-"} evidence=${plain?.count ?? 0}`);

console.log("\n--- activity and the retention clock");
for (const a of memberActivities(db, FAMILY, {}, "2027-06-01")) {
  console.log(`${a.name.padEnd(20)} last=${a.lastAction} days_idle=${String(a.daysIdle).padStart(3)} level=${a.level}`);
}
console.log(`on the demo day itself=${memberActivities(db, FAMILY, {}, TODAY).map((a) => a.level).join(",")}`);
