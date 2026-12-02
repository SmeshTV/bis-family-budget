/*
 * Personal member status and statistics (Nurmakhanbetov Arman).
 *
 * A device can hold several households, so a member's month is always scoped
 * to both their family and their own authorship. These helpers only read the
 * ledger; the screen and the tests therefore see the same derived numbers.
 */
import type { DB, Role, Transaction, User } from "./types";
import { periodOf } from "./types";

export type MemberStatus = "new" | "active" | "inactive";

export interface MemberStatistics {
  userId: string;
  name: string;
  role: Role;
  period: string;
  status: MemberStatus;
  income: number;
  expense: number;
  net: number;
  movements: number;
  imported: number;
  activeDays: number;
  lastDate: string;
  topCategoryId: string;
  topCategoryAmount: number;
}

function memberRows(db: DB, user: User, period: string): Transaction[] {
  return db.transactions.filter((tx) =>
    tx.familyId === user.familyId
    && tx.createdBy === user.id
    && periodOf(tx.date) === period,
  );
}

function statusFor(user: User, rows: Transaction[], period: string): MemberStatus {
  if (rows.length > 0) return "active";
  return periodOf(user.createdAt) === period ? "new" : "inactive";
}

/** Activity wins over the joining-month label; an unknown member has no status. */
export function memberStatus(db: DB, userId: string, period: string): MemberStatus | null {
  const user = db.users.find((row) => row.id === userId);
  if (!user) return null;
  return statusFor(user, memberRows(db, user, period), period);
}

/** One member's selected-month totals, derived without changing the database. */
export function memberStatistics(db: DB, userId: string, period: string): MemberStatistics | null {
  const user = db.users.find((row) => row.id === userId);
  if (!user) return null;

  const rows = memberRows(db, user, period);
  const dates = new Set<string>();
  const expenseByCategory = new Map<string, number>();
  let income = 0;
  let expense = 0;
  let imported = 0;
  let lastDate = "";

  for (const tx of rows) {
    if (tx.type === "income") income += tx.amount;
    else expense += tx.amount;

    if ((tx.importKey ?? "") !== "") imported++;
    dates.add(tx.date);
    if (tx.date > lastDate) lastDate = tx.date;

    if (tx.type === "expense") {
      expenseByCategory.set(tx.categoryId, (expenseByCategory.get(tx.categoryId) ?? 0) + tx.amount);
    }
  }

  let topCategoryId: string | undefined;
  let topCategoryAmount = 0;
  for (const [categoryId, amount] of expenseByCategory) {
    if (topCategoryId === undefined || amount > topCategoryAmount) {
      topCategoryId = categoryId;
      topCategoryAmount = amount;
    }
  }

  return {
    userId: user.id,
    name: user.fullName,
    role: user.role,
    period,
    status: statusFor(user, rows, period),
    income,
    expense,
    net: income - expense,
    movements: rows.length,
    imported,
    activeDays: dates.size,
    lastDate,
    topCategoryId: topCategoryId ?? "",
    topCategoryAmount: topCategoryId === undefined ? 0 : topCategoryAmount,
  };
}
