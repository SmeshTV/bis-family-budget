/*
 * Activity tracking and the retention warning (Nurmakhanbetov Arman).
 *
 * A household that stops using the system still holds everyone's money history.
 * The instructor's ask is the honest version of cleanup: track when each member
 * last did anything, warn them while there is still time, and announce the
 * rule that after a long silence the household data is deleted. The app never
 * deletes anything by itself: removal stays an explicit owner/admin action,
 * because a silent sweeper would destroy exactly the ledger a family might
 * come back to reopen.
 *
 * Two clocks feed "last activity":
 *   - the newest movement the member recorded in their own family, and
 *   - the day the member last opened the app, kept per device in localStorage.
 * The later of the two is the answer, so reading your report today counts,
 * even if you spent nothing.
 */
import type { DB, User } from "./types";

/** After this many quiet days the member is told the data may be removed. */
export const ACTIVITY_WARN_DAYS = 30;
/** After this many quiet days the owner may run the retention removal. */
export const ACTIVITY_DELETE_DAYS = 90;

export type ActivityLevel = "active" | "warn" | "dormant";

export interface MemberActivity {
  userId: string;
  name: string;
  role: User["role"];
  /** Newest day the member did anything, or their joining day if never. */
  lastAction: string;
  daysIdle: number;
  level: ActivityLevel;
}

const LOGIN_KEY = "fbt.activity.v1";

function dayNumber(iso: string): number {
  return Date.parse(`${iso}T00:00:00Z`);
}

export function daysIdleSince(lastAction: string, today: string): number {
  if (!lastAction) return Number.MAX_SAFE_INTEGER;
  return Math.max(0, Math.round((dayNumber(today) - dayNumber(lastAction)) / 86_400_000));
}

function levelFor(daysIdle: number): ActivityLevel {
  if (daysIdle < ACTIVITY_WARN_DAYS) return "active";
  if (daysIdle < ACTIVITY_DELETE_DAYS) return "warn";
  return "dormant";
}

/** The newest day this member touched money or the app on this device. */
export function lastActionDate(db: DB, user: User, loginDates: Record<string, string>): string {
  let last = "";
  for (const t of db.transactions) {
    if (t.createdBy !== user.id || t.familyId !== user.familyId) continue;
    if (t.date > last) last = t.date;
  }
  const opened = loginDates[user.id] ?? "";
  return opened > last ? opened : last;
}

export function memberActivity(
  db: DB,
  userId: string,
  loginDates: Record<string, string>,
  today: string,
): MemberActivity | null {
  const user = db.users.find((u) => u.id === userId);
  if (!user) return null;
  const last = lastActionDate(db, user, loginDates) || user.createdAt.slice(0, 10);
  const idle = daysIdleSince(last, today);
  return { userId: user.id, name: user.fullName, role: user.role, lastAction: last, daysIdle: idle, level: levelFor(idle) };
}

/** One row per household member, the quietest last, for the admin card. */
export function memberActivities(
  db: DB,
  familyId: string,
  loginDates: Record<string, string>,
  today: string,
): MemberActivity[] {
  return db.users
    .filter((u) => u.familyId === familyId)
    .map((u) => memberActivity(db, u.id, loginDates, today))
    .filter((a): a is MemberActivity => a !== null)
    .sort((a, b) => b.daysIdle - a.daysIdle);
}

/** Is the retention rule reached for this member? Tests guard the action. */
export function retentionDue(activity: MemberActivity | null): boolean {
  return activity !== null && activity.level === "dormant";
}

/* ----------------------------------------------------------- device storage */

export function readLoginDates(): Record<string, string> {
  try {
    const raw = globalThis.localStorage?.getItem(LOGIN_KEY);
    if (!raw) return {};
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== "object" || Array.isArray(value)) return {};
    const clean: Record<string, string> = {};
    for (const [userId, day] of Object.entries(value)) {
      if (typeof day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(day)) clean[userId] = day;
    }
    return clean;
  } catch {
    return {};
  }
}

/** Called on every successful sign-in; blocked storage simply means no entry. */
export function recordLogin(userId: string, today: string): void {
  if (!userId) return;
  try {
    const next = { ...readLoginDates(), [userId]: today };
    globalThis.localStorage?.setItem(LOGIN_KEY, JSON.stringify(next));
  } catch {
    // The activity clock is a convenience; losing it must never lose a session.
  }
}
