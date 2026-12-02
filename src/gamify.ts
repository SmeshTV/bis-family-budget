/*
 * Gamification (Toktarov Alikhan).
 *
 * A family budget app fails for one reason: nobody writes anything down for
 * three weeks and then the reports are empty. The plan for this part was to
 * make the habit itself visible, so the dashboard shows points, a streak and
 * badges, and a small leaderboard of who in the household is actually keeping
 * the books.
 *
 * The rules are stated out loud and are deliberately boring, because a score
 * a person cannot explain is not a motivator, it is a manipulator:
 *
 *   1. every movement a member records is worth 2 points, and a day is capped
 *      at 10 movements, so ten lines a week beats nothing and 500 lines of
 *      spam does not beat a real month;
 *   2. a day with at least one movement keeps the streak alive, and the streak
 *      multiplies the day's points: 1.0 below three days, 1.5 up to a week,
 *      2.0 after that;
 *   3. keeping a category inside its budget for the month is worth 25 points,
 *      and going over is worth nothing — the family is never punished for
 *      recording a bad month, only for hiding it;
 *   4. badges are earned, never bought, and each one says what it took;
 *   5. the household goal is saved money, income minus spending, so the team
 *      row and the personal rows measure the same thing.
 *
 * All of it is computed from the movements already in the store. Nothing is
 * written, no table, no server call: delete a movement and its points go with
 * it, which is the only honest way a score can behave.
 */
import type { DB, Lang, Role } from "./types";
import { can } from "./types";
import { translate } from "./i18n";
import { formatMoney } from "./selectors";

export interface DayActivity {
  date: string;
  movements: number;
  /** Points actually awarded, after the daily cap and the streak multiplier. */
  points: number;
}

export interface Badge {
  id: string;
  name: string;
  /** 0..1; a badge at 0.6 tells the person how far is left, which is the point. */
  progress: number;
  detail: string;
  earned: boolean;
}

export interface MemberScore {
  userId: string;
  name: string;
  role: Role;
  points: number;
  movements: number;
  /** Days in a row, counting back from the requested day, with at least one movement. */
  streak: number;
  /** Longest run this member ever had, so a broken streak still shows effort. */
  bestStreak: number;
  activeDays: number;
  budgetKept: number;
  budgetsTotal: number;
  badges: Badge[];
}

export interface FamilyGoal {
  period: string;
  target: number;
  saved: number;
  share: number;
  reached: boolean;
}

const POINTS_PER_MOVEMENT = 2;
const DAILY_CAP = 10;
const BUDGET_KEPT_POINTS = 25;

function dayPoints(movements: number, streakPosition: number): number {
  const base = Math.min(movements, DAILY_CAP) * POINTS_PER_MOVEMENT;
  const multiplier = streakPosition >= 7 ? 2 : streakPosition >= 3 ? 1.5 : 1;
  return Math.round(base * multiplier);
}

/** Every day a member recorded something, oldest first, with the points earned. */
export function activityFor(db: DB, userId: string): DayActivity[] {
  const byDay = new Map<string, number>();
  for (const tx of db.transactions) {
    if (tx.createdBy !== userId) continue;
    byDay.set(tx.date, (byDay.get(tx.date) ?? 0) + 1);
  }
  const days = Array.from(byDay.entries())
    .map(([date, movements]) => ({ date, movements }))
    .sort((a, b) => a.date.localeCompare(b.date));
  let run = 0;
  return days.map((day, i) => {
    const previous = i > 0 ? days[i - 1].date : "";
    run = previous && diffDays(previous, day.date) === 1 ? run + 1 : 1;
    return { ...day, points: dayPoints(day.movements, run) };
  });
}

function diffDays(from: string, to: string): number {
  const a = Date.parse(`${from}T00:00:00Z`);
  const b = Date.parse(`${to}T00:00:00Z`);
  return Math.round((b - a) / 86_400_000);
}

/**
 * The streak counting back from `today`. A member who writes on the 5th and
 * the 6th and stops has a streak of two on the 6th and zero on the 8th, but
 * the best streak stays on the card, because that is what actually happened.
 */
export function streakOn(days: DayActivity[], today: string): number {
  const dates = new Set(days.map((d) => d.date));
  let streak = 0;
  let cursor = today;
  // The person may not have written anything yet today; yesterday still counts.
  if (!dates.has(cursor)) {
    cursor = shiftDate(cursor, -1);
    if (!dates.has(cursor)) return 0;
  }
  while (dates.has(cursor)) {
    streak += 1;
    cursor = shiftDate(cursor, -1);
  }
  return streak;
}

export function bestStreak(days: DayActivity[]): number {
  let best = 0;
  let run = 0;
  let previous = "";
  for (const day of days) {
    run = previous && diffDays(previous, day.date) === 1 ? run + 1 : 1;
    if (run > best) best = run;
    previous = day.date;
  }
  return best;
}

export function totalPoints(days: DayActivity[]): number {
  return days.reduce((sum, day) => sum + day.points, 0);
}

/* ---------------------------------------------------------------- budgets */

export interface BudgetOutcome {
  categoryId: string;
  categoryName: string;
  limit: number;
  used: number;
  kept: boolean;
}

/**
 * One row per budget the household set for the month, with the verdict. The
 * optional family id matters as soon as a device holds more than one
 * household: another family's spending cannot burn this family's limit.
 */
export function budgetOutcomes(db: DB, period: string, familyId?: string): BudgetOutcome[] {
  const spent = new Map<string, number>();
  for (const tx of db.transactions) {
    if (familyId && tx.familyId !== familyId) continue;
    if (tx.type !== "expense" || !tx.date.startsWith(period)) continue;
    spent.set(tx.categoryId, (spent.get(tx.categoryId) ?? 0) + tx.amount);
  }
  return db.budgets
    .filter((b) => b.period === period && (!familyId || b.familyId === familyId))
    .map((b) => {
      const used = spent.get(b.categoryId) ?? 0;
      return {
        categoryId: b.categoryId,
        categoryName: db.categories.find((c) => c.id === b.categoryId)?.name ?? "",
        limit: b.limitAmount,
        used,
        kept: used <= b.limitAmount,
      };
    });
}

/** The month that belongs to a day, so the streak and the budget use one clock. */
function shiftDate(iso: string, days: number): string {
  const ms = Date.parse(`${iso}T00:00:00Z`) + days * 86_400_000;
  return new Date(ms).toISOString().slice(0, 10);
}

/* ----------------------------------------------------------------- badges */

/**
 * The badge set. Each entry says what it took and how far the member is, so
 * the screen never has to invent a description, and a defence can read the rule
 * straight off the list. The words come from the same dictionary the rest of
 * the app uses, so a Kazakh household is not handed English trophies.
 */
export function badgesFor(input: {
  movements: number;
  streak: number;
  bestStreak: number;
  activeDays: number;
  budgetKept: number;
  budgetsTotal: number;
  periodsCovered: number;
  imported: number;
}, lang: Lang = "ru"): Badge[] {
  const pct = (value: number, target: number): number => Math.max(0, Math.min(1, target <= 0 ? 0 : value / target));
  const make = (id: string, value: number, target: number): Badge => ({
    id,
    name: translate(lang, `badge_${id}`),
    progress: pct(value, target),
    detail: `${value}/${target} ${translate(lang, `badge_${id}_unit`)}`,
    earned: value >= target,
  });
  return [
    make("first-line", input.movements, 1),
    make("week", input.bestStreak, 7),
    make("month-tracker", input.activeDays, 26),
    make("budget-keeper", input.budgetKept, Math.max(1, input.budgetsTotal)),
    make("collector", input.movements, 100),
    make("importer", input.imported, 1),
    make("archivist", input.periodsCovered, 3),
  ];
}

/* -------------------------------------------------------------- leaderboard */

/**
 * Who keeps the books. Members of the household only; a viewer cannot record
 * anything, so a viewer is not on the board. Ties are broken by movements,
 * then by name, so the order is reproducible and never argues with itself.
 */
export function leaderboard(db: DB, today: string, period: string, lang: Lang = "ru", familyId?: string): MemberScore[] {
  const outcomes = budgetOutcomes(db, period, familyId);
  // Staying inside a budget is a household fact, not a personal one: any
  // member's movement can push a category over its limit. So the discipline
  // bonus is the same for everyone, and what actually ranks people is the
  // activity they did themselves.
  const budgetKept = outcomes.filter((o) => o.kept).length;
  const rows = db.users
    .filter((user) => can(user.role, "addTransaction") && (!familyId || user.familyId === familyId))
    .map((user) => {
      const days = activityFor(db, user.id);
      const movements = db.transactions.filter((t) => t.createdBy === user.id);
      const imported = movements.filter((t) => (t.importKey ?? "") !== "").length;
      const periods = new Set(movements.map((t) => t.date.slice(0, 7)));
      const score: MemberScore = {
        userId: user.id,
        name: user.fullName,
        role: user.role,
        points: totalPoints(days) + budgetKept * BUDGET_KEPT_POINTS,
        movements: movements.length,
        streak: streakOn(days, today),
        bestStreak: bestStreak(days),
        activeDays: days.length,
        budgetKept,
        budgetsTotal: outcomes.length,
        badges: [],
      };
      score.badges = badgesFor({
        movements: score.movements,
        streak: score.streak,
        bestStreak: score.bestStreak,
        activeDays: score.activeDays,
        budgetKept: score.budgetKept,
        budgetsTotal: score.budgetsTotal,
        periodsCovered: periods.size,
        imported,
      }, lang);
      return score;
    });
  return rows.sort((a, b) => b.points - a.points || b.movements - a.movements || a.name.localeCompare(b.name));
}

/* ------------------------------------------------------------- family goal */

/**
 * The household row. The goal is what the family decided to save for the
 * month. With no goal set the card still shows what was saved, but it is not
 * called a success, because nothing was asked of the family.
 */
export function familyGoal(db: DB, period: string, target?: number, familyId?: string): FamilyGoal {
  let income = 0;
  let spent = 0;
  for (const tx of db.transactions) {
    if (familyId && tx.familyId !== familyId) continue;
    if (!tx.date.startsWith(period)) continue;
    if (tx.type === "income") income += tx.amount;
    else spent += tx.amount;
  }
  const saved = income - spent;
  const goal = target ?? 0;
  return {
    period,
    target: goal,
    saved,
    share: goal > 0 ? Math.max(0, Math.min(1, saved / goal)) : 0,
    reached: goal > 0 && saved >= goal,
  };
}

/* ------------------------------------------------------------ goal storage */

const GOAL_KEY = "family-budget:goal:";

/**
 * The month's savings target is a decision, not money: it changes nothing in
 * the ledger. So it is kept on the device, next to the saved filter presets,
 * instead of asking the database for a table it does not need. The number the
 * card divides by is the number that was typed in, and clearing it clears the
 * claim of success.
 */
export function loadGoal(familyId: string): number {
  try {
    return Math.max(0, Number(localStorage.getItem(GOAL_KEY + familyId)) || 0);
  } catch {
    return 0;
  }
}

export function saveGoal(familyId: string, amount: number): number {
  const value = Math.max(0, Math.round(amount));
  try {
    if (value === 0) localStorage.removeItem(GOAL_KEY + familyId);
    else localStorage.setItem(GOAL_KEY + familyId, String(value));
  } catch {
    // A private window without storage still gets the goal for this session.
  }
  return value;
}

/* ------------------------------------------------------------ share summary */

/**
 * Alikhan's small follow-up: the family result is useful outside the app too.
 * This turns the same scoreboard and the same period totals into one message a
 * person can paste into their family chat. It writes nothing and sends nothing
 * by itself, so copying it is always an explicit action.
 */
export function shareSummary(input: {
  db: DB;
  board: MemberScore[];
  familyName: string;
  period: string;
  lang: Lang;
  currency: string;
}): string {
  const { db, board, familyName, period, lang, currency } = input;
  const rows = db.transactions.filter((t) => t.date.startsWith(period));
  const income = rows.filter((t) => t.type === "income").reduce((sum, t) => sum + t.amount, 0);
  const expense = rows.filter((t) => t.type === "expense").reduce((sum, t) => sum + t.amount, 0);
  const lines = [
    `${translate(lang, "gam_share_title")} · ${period}`,
    `${translate(lang, "family")}: ${familyName}`,
    `${translate(lang, "total_income")}: ${formatMoney(income, currency, lang)}`,
    `${translate(lang, "total_expense")}: ${formatMoney(expense, currency, lang)}`,
    `${translate(lang, "net_result")}: ${formatMoney(income - expense, currency, lang)}`,
    "",
  ];
  for (const [index, row] of board.entries()) {
    lines.push(`${index + 1}. ${row.name}: ${row.points} ${translate(lang, "gam_points").toLowerCase()}, ${row.movements} ${translate(lang, "gam_movements")}, ${row.streak} ${translate(lang, "gam_days")}`);
  }
  lines.push("", "Family Budget Tracker · Team 4");
  return lines.join("\n");
}
