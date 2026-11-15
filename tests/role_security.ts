/*
 * Role layer security (Abilda Azamat).
 *
 * Two questions, answered by two halves of this suite:
 *   1. does the application matrix in src/types.ts say what it is supposed to
 *      say, for every role and every permission,
 *   2. does supabase/schema.sql write the same rules as policies, one per
 *      action, with the right command and the right role list.
 *
 * The live half, the nineteen checks that ask the running PostgreSQL server for an
 * answer instead of reading its text, is in tests/rls_live.ts and runs with
 * npm run test:live.
 */
import { readFileSync } from "node:fs";
import { test, assert, assertEqual } from "./harness";
import { PERMISSIONS, ROLES, can, visibleTabs, permissionsOf, type PermissionKey } from "../src/types";
import type { Role } from "../src/types";

const schemaPath = new URL("../supabase/schema.sql", import.meta.url);
const schema = readFileSync(schemaPath, "utf8");

const PERMISSION_KEYS = Object.keys(PERMISSIONS) as PermissionKey[];

/** The text of one named policy, up to its closing semicolon. */
function policyBlock(name: string): string {
  const pattern = new RegExp(`create policy "${name}"([^;]*);`, "i");
  const hit = pattern.exec(schema);
  return hit ? hit[1] : "";
}

function policyNames(): string[] {
  return Array.from(schema.matchAll(/create policy "([^"]+)"/gi)).map((m) => m[1]);
}

test("role matrix", "viewer reads and nothing else", () => {
  const writable = PERMISSION_KEYS.filter((p) => can("viewer", p) && p !== "viewReports");
  assertEqual(writable.length, 0, `a viewer may write through ${writable.join(", ")}`);
  assert(can("viewer", "viewReports"), "a viewer must be able to read reports");
});

test("role matrix", "a member records but never deletes", () => {
  assert(can("member", "addTransaction"), "a member records a movement");
  assert(can("member", "editOwnTransaction"), "a member edits its own movement");
  assert(!can("member", "deleteTransaction"), "a member must not delete");
  assert(!can("member", "manageBudgets"), "a member must not set limits");
  assert(!can("member", "manageMembers"), "a member must not manage people");
});

test("role matrix", "an admin manages the family and exports it", () => {
  assert(can("admin", "deleteTransaction"), "an admin deletes any movement");
  assert(can("admin", "manageMembers"), "an admin manages people");
  assert(can("admin", "manageCategories"), "an admin manages categories");
  assert(can("admin", "manageBudgets"), "an admin sets limits");
  assert(can("admin", "exportData"), "an admin exports, the owner is not the only one");
});

test("role matrix", "an owner holds every permission", () => {
  const missing = PERMISSION_KEYS.filter((p) => !can("owner", p));
  assertEqual(missing.length, 0, `the owner is missing ${missing.join(", ")}`);
});

test("role matrix", "roles never lose a permission a weaker role has", () => {
  // The generalisation arrow in the use case diagram promises exactly this:
  // Owner is an Admin is a Member is a Viewer.
  const order: Role[] = ["viewer", "member", "admin", "owner"];
  for (let i = 1; i < order.length; i++) {
    for (const permission of permissionsOf(order[i - 1])) {
      assert(
        can(order[i], permission),
        `${order[i]} must keep ${permission}, which ${order[i - 1]} already has`,
      );
    }
  }
});

test("role matrix", "the permission count is the one the documents state", () => {
  assertEqual(PERMISSION_KEYS.length, 9, "nine permissions in the matrix");
  assertEqual(ROLES.length, 4, "four roles");
  assertEqual(permissionsOf("viewer").length, 1, "a viewer has one permission");
  assertEqual(permissionsOf("member").length, 4, "a member has four permissions");
  assertEqual(permissionsOf("admin").length, 9, "an admin has all nine");
});

test("interface rules", "the admin tab is offered only to a manager", () => {
  assertEqual(visibleTabs("viewer").length, 4, "a viewer sees four tabs");
  assertEqual(visibleTabs("member").length, 4, "a member sees four tabs");
  assert(visibleTabs("member").includes("transactions"), "a member still sees the movements");
  assert(!visibleTabs("member").includes("admin"), "a member must not see the admin tab");
  assertEqual(visibleTabs("admin").length, 5, "an admin sees five tabs");
  assertEqual(visibleTabs("owner").length, 5, "an owner sees five tabs");
});

test("interface rules", "bank import is closed to a viewer", () => {
  assert(can("member", "importBank"), "a member imports a statement");
  assert(!can("viewer", "importBank"), "a viewer must not import a statement");
});

test("policies in sql", "every policy in the file is named and counted", () => {
  const names = policyNames();
  assertEqual(names.length, 18, `the schema declares ${names.length} policies`);
  assertEqual(new Set(names).size, names.length, "two policies share a name");
});

test("policies in sql", "each of the nine tables is guarded", () => {
  const tables = ["families", "users", "user_preferences", "categories", "accounts", "tags", "transaction_tags", "transactions", "budgets"];
  for (const table of tables) {
    assert(new RegExp(`on\\s+${table}\\b`, "i").test(schema), `${table} has no policy referring to it`);
  }
});

test("policies in sql", "reading is limited to the same family everywhere", () => {
  const selects = Array.from(schema.matchAll(/create policy "([^"]+)"([^;]*for select[^;]*);/gi));
  assertEqual(selects.length, 9, "nine tables must each carry a select policy");
  for (const [, name, body] of selects) {
    assert(
      /current_family_id\(\)|is_family_member\(/i.test(body),
      `the select policy "${name}" does not compare the family`,
    );
  }
});

test("policies in sql", "recording a movement needs a member or better", () => {
  const block = policyBlock("member and up records transactions");
  assert(block.length > 0, "the insert policy for movements is missing");
  assert(/for insert/i.test(block), "the movement policy must be an insert policy");
  assert(/in\s+\('owner','admin','member'\)/i.test(block), "the role list must be owner, admin and member");
  assert(!/'viewer'/.test(block), "a viewer must stay outside the insert policy");
});

test("policies in sql", "deleting a movement needs an admin", () => {
  const block = policyBlock("admin deletes a transaction");
  assert(block.length > 0, "the delete policy for movements is missing");
  assert(/for delete/i.test(block), "the policy must be a delete policy");
  assert(/in\s+\('owner','admin'\)/i.test(block), "the delete policy must name owner and admin only");
  assert(!/'member'/.test(block), "a plain member must not be inside the delete policy");
});

test("policies in sql", "editing needs the author or an admin", () => {
  const block = policyBlock("author or admin edits a transaction");
  assert(/created_by\s*=\s*auth\.uid\(\)/i.test(block), "the author may edit their own row");
  assert(/in\s+\('owner','admin'\)/i.test(block), "an owner or admin may edit any row");
});

test("policies in sql", "the three definer helpers are wrapped and pinned", () => {
  for (const name of ["current_family_id", "current_member_role", "is_family_member"]) {
    const at = schema.toLowerCase().indexOf(`function ${name}`);
    assert(at >= 0, `${name} is not declared`);
    const head = schema.slice(at, at + 240);
    assert(/language sql/i.test(head), `${name} must be a language sql function`);
    assert(/security definer/i.test(head), `${name} must be security definer, or the users policy recurses`);
    assert(/set search_path = public/i.test(head), `${name} must pin its search path`);
  }
});

test("policies in sql", "every policy depends on the token, so an anonymous caller matches nothing", () => {
  const blocks = Array.from(schema.matchAll(/create policy "([^"]+)"([^;]*);/gi));
  assertEqual(blocks.length, 18, "every policy block must parse");
  const orphan = blocks.filter(([, , body]) =>
    !/current_family_id\(\)|current_member_role\(\)|is_family_member\(|auth\.uid\(\)/i.test(body),
  );
  assertEqual(orphan.length, 0, `policies that do not depend on the token: ${orphan.map((o) => o[1]).join(", ")}`);
});

test("policies in sql", "row level security is switched on for all nine tables", () => {
  const enabled = (schema.match(/enable row level security/gi) ?? []).length;
  assertEqual(enabled, 9, `${enabled} tables have row level security enabled`);
  assert(!/disable row level security/i.test(schema), "a policy was switched off again");
});

test("policies in sql", "one owner per family is a database rule, not a screen habit", () => {
  assert(/create unique index[^;]*where\s+role\s*=\s*'owner'/is.test(schema), "a partial unique index keeping one owner per family is expected");
});

test("policies in sql", "the security column of the new duplicate index is present", () => {
  assert(/import_key/i.test(schema), "transactions.import_key is expected for bank imports");
  assert(/unique[^\n]*import_key/i.test(schema), "a unique index on import_key is expected");
});

/* ------------------------------------------- cross family scope (Task 12) */

/** The body of one trigger function, from its declaration to its closing dollar tags. */
function triggerBody(name: string): string {
  const at = schema.toLowerCase().indexOf(`function ${name}(`);
  if (at < 0) return "";
  const end = schema.indexOf("$$;", at);
  return schema.slice(at, end < 0 ? undefined : end);
}

test("policies in sql", "the bridge is guarded by the family of both of its ends", () => {
  const block = policyBlock("member and up write the bridge");
  assert(block.length > 0, "the policy covering transaction_tags is missing");
  assert(
    /transaction_id\s+in\s*\(select id from transactions where family_id = current_family_id\(\)\)/i.test(block),
    "a movement of another family must not be reachable through the bridge",
  );
  assert(
    /tag_id\s+in\s*\(select id from tags\s+where family_id = current_family_id\(\)\)/i.test(block),
    "a tag of another family must not be attachable through the bridge",
  );
  // The bridge has no family_id column of its own, so both clauses have to
  // appear twice: once for the rows a caller may read, once for the rows it
  // may write (USING and WITH CHECK).
  assertEqual((block.match(/current_family_id\(\)/gi) ?? []).length, 4, "family check in USING and in WITH CHECK, on both ends");
});

test("policies in sql", "a movement cannot borrow a category, an account or an author from another family", () => {
  const body = triggerBody("enforce_family_scope");
  assert(body.length > 0, "the cross family guard for transactions is missing");
  for (const table of ["categories", "accounts", "users"]) {
    assert(new RegExp(`select family_id from ${table} where id = new\\.`, "i").test(body), `${table} is not checked against the family of the movement`);
  }
  assert(/security definer/i.test(body), "the guard reads other tables, so it must be security definer");
  assert(/drop trigger if exists trg_enforce_family_scope on transactions/i.test(schema), "the trigger has to be re-appliable");
  assert(/create trigger trg_enforce_family_scope\s+before insert or update on transactions/i.test(schema), "the guard must run on insert and on update");
});

test("policies in sql", "a budget cannot cap a category of another family", () => {
  const body = triggerBody("enforce_budget_scope");
  assert(body.length > 0, "the cross family guard for budgets is missing");
  assert(/select family_id from categories where id = new\.category_id/i.test(body), "the budget guard must compare the category owner");
  assert(/create trigger trg_enforce_budget_scope\s+before insert or update on budgets/i.test(schema), "the budget guard must run on insert and on update");
});
