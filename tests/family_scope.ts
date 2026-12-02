/*
 * Family scope checks (Abilda Azamat).
 *
 * A browser can remember two households. Every read helper and every movement
 * validator must keep their rows apart even before PostgreSQL rejects a write.
 */
import { readFileSync } from "node:fs";
import { test, assert, assertEqual } from "./harness";
import { emptyDb, movement } from "./fixtures";
import type { DB, Session } from "../src/types";
import { canActInFamily, countFamilyOwners } from "../src/access";
import { familyDb, search } from "../src/selectors";
import { EMPTY_FILTER, applyFilters } from "../src/filters";
import { validateTransaction } from "../src/store";

const base = emptyDb();
const FAMILY = base.families[0].id;
const OTHER = "fam_other";
const OWNER = base.users.find((user) => user.role === "owner")!;

function twoFamilies(): DB {
  const category = { ...base.categories[0], id: "cat_other", familyId: OTHER, name: "Foreign groceries" };
  const account = { ...base.accounts[0], id: "acc_other", familyId: OTHER, name: "Foreign card" };
  const user = { ...OWNER, id: "usr_other", familyId: OTHER, fullName: "Foreign Person", email: "foreign@example.kz" };
  const tag = { ...base.tags[0], id: "tag_other", familyId: OTHER, label: "foreign-tag" };
  const own = movement({ id: "tx_own", description: "own market", importKey: "own-key" });
  const foreign = movement({
    id: "tx_other", familyId: OTHER, categoryId: category.id, accountId: account.id,
    createdBy: user.id, description: "foreign market", importKey: "foreign-key",
  });
  return {
    ...base,
    families: [...base.families, { ...base.families[0], id: OTHER, name: "Foreign family" }],
    users: [...base.users, user],
    preferences: [...base.preferences, { userId: user.id, language: "ru" as const, monthlyReminderDay: 1 }],
    categories: [...base.categories, category],
    accounts: [...base.accounts, account],
    tags: [...base.tags, tag],
    transactions: [own, foreign],
    transactionTags: [
      { transactionId: own.id, tagId: base.tags[0].id },
      { transactionId: foreign.id, tagId: tag.id },
    ],
  };
}

test("family scope", "one selector removes every foreign table row", () => {
  const db = twoFamilies();
  const scoped = familyDb(db, FAMILY);
  assertEqual(scoped.families.length, 1, "one family");
  assert(scoped.users.every((row) => row.familyId === FAMILY), "only own users");
  assert(scoped.preferences.every((row) => scoped.users.some((user) => user.id === row.userId)), "only own preferences");
  assert(scoped.categories.every((row) => row.familyId === FAMILY), "only own categories");
  assert(scoped.accounts.every((row) => row.familyId === FAMILY), "only own accounts");
  assert(scoped.tags.every((row) => row.familyId === FAMILY), "only own tags");
  assertEqual(scoped.transactions.map((row) => row.id).join(","), "tx_own", "only own movements");
  assertEqual(scoped.transactionTags.length, 1, "and only links to own movements");
});

test("family scope", "filters and search read only the selected household", () => {
  const db = twoFamilies();
  const scoped = familyDb(db, FAMILY);
  assertEqual(applyFilters(scoped, EMPTY_FILTER).length, 1, "the list has one own movement");
  const hits = search(scoped, "market", ["transaction", "category", "member", "tag"], "KZT", "en");
  assert(hits.every((hit) => hit.id !== "tx_other" && hit.id !== "cat_other" && hit.id !== "usr_other"), "foreign search hits are absent");
});

test("family scope", "a valid movement passes the application validator", () => {
  const row = movement({ id: "tx_valid" });
  assertEqual(Object.keys(validateTransaction(row, base)).length, 0, "all foreign keys exist in the same family");
});

test("family scope", "a movement cannot borrow another family's category, account or author", () => {
  const db = twoFamilies();
  const foreign = db.transactions.find((row) => row.id === "tx_other")!;
  const valid = { ...foreign, familyId: FAMILY };
  assertEqual(validateTransaction(valid, db).categoryId, "validation_required", "foreign category is refused");
  assertEqual(validateTransaction({ ...valid, categoryId: base.categories[0].id }, db).accountId, "validation_required", "foreign account is refused");
  assertEqual(validateTransaction({ ...valid, categoryId: base.categories[0].id, accountId: base.accounts[0].id }, db).createdBy, "validation_required", "foreign author is refused");
});

test("family scope", "missing foreign keys are refused instead of becoming blank labels", () => {
  const row = movement({ id: "tx_missing" });
  const errors = validateTransaction({ ...row, categoryId: "missing", accountId: "missing", createdBy: "missing" }, base);
  assertEqual(errors.categoryId, "validation_required", "unknown category");
  assertEqual(errors.accountId, "validation_required", "unknown account");
  assertEqual(errors.createdBy, "validation_required", "unknown author");
});

test("family scope", "the dashboard, budgets, transactions, reports and search all start from the family selector", () => {
  const source = readFileSync(new URL("../src/views.tsx", import.meta.url), "utf8");
  for (const name of ["Dashboard", "Transactions", "Reports", "Budgets", "Admin", "SearchOverlay"]) {
    const start = source.indexOf(`function ${name}`);
    assert(start >= 0, `${name} exists`);
    const next = source.indexOf("\nfunction ", start + 1);
    const body = source.slice(start, next < 0 ? undefined : next);
    assert(body.includes("familyDb("), `${name} narrows the database to one family`);
  }
});

function sessionFor(role: Session["role"]): Session {
  return { userId: OWNER.id, familyId: FAMILY, role };
}

test("family access", "no session can act in a family", () => {
  assertEqual(canActInFamily(null, FAMILY, "manageCategories"), false, "an anonymous caller is denied");
});

test("family access", "a session cannot act in another family", () => {
  assertEqual(canActInFamily(sessionFor("admin"), OTHER, "manageCategories"), false, "the family must match");
});

test("family access", "a member cannot manage categories", () => {
  assertEqual(canActInFamily(sessionFor("member"), FAMILY, "manageCategories"), false, "member role is denied");
});

test("family access", "an admin can manage categories in its own family", () => {
  assertEqual(canActInFamily(sessionFor("admin"), FAMILY, "manageCategories"), true, "admin role is allowed");
});

test("family access", "a member can record transactions and write tags", () => {
  assertEqual(canActInFamily(sessionFor("member"), FAMILY, "addTransaction"), true, "tag writes use the member-level permission");
});

test("family access", "a viewer cannot write", () => {
  assertEqual(canActInFamily(sessionFor("viewer"), FAMILY, "manageCategories"), false, "viewer cannot manage categories");
  assertEqual(canActInFamily(sessionFor("viewer"), FAMILY, "addTransaction"), false, "viewer cannot write tags");
});

test("family access", "owner counts expose second-owner and last-owner changes within one family", () => {
  const members = [
    { ...OWNER, id: "own_owner", familyId: FAMILY, role: "owner" as const },
    { ...OWNER, id: "own_admin", familyId: FAMILY, role: "admin" as const },
    { ...OWNER, id: "foreign_owner", familyId: OTHER, role: "owner" as const },
  ];
  assertEqual(countFamilyOwners(members, FAMILY), 1, "one local owner");
  assertEqual(countFamilyOwners(members, OTHER), 1, "the foreign owner is counted separately");
  const promoted = members.map((user) => user.id === "own_admin" ? { ...user, role: "owner" as const } : user);
  assertEqual(countFamilyOwners(promoted, FAMILY), 2, "promotion would create a second owner");
  const demoted = members.map((user) => user.id === "own_owner" ? { ...user, role: "admin" as const } : user);
  assertEqual(countFamilyOwners(demoted, FAMILY), 0, "demotion would remove the last local owner");
});

const storeSource = readFileSync(new URL("../src/store.tsx", import.meta.url), "utf8");

function storeCallback(name: string): string {
  const start = storeSource.indexOf(`  const ${name} = useCallback`);
  assert(start >= 0, `${name} exists`);
  const next = storeSource.indexOf("\n  const ", start + 1);
  return storeSource.slice(start, next < 0 ? undefined : next);
}

test("family access", "every remaining store mutation uses the family role guard", () => {
  const permissions: Record<string, string> = {
    addCategory: "manageCategories",
    updateCategory: "manageCategories",
    deleteCategory: "manageCategories",
    addAccount: "manageCategories",
    deleteAccount: "manageCategories",
    addMember: "manageMembers",
    setMemberRole: "manageMembers",
    deleteMember: "manageMembers",
    setBudget: "manageBudgets",
    addTag: "addTransaction",
    deleteTag: "addTransaction",
  };
  for (const [name, permission] of Object.entries(permissions)) {
    const body = storeCallback(name);
    assert(body.includes("canActInFamily("), `${name} uses canActInFamily`);
    assert(body.includes(`"${permission}"`), `${name} requires ${permission}`);
  }
});

test("family access", "import preview, commit and duplicates require a real session", () => {
  for (const name of ["importContext", "previewImport", "commitImport", "duplicates"]) {
    const body = storeCallback(name);
    assert(!body.includes("db.families[0]"), `${name} has no first-family fallback`);
    assert(!body.includes("db.users[0]"), `${name} has no first-user fallback`);
  }
  assert(storeCallback("importContext").includes("if (!session) return null;"), "import context rejects a missing session");
  assert(storeCallback("commitImport").includes('can(session.role, "importBank")'), "commit requires importBank");
});
