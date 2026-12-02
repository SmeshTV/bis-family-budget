/*
 * Gamification checks (Toktarov Alikhan).
 *
 * The habit is the hard part of a family budget: a person stops writing things
 * down for three weeks and every report goes empty. The dashboard therefore
 * shows points, a streak and badges, and a small leaderboard. A score nobody
 * can recompute is a manipulator, not a motivator, so these checks walk the
 * four rules the module states in its own header and prove the score is
 * derived, never stored.
 */
import { test, assert, assertEqual } from "./harness";
import { demoDb, movement } from "./fixtures";
import type { Budget, DB, Transaction, TxType } from "../src/types";
import { visibleTabs } from "../src/types";
import {
  activityFor,
  badgesFor,
  bestStreak,
  budgetOutcomes,
  familyGoal,
  leaderboard,
  loadGoal,
  saveGoal,
  shareSummary,
  streakOn,
  totalPoints,
} from "../src/gamify";

const db = demoDb();
const TODAY = "2026-11-15";
const PERIOD = "2026-11";
const OWNER = "usr_aigerim";
const ADMIN = "usr_dias";
const MEMBER = "usr_madina";
const VIEWER = "usr_bekzat";

function recorded(entries: Array<[string, string, number?, TxType?, string?]>): Transaction[] {
  return entries.map(([user, date, amount = 1000, type = "expense", categoryId], i) =>
    movement({ id: `tx_g${i}`, createdBy: user, date, amount, type, ...(categoryId ? { categoryId } : {}) }),
  );
}

function withRows(rows: Transaction[], budgets: Budget[] = []): DB {
  return { ...db, transactions: rows, budgets };
}

/* ------------------------------------------------------------------ points */

test("gamification", "every recorded movement is worth two points", () => {
  const days = activityFor(withRows(recorded([[OWNER, "2026-11-10"], [OWNER, "2026-11-10"], [OWNER, "2026-11-10"]])), OWNER);
  assertEqual(days.length, 1, "three movements on one day are one active day");
  assertEqual(days[0].movements, 3, "and all three are counted");
  assertEqual(days[0].points, 6, "three times two, first day, no multiplier yet");
});

test("gamification", "a day caps at ten movements", () => {
  const crowded = recorded(Array.from({ length: 25 }, (): [string, string] => [OWNER, "2026-11-10"]));
  const days = activityFor(withRows(crowded), OWNER);
  assertEqual(days[0].movements, 25, "the person really wrote twenty five lines");
  assertEqual(days[0].points, 20, "and the day still pays ten movements worth");
});

test("gamification", "the streak multiplies the day, it does not replace it", () => {
  const run = recorded([
    [OWNER, "2026-11-01"],
    [OWNER, "2026-11-02"],
    [OWNER, "2026-11-03"],
    [OWNER, "2026-11-04"],
  ]);
  const days = activityFor(withRows(run), OWNER);
  assertEqual(days.map((d) => d.points).join(","), "2,2,3,3", "1.0x for the first two days, 1.5x from the third");
  const long = recorded(Array.from({ length: 8 }, (_, i): [string, string] => [OWNER, `2026-11-${String(i + 1).padStart(2, "0")}`]));
  const lastDay = activityFor(withRows(long), OWNER);
  assertEqual(lastDay[lastDay.length - 1].points, 4, "2.0x once the run passes a week");
});

test("gamification", "a broken run starts the multiplier over", () => {
  const days = activityFor(withRows(recorded([[OWNER, "2026-11-01"], [OWNER, "2026-11-05"]])), OWNER);
  assertEqual(days.map((d) => d.points).join(","), "2,2", "two lonely days pay like two first days");
});

/* ----------------------------------------------------------------- streaks */

test("gamification", "the streak counts back from today", () => {
  const days = activityFor(withRows(recorded([[OWNER, "2026-11-13"], [OWNER, "2026-11-14"], [OWNER, "2026-11-15"]])), OWNER);
  assertEqual(streakOn(days, TODAY), 3, "three days in a row, today included");
  assertEqual(bestStreak(days), 3, "and the best run is the same");
});

test("gamification", "a missing today does not kill yesterday's run", () => {
  const days = activityFor(withRows(recorded([[OWNER, "2026-11-12"], [OWNER, "2026-11-13"], [OWNER, "2026-11-14"]])), OWNER);
  assertEqual(streakOn(days, TODAY), 3, "the person simply has not written yet today");
});

test("gamification", "a gap resets the current streak but not the record", () => {
  const days = activityFor(withRows(recorded([[OWNER, "2026-11-01"], [OWNER, "2026-11-02"], [OWNER, "2026-11-03"], [OWNER, "2026-11-14"]])), OWNER);
  assertEqual(streakOn(days, TODAY), 1, "today counts alone");
  assertEqual(bestStreak(days), 3, "and the three day run stays on the card");
  assertEqual(streakOn([], TODAY), 0, "a member who never wrote anything has no streak");
});

/* ------------------------------------------------------------------ budgets */

test("gamification", "a category inside its limit is kept, one over it is not", () => {
  const groceries = db.categories.find((c) => c.name === "Groceries")!;
  const transport = db.categories.find((c) => c.name === "Transport")!;
  const budgets: Budget[] = [
    { id: "bgt_1", familyId: db.families[0].id, categoryId: groceries.id, period: PERIOD, limitAmount: 5000 },
    { id: "bgt_2", familyId: db.families[0].id, categoryId: transport.id, period: PERIOD, limitAmount: 1000 },
  ];
  const rows = recorded([
    [OWNER, "2026-11-04", 4000],
    [ADMIN, "2026-11-06", 2500, "expense", transport.id],
  ]);
  const outcomes = budgetOutcomes(withRows(rows, budgets), PERIOD);
  assertEqual(outcomes.length, 2, "one row per budget of the month");
  assertEqual(outcomes.find((o) => o.categoryName === "Groceries")?.kept, true, "4000 of 5000 is kept");
  assertEqual(outcomes.find((o) => o.categoryName === "Transport")?.kept, false, "2500 of 1000 is over");
  assertEqual(outcomes.find((o) => o.categoryName === "Transport")?.used, 2500, "the used figure is the sum, not the last row");
});

test("gamification", "the month before is not measured against this month's limits", () => {
  const groceries = db.categories.find((c) => c.name === "Groceries")!;
  const budgets: Budget[] = [
    { id: "bgt_1", familyId: db.families[0].id, categoryId: groceries.id, period: "2026-10", limitAmount: 5000 },
  ];
  const rows = recorded([[OWNER, "2026-10-04", 4000], [OWNER, "2026-11-04", 9000]]);
  const october = budgetOutcomes(withRows(rows, budgets), "2026-10");
  assertEqual(october.length, 1, "only the October budget");
  assertEqual(october[0].kept, true, "and only October spending counts against it");
});

/* ---------------------------------------------------------------- badges */

test("gamification", "a badge reports how far the member still is", () => {
  const badges = badgesFor({
    movements: 50, streak: 4, bestStreak: 9, activeDays: 12,
    budgetKept: 3, budgetsTotal: 4, periodsCovered: 2, imported: 1,
  });
  const by = (id: string) => badges.find((b) => b.id === id)!;
  assertEqual(by("first-line").earned, true, "fifty movements is past the first one");
  assertEqual(by("week").earned, true, "the nine day record earns the week badge");
  assertEqual(by("collector").earned, false, "fifty of a hundred");
  assertEqual(by("collector").progress, 0.5, "and the bar says half");
  assertEqual(by("importer").earned, true, "one import is enough for the import badge");
  assertEqual(by("archivist").progress, 2 / 3, "two months of three");
  assert(badges.every((b) => b.progress >= 0 && b.progress <= 1), "a progress bar never runs past the box");
  assert(badges.every((b) => b.detail.length > 0), "every badge says what it took");
});

test("gamification", "an empty member earns nothing and is not told off", () => {
  const badges = badgesFor({
    movements: 0, streak: 0, bestStreak: 0, activeDays: 0,
    budgetKept: 0, budgetsTotal: 0, periodsCovered: 0, imported: 0,
  });
  assertEqual(badges.filter((b) => b.earned).length, 0, "no work, no badge");
  assertEqual(badges.every((b) => b.progress === 0), true, "every bar is empty");
  assert(badges.every((b) => Number.isFinite(b.progress)), "a zero budget total does not divide by zero");
});

/* ------------------------------------------------------------ leaderboard */

test("gamification", "the board lists the people who can record, not the viewer", () => {
  const board = leaderboard(db, TODAY, PERIOD);
  assertEqual(board.length, 3, `owner, admin and member, got ${board.map((r) => r.role).join(",")}`);
  assert(!board.some((r) => r.role === "viewer"), "a viewer cannot write, so a viewer is not ranked");
  assert(!board.some((r) => r.userId === VIEWER), "and that is the same person, named");
  assert(board.every((r) => r.name.length > 0), "every row is a person with a name");
});

test("gamification", "the board is ordered by points and the order is reproducible", () => {
  const board = leaderboard(withRows(recorded([
    [MEMBER, "2026-11-10"], [MEMBER, "2026-11-10"], [MEMBER, "2026-11-10"], [MEMBER, "2026-11-10"],
    [OWNER, "2026-11-11"], [OWNER, "2026-11-12"],
    [ADMIN, "2026-11-13"],
  ])), TODAY, PERIOD);
  assertEqual(board[0].name, "Madina Diaskyzy", "four movements on one day is the top");
  assert(board[0].points >= board[1].points, "and the list really is descending");
  const tied = leaderboard(withRows(recorded([[OWNER, "2026-11-10"], [ADMIN, "2026-11-10"]])), TODAY, PERIOD);
  assertEqual(tied[0].name.localeCompare(tied[1].name), -1, "equal scores are broken by name, so a refresh does not shuffle the board");
});

test("gamification", "the budget bonus is the same household figure for everyone", () => {
  const groceries = db.categories.find((c) => c.name === "Groceries")!;
  const budgets: Budget[] = [
    { id: "bgt_1", familyId: db.families[0].id, categoryId: groceries.id, period: PERIOD, limitAmount: 999999 },
  ];
  const board = leaderboard(withRows(recorded([[OWNER, "2026-11-10", 1000]]), budgets), TODAY, PERIOD);
  assert(board.every((r) => r.budgetKept === 1), "one budget, kept, counted for the whole household");
  assertEqual(board.find((r) => r.userId === ADMIN)?.points, 25, "a member with no movements gets the discipline bonus and nothing else");
  assertEqual(board.find((r) => r.userId === OWNER)?.points, 27, "the person who wrote gets two more for the movement");
});

test("gamification", "deleting a movement takes its points with it", () => {
  const rows = recorded([[OWNER, "2026-11-10"], [OWNER, "2026-11-11"]]);
  const before = totalPoints(activityFor(withRows(rows), OWNER));
  const after = totalPoints(activityFor(withRows(rows.slice(1)), OWNER));
  assertEqual(before, 4, "two days, two movements, no multiplier yet");
  assertEqual(after, 2, "one line less is exactly two points less");
});

/* ------------------------------------------------------------------ family */

test("gamification", "the goal is what is left of the month, not what was spent", () => {
  const rows = recorded([
    [OWNER, "2026-11-05", 300000, "income"],
    [OWNER, "2026-11-06", 120000],
    [ADMIN, "2026-11-07", 30000],
  ]);
  const goal = familyGoal(withRows(rows), PERIOD, 100000);
  assertEqual(goal.saved, 150000, "300000 in, 150000 out");
  assertEqual(goal.share, 1, "and the goal is passed, so the bar stops at full");
  assertEqual(goal.reached, true, "which is a success");
});

test("gamification", "without a goal the family is not called successful", () => {
  const rows = recorded([[OWNER, "2026-11-05", 300000, "income"], [OWNER, "2026-11-06", 120000]]);
  const open = familyGoal(withRows(rows), PERIOD);
  assertEqual(open.saved, 180000, "the saving is still shown");
  assertEqual(open.target, 0, "no goal was set");
  assertEqual(open.share, 0, "so there is no bar to fill");
  assertEqual(open.reached, false, "and nobody declares victory over an empty target");
  const behind = familyGoal(withRows(rows), PERIOD, 400000);
  assertEqual(behind.reached, false, "a real goal the family missed is missed");
  assertEqual(behind.share, 0.45, "and the bar says how far");
});

test("gamification", "a month with more spending than income is not a failure to report", () => {
  const rows = recorded([[OWNER, "2026-11-06", 120000], [OWNER, "2026-11-07", 40000]]);
  const goal = familyGoal(withRows(rows), PERIOD, 50000);
  assertEqual(goal.saved, -160000, "the family overspent, and the number says so");
  assertEqual(goal.share, 0, "the bar is empty, not negative");
});

test("gamification", "the score lives inside the dashboard, so no role gains a tab", () => {
  assertEqual(visibleTabs("member").length, 4, "a member still sees four tabs");
  assertEqual(visibleTabs("viewer").length, 4, "a viewer still sees four tabs");
  assertEqual(visibleTabs("owner").length, 5, "an owner still sees five");
  assert(!visibleTabs("owner").includes("games" as never), "gamification did not add a door");
});

/* ------------------------------------------------------- between households */

/** A second family on the same device, with one member who writes a lot. */
function rival(): { db: DB; familyId: string; userId: string } {
  const familyId = "fam_902";
  const userId = "usr_rival";
  const rows = [
    { ...db.families[0], id: familyId, name: "Rival family" },
  ];
  const people = [
    { ...db.users[0], id: userId, familyId, fullName: "Rival Person", role: "member" as const },
  ];
  const noisy = recorded([[userId, "2026-11-10"], [userId, "2026-11-10"], [userId, "2026-11-10"], [userId, "2026-11-11"]]).map((t) => ({ ...t, familyId }));
  const budgets = db.budgets.map((b) => ({ ...b, familyId }));
  return {
    db: { ...db, families: [...db.families, ...rows], users: [...db.users, ...people], transactions: [...noisy, ...db.transactions], budgets: [...budgets, ...db.budgets] },
    familyId,
    userId,
  };
}

test("gamification", "another household on the same device is not on this board", () => {
  const two = rival();
  const ours = leaderboard(two.db, TODAY, PERIOD, "ru", db.families[0].id);
  assert(!ours.some((r) => r.userId === two.userId), "the rival member is not ranked here");
  assertEqual(ours.length, 3, "this household still ranks its own three writers");
  const theirs = leaderboard(two.db, TODAY, PERIOD, "ru", two.familyId);
  assertEqual(theirs.length, 1, "the rival household ranks its own member");
  assertEqual(theirs[0].name, "Rival Person", "and the row is the right person");
});

test("gamification", "another family's spending cannot burn this family's limit", () => {
  const groceries = db.categories.find((c) => c.name === "Groceries")!;
  const budgets: Budget[] = [
    { id: "bgt_1", familyId: db.families[0].id, categoryId: groceries.id, period: PERIOD, limitAmount: 5000 },
    { id: "bgt_2", familyId: "fam_902", categoryId: groceries.id, period: PERIOD, limitAmount: 5000 },
  ];
  const rows = [
    recorded([[OWNER, "2026-11-04", 4000]])[0],
    { ...recorded([["usr_rival", "2026-11-04", 9000]])[0], familyId: "fam_902" },
  ];
  const ours = budgetOutcomes(withRows(rows, budgets), PERIOD, db.families[0].id);
  assertEqual(ours.length, 1, "only this household's budget is measured");
  assertEqual(ours[0].kept, true, "and the rival's 9000 never enters the sum");
  const shared = budgetOutcomes(withRows(rows, budgets), PERIOD);
  assertEqual(shared[0].kept, false, "without a household the two sums would have merged, which is why the screen always passes one");
});

test("gamification", "the goal is measured for the household looking at it", () => {
  const two = rival();
  const ours = familyGoal(two.db, PERIOD, 100000, db.families[0].id);
  const theirs = familyGoal(two.db, PERIOD, 100000, two.familyId);
  assert(theirs.saved <= 0, "the rival household only spent, so it saved nothing");
  assert(ours.saved > theirs.saved, "and this household's number is its own");
});

test("gamification", "a badge speaks the language of the person who earned it", () => {
  const input = { movements: 1, streak: 1, bestStreak: 1, activeDays: 1, budgetKept: 0, budgetsTotal: 0, periodsCovered: 0, imported: 0 };
  const ru = badgesFor(input, "ru").find((b) => b.id === "first-line")!;
  const kk = badgesFor(input, "kk").find((b) => b.id === "first-line")!;
  assert(ru.name !== kk.name, "the two boards do not print the same words");
  assert(kk.detail.includes("жиын"), "and the Kazakh card counts in Kazakh");
  assert(!/^[a-z_]/.test(ru.name), "a badge never shows its own key");
});

test("gamification", "a device without storage still has no goal, not a crash", () => {
  assertEqual(loadGoal("fam_001"), 0, "nothing was ever typed in here");
  assertEqual(saveGoal("fam_001", 250000), 250000, "the helper answers with the number it stored");
  assertEqual(saveGoal("fam_001", -5), 0, "a negative goal is cleared, not kept");
});

test("gamification", "the period result can be copied as one family message", () => {
  const rows = recorded([
    [OWNER, "2026-11-05", 300000, "income"],
    [OWNER, "2026-11-06", 120000],
    [ADMIN, "2026-11-07", 30000],
  ]);
  const scoped = withRows(rows);
  const board = leaderboard(scoped, TODAY, PERIOD, "ru", db.families[0].id);
  const text = shareSummary({ db: scoped, board, familyName: "Serik family", period: PERIOD, lang: "ru", currency: "KZT" });
  assert(text.includes("Serik family"), "the message names the household");
  assert(text.includes("2026-11"), "and the period it describes");
  assert(text.includes("Aigerim Serikkyzy"), "the real leaderboard name is used");
  assert(text.includes((150_000).toLocaleString("ru-RU")), "the net result is the same number as the card");
  assert(!text.includes("usr_"), "no internal ids are copied into a chat");
});
