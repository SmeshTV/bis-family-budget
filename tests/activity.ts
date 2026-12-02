/*
 * Activity tracking and the retention rule (Nurmakhanbetov Arman).
 *
 * The warning must count the member's own ledger and the day they opened the
 * app, cross the 30-day line exactly once, and only hand the removal to the
 * owner after the full 90-day dormancy. No function here deletes anything.
 */
import { test, assert, assertEqual } from "./harness";
import { emptyDb, movement } from "./fixtures";
import type { DB, Transaction, User } from "../src/types";
import {
  ACTIVITY_DELETE_DAYS,
  ACTIVITY_WARN_DAYS,
  daysIdleSince,
  memberActivities,
  memberActivity,
  readLoginDates,
  retentionDue,
} from "../src/activity";

const FAMILY = "fam_001";
const OWNER = "usr_aigerim";
const TODAY = "2026-11-24";

function member(over: Partial<User> & { id: string }): User {
  const base = emptyDb();
  return { ...base.users[0], id: over.id, familyId: FAMILY, ...over };
}

function ledger(users: User[], transactions: Transaction[]): DB {
  return { ...emptyDb(), users, transactions };
}

const quiet = member({ id: OWNER, role: "owner" });

test("activity", "days idle counts calendar days both sides of the warn line", () => {
  assertEqual(daysIdleSince("2026-10-26", TODAY), ACTIVITY_WARN_DAYS - 1, "29 quiet days is still normal use");
  assertEqual(daysIdleSince("2026-10-25", TODAY), ACTIVITY_WARN_DAYS, "the 30th quiet day is where the warning starts");
  const db = ledger([quiet], [movement({ id: "tx_ac_1", familyId: FAMILY, createdBy: OWNER, date: "2026-10-24" })]);
  const warn = memberActivity(db, OWNER, {}, TODAY);
  assertEqual(warn.level, "warn", "a month of silence puts the member in the warned group");
});

test("activity", "a movement inside the window keeps the member active", () => {
  const db = ledger([quiet], [movement({ id: "tx_ac_recent", familyId: FAMILY, createdBy: OWNER, date: "2026-11-20" })]);
  const active = memberActivity(db, OWNER, {}, TODAY);
  assertEqual(active.level, "active", "four days ago is activity");
  assertEqual(active.daysIdle, 4, "and the clock says exactly that");
  assert(!retentionDue(active), "so the removal stays not due");
});

test("activity", "opening the app counts as activity even without spending", () => {
  const db = ledger([quiet], [movement({ id: "tx_ac_old", familyId: FAMILY, createdBy: OWNER, date: "2026-08-10" })]);
  const stale = memberActivity(db, OWNER, {}, TODAY);
  assertEqual(stale.level, "dormant", "an old ledger alone is past the 90-day line");
  assert(retentionDue(stale), "and the retention rule is reached");
  const opened = memberActivity(db, OWNER, { [OWNER]: "2026-11-22" }, TODAY);
  assertEqual(opened.lastAction, "2026-11-22", "a login two days ago resets the clock");
  assertEqual(opened.level, "active", "reading the app is enough to stay active");
});

test("activity", "the delete day is exact and belongs to nobody else", () => {
  assertEqual(daysIdleSince("2026-08-26", TODAY), ACTIVITY_DELETE_DAYS, "exactly 90 days crosses into dormant");
  const db = ledger([quiet], [movement({ id: "tx_ac_edge", familyId: FAMILY, createdBy: OWNER, date: "2026-08-27" })]);
  const edge = memberActivity(db, OWNER, {}, TODAY);
  assertEqual(edge.level, "warn", "89 days is still only a warning");
  assert(!retentionDue(edge), "removal is not due one day early");
});

test("activity", "another family's money never resets this member's clock", () => {
  const db = ledger(
    [quiet],
    [
      movement({ id: "tx_ac_rival", familyId: "fam_rival", createdBy: OWNER, date: "2026-11-23" }),
      movement({ id: "tx_ac_own", familyId: FAMILY, createdBy: OWNER, date: "2026-08-01" }),
    ],
  );
  const row = memberActivity(db, OWNER, {}, TODAY);
  assertEqual(row.lastAction, "2026-08-01", "only movements inside the member's own family count");
  assertEqual(row.level, "dormant", "so the rival row cannot rescue the clock");
});

test("activity", "unknown members have no activity and joining day is the fallback", () => {
  assertEqual(memberActivity(emptyDb(), "member_ghost", {}, TODAY), null, "an unknown id returns nothing");
  const joined = member({ id: "usr_newcomer", createdAt: "2026-11-20T09:00:00Z" });
  const row = memberActivity(ledger([joined], []), "usr_newcomer", {}, TODAY);
  assertEqual(row.lastAction, "2026-11-20", "a member who never recorded anything starts from the joining day");
  assertEqual(row.level, "active", "four days after joining is active");
});

test("activity", "the admin list is one row per household member, quietest first", () => {
  const talker = member({ id: "usr_dias" });
  const db = ledger(
    [quiet, talker],
    [
      movement({ id: "tx_ac_q", familyId: FAMILY, createdBy: OWNER, date: "2026-07-01" }),
      movement({ id: "tx_ac_t", familyId: FAMILY, createdBy: "usr_dias", date: "2026-11-23" }),
    ],
  );
  const rows = memberActivities(db, FAMILY, {}, TODAY);
  assertEqual(rows.length, 2, "both members of the household are listed");
  assertEqual(rows[0].userId, OWNER, "the quiet member sorts first");
  assertEqual(rows[1].level, "active", "the loud member is simply active");
  assertEqual(memberActivities({ ...db, users: [member({ id: "usr_other", familyId: "fam_rival" })] }, FAMILY, {}, TODAY).length, 0, "foreign members never appear");
});

test("activity", "blocked storage reads as no logins instead of a crash", () => {
  // Node has no localStorage, exactly the blocked-private-window case.
  assertEqual(Object.keys(readLoginDates()).length, 0, "with no storage the clock is empty, not broken");
});
