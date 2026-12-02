/*
 * Registration checks (Nurmakhanbetov Arman).
 *
 * The list the login screen renders, verified rule by rule: what a passing
 * registration looks like, and the exact rule that refuses each broken attempt.
 * The SQL half proves the same rules exist in the database, where the screen
 * cannot be skipped.
 */
import { readFileSync } from "node:fs";
import { test, assert, assertEqual } from "./harness";
import { demoDb, movement } from "./fixtures";
import {
  MAX_MEMBERS_PER_FAMILY,
  MIN_PASSWORD_LENGTH,
  SUPPORTED_CURRENCIES,
  buildJoiningMember,
  buildNewFamily,
  checkRegistration,
  emailTaken,
  emptyRegistration,
  familyForInvite,
  familyFromInvite,
  householdByCode,
  householdsFromDb,
  inviteCodeFor,
  inviteFamilyFromResult,
  mergeHouseholds,
  normaliseInviteCode,
  registrationFailure,
  registrationOk,
  withNewHousehold,
  withRememberedHouseholds,
  type InviteFamily,
  type RegistrationInput,
} from "../src/register";

const db = demoDb();
const schema = readFileSync(new URL("../supabase/schema.sql", import.meta.url), "utf8");

function input(patch: Partial<RegistrationInput>): RegistrationInput {
  return {
    ...emptyRegistration(),
    familyName: "Serikova family",
    fullName: "Aigerim Serikkyzy",
    email: "new.person@example.kz",
    password: "budget-2026",
    confirm: "budget-2026",
    currency: "KZT",
    ...patch,
  };
}

function failing(inputValue: RegistrationInput, dbValue = db): string[] {
  return checkRegistration(inputValue, dbValue).filter((c) => !c.ok).map((c) => c.key);
}

test("registration", "a complete new family passes every rule", () => {
  const checks = checkRegistration(input({}), db);
  assert(registrationOk(checks), `expected all green, failing: ${checks.filter((c) => !c.ok).map((c) => c.key).join(", ")}`);
  assertEqual(checks.length, 8, `eight rules for a new family, got ${checks.length}`);
  assertEqual(registrationFailure(checks), null, "no failure to report");
});

test("registration", "a short family name is refused", () => {
  assertEqual(failing(input({ familyName: "S" }))[0], "family_required", "the family name is the first rule");
});

test("registration", "a member name needs three characters", () => {
  assert(failing(input({ fullName: "Li" })).includes("name_required"), "too short a name is refused");
});

test("registration", "the address is checked as an address", () => {
  for (const bad of ["aigerim", "aigerim@", "@example.kz", "aigerim@example", "aiger im@example.kz"]) {
    assert(failing(input({ email: bad })).includes("email_format"), `${bad} is not an address`);
  }
  for (const good of ["aigerim@example.kz", "serik.kz@mail.ru", "name+tag@sub.domain.org"]) {
    assert(!failing(input({ email: good })).includes("email_format"), `${good} is an address`);
  }
});

test("registration", "one address, one person", () => {
  assert(emailTaken(db, "AIGERIM@FAMILY.KZ"), "the check ignores case");
  assert(failing(input({ email: "aigerim@family.kz" })).includes("email_free"), "a taken address is refused");
});

test("registration", "the password rule is the documented eight characters", () => {
  assertEqual(MIN_PASSWORD_LENGTH, 8, "eight");
  assert(failing(input({ password: "short-1", confirm: "short-1" })).includes("password_length"), "seven is refused");
  assert(!failing(input({ password: "exactly8", confirm: "exactly8" })).includes("password_length"), "eight passes");
});

test("registration", "the two boxes must agree", () => {
  assert(failing(input({ confirm: "budget-2027" })).includes("password_match"), "mismatch is refused");
  assert(failing(input({ password: "", confirm: "" })).includes("password_match"), "an empty password is not a match");
});

test("registration", "only the four supported currencies open a household", () => {
  assertEqual(SUPPORTED_CURRENCIES.join(","), "KZT,USD,EUR,RUB", "the list the schema checks too");
  assert(failing(input({ currency: "BTC" })).includes("currency_supported"), "bitcoin is not a household currency");
});

test("registration", "joining needs a code that answers", () => {
  const join = input({ mode: "join_family", familyName: "", inviteCode: "FXXXX" });
  assert(failing(join).includes("invite_exists"), "an unknown code is refused");
  const code = inviteCodeFor(db.families[0]);
  assertEqual(familyForInvite(db, normaliseInviteCode(code))?.id, db.families[0].id, "the printed code finds the family");
  const ok = input({ mode: "join_family", inviteCode: code });
  assert(registrationOk(checkRegistration(ok, db)), `a valid code should pass, failing: ${failing(ok).join(", ")}`);
});

test("registration", "a household holds ten members at most", () => {
  assertEqual(MAX_MEMBERS_PER_FAMILY, 10, "ten");
  const crowded = {
    ...db,
    users: Array.from({ length: MAX_MEMBERS_PER_FAMILY }, (_, i) => ({
      ...db.users[0],
      id: `usr_crowd_${i}`,
      email: `crowd${i}@example.kz`,
      role: i === 0 ? ("owner" as const) : ("member" as const),
    })),
  };
  const failingKeys = failing(input({ mode: "join_family", inviteCode: inviteCodeFor(db.families[0]) }), crowded);
  assert(failingKeys.includes("member_limit"), "the eleventh person is refused");
});

test("registration", "a family always has exactly one owner", () => {
  const code = inviteCodeFor(db.families[0]);
  const orphaned = { ...db, users: db.users.map((u) => ({ ...u, role: "member" as const })) };
  assert(failing(input({ mode: "join_family", inviteCode: code }), orphaned).includes("family_has_owner"), "a family without an owner cannot be joined");
  const doubled = { ...db, users: [...db.users, { ...db.users[1], id: "usr_owner2", email: "owner2@example.kz", role: "owner" as const }] };
  assertEqual(doubled.users.filter((u) => u.role === "owner").length, 2, "two owners would be a design mistake");
  assert(/create unique index[^;]*where\s+role\s*=\s*'owner'/is.test(schema), "the database refuses the second owner");
});

test("registration", "what a successful registration produces", () => {
  const { family, owner } = buildNewFamily(input({ familyName: "Kenzhegalieva household" }));
  assertEqual(owner.role, "owner", "the person who registers owns the household");
  assertEqual(family.id, owner.familyId, "and the member is inside it");
  assert(/^F[0-9A-F]{4}$/.test(family.inviteCode ?? ""), `the code is short and printed, got ${family.inviteCode}`);
  assertEqual(owner.email, "new.person@example.kz", "the address is stored lower case");
  assertEqual(family.currency, "KZT", "the currency the person picked");
  const joiner = buildJoiningMember(input({ mode: "join_family", fullName: "Talghat Serikuly" }), family);
  assertEqual(joiner.role, "member", "a person who joins never joins as an owner");
  assertEqual(joiner.familyId, family.id, "and lands in the family of the code");
});

test("registration", "the invite code is stable and readable", () => {
  const first = inviteCodeFor({ id: "11111111-1111-1111-1111-111111111111" });
  const again = inviteCodeFor({ id: "11111111-1111-1111-1111-111111111111" });
  const other = inviteCodeFor({ id: "22222222-2222-2222-2222-222222222222" });
  assertEqual(first, again, "the same family prints the same code");
  assert(first !== other, "two families print different codes");
  assertEqual(normaliseInviteCode(" f1a2 "), "F1A2", "spaces and case are forgiven");
});

test("registration", "the same rules are raised inside PostgreSQL", () => {
  for (const name of ["register_family", "join_family", "email_is_taken", "family_by_invite_code", "seed_family_defaults"]) {
    assert(schema.toLowerCase().includes(`function ${name}`), `${name} is missing from the schema`);
  }
  assert(/create extension if not exists "pgcrypto"/i.test(schema), "password hashing needs pgcrypto");
  assert(/crypt\(p_password, gen_salt\('bf'\)\)/.test(schema), "the password is hashed, never stored in the clear");
  const register = schema.slice(schema.indexOf("function register_family"), schema.indexOf("$$;", schema.indexOf("function register_family")));
  for (const rule of ["char_length(trim(coalesce(p_family_name", "< 2", "char_length(coalesce(p_password", "< 8", "already belongs to a member", "unsupported currency"]) {
    assert(register.includes(rule), `register_family does not check ${rule}`);
  }
  const join = schema.slice(schema.indexOf("function join_family"), schema.indexOf("$$;", schema.indexOf("function join_family")));
  assert(join.includes("v_members >= 10"), "join_family does not cap the household size");
  assert(/insert into users \([^)]*\)\s*values \([^;]*'member'\)/.test(join), "join_family must add a member, not an owner");
});

test("registration", "the account a new family creates can sign in", () => {
  // GoTrue refuses an account it cannot scan: a NULL token column raises
  // "converting NULL to string is unsupported" at the login, and a NULL
  // instance_id keeps the row out of the lookup. Both RPCs write the account
  // the way the auth service itself would.
  const nil = "'00000000-0000-0000-0000-000000000000'";
  for (const name of ["register_family", "join_family"]) {
    const start = schema.indexOf(`function ${name}`);
    const body = schema.slice(start, schema.indexOf("$$;", start));
    const insert = body.slice(body.toLowerCase().indexOf("insert into auth.users"));
    assert(insert.length > 0, `${name} writes no auth.users row`);
    assert(insert.includes("instance_id"), `${name} leaves instance_id NULL, and the login cannot find the account`);
    assert(insert.includes(nil), `${name} does not use the nil UUID for instance_id`);
    for (const column of ["confirmation_token", "recovery_token", "email_change_token_new",
                          "email_change_token_current", "phone_change_token", "reauthentication_token", "email_change"]) {
      assert(insert.includes(column), `${name} does not write ${column}, so GoTrue scans a NULL and fails`);
    }
    assert(/,\s*'',\s*'',\s*'',\s*'',\s*'',\s*'',\s*''/.test(insert), `${name} must write empty strings, not NULL, into the token columns`);
    assert(insert.includes('"provider":"email"'), `${name} must mark the account as an email account, the way the auth endpoint does`);
  }
});

test("registration", "the new family starts with the same nine features as the demo", () => {
  const defaults = schema.slice(schema.indexOf("function seed_family_defaults"), schema.indexOf("$$;", schema.indexOf("function seed_family_defaults")));
  for (const name of ["Salary", "Groceries", "Utilities", "Transport", "Education", "Health", "Entertainment", "Clothing", "Freelance", "Scholarship"]) {
    assert(defaults.includes(`'${name}'`), `the default category ${name} is missing`);
  }
  assert(defaults.includes("'Kaspi Gold'"), "the default card account is missing");
});

test("registration", "a movement written by hand keeps working with the new column", () => {
  const row = movement({ id: "reg_manual" });
  assertEqual(row.importKey ?? null, null, "a hand written movement has no import key");
});

/* ------------------------------------------- households this device remembers */

test("registration", "registering a second household keeps the first one", () => {
  const before = db.families.length;
  const created = withNewHousehold(db, input({ familyName: "Nurmakhanbetov family" }), "ru");
  assertEqual(created.db.families.length, before + 1, "the new family is added, not swapped in");
  assert(
    created.db.families.some((f) => f.id === db.families[0].id),
    "the household that was already open disappeared from the local database",
  );
  assertEqual(created.db.transactions.length, db.transactions.length, "the first family movements must be untouched");
  assertEqual(created.db.categories.length, db.categories.length + 10, "the new household gets its own default categories");
});

test("registration", "a remembered household still answers an invite code", () => {
  const remembered = householdsFromDb(db);
  const code = remembered[0].inviteCode;
  // The state a cloud sign-in leaves behind: only the current family is loaded.
  const narrowed = { ...db, families: db.families.slice(0, 0), users: db.users.slice(0, 0) };
  assertEqual(failing(input({ mode: "join_family", familyName: "", inviteCode: code }), narrowed)[0], "invite_exists", "an unknown family is refused");
  const withMemory = withRememberedHouseholds(narrowed, remembered);
  assert(registrationOk(checkRegistration(input({ mode: "join_family", familyName: "", inviteCode: code }), withMemory)), "the typed code should resolve through the remembered list");
});

test("registration", "a code is found without searching a list", () => {
  const remembered = householdsFromDb(db);
  const code = remembered[0].inviteCode;
  assertEqual(householdByCode(remembered, code.toLowerCase())?.familyId, remembered[0].familyId, "small letters must still find the family");
  assertEqual(householdByCode(remembered, ` ${code} `)?.familyId, remembered[0].familyId, "spaces around the code are trimmed");
  assertEqual(householdByCode(remembered, "FZZZZ"), undefined, "a code nobody issued answers nothing");
});

test("registration", "one household is remembered once, newest first", () => {
  const remembered = householdsFromDb(db);
  const renamed = remembered.map((h) => ({ ...h, name: `${h.name} renamed`, lastSeen: "2027-01-01" }));
  const merged = mergeHouseholds(remembered, renamed);
  assertEqual(merged.length, remembered.length, "the same household must be replaced, not appended");
  assertEqual(merged[0].lastSeen, "2027-01-01", "the most recently seen household comes first");
  assertEqual(merged[0].name, `${remembered[0].name} renamed`, "the fresh name wins");
});

/* ---------------------------------------------------- joining on a new device */

const remoteInvite: InviteFamily = {
  familyId: "11111111-1111-4111-8111-111111111111",
  name: "Remote family",
  inviteCode: "FREM1",
  currency: "KZT",
  createdAt: "2026-11-20",
  memberCount: 2,
  hasOwner: true,
};

test("registration", "the live invite JSON becomes one safe family card", () => {
  const invite = inviteFamilyFromResult({
    family_id: remoteInvite.familyId,
    name: remoteInvite.name,
    invite_code: " frem1 ",
    currency: "KZT",
    created_at: "2026-11-20",
    member_count: 2,
    has_owner: true,
  });
  assertEqual(invite?.familyId, remoteInvite.familyId, "the family id survives");
  assertEqual(invite?.inviteCode, "FREM1", "the code is normalised");
  assertEqual(familyFromInvite(invite!).name, "Remote family", "the card can become a local family row");
  assertEqual(inviteFamilyFromResult(null), null, "an unknown code answers null");
});

test("registration", "a malformed server answer is refused, not trusted", () => {
  for (const bad of [{}, { ...remoteInvite, member_count: -1 }, { ...remoteInvite, has_owner: "yes" }]) {
    let threw = false;
    try {
      inviteFamilyFromResult(bad);
    } catch {
      threw = true;
    }
    assert(threw, "a broken invite card must stop the form");
  }
});

test("registration", "a family absent from this device can still pass the join checks", () => {
  const empty = { ...db, families: [], users: [] };
  const join = input({ mode: "join_family", familyName: "", inviteCode: "frem1" });
  assert(failing(join, empty).includes("invite_exists"), "without a server answer the local device cannot know it");
  const checks = checkRegistration(join, empty, remoteInvite);
  assert(registrationOk(checks), `the confirmed server card opens the form, failing ${checks.filter((c) => !c.ok).map((c) => c.key)}`);
});

test("registration", "a server card for another code cannot approve this form", () => {
  const join = input({ mode: "join_family", familyName: "", inviteCode: "FOTHER" });
  assert(failing(join, db, remoteInvite).includes("invite_exists"), "the confirmed code must match the typed code");
});

test("registration", "the server's real member count and owner rule are enforced", () => {
  const join = input({ mode: "join_family", familyName: "", inviteCode: remoteInvite.inviteCode });
  const empty = { ...db, families: [], users: [] };
  assert(failing(join, empty, { ...remoteInvite, memberCount: MAX_MEMBERS_PER_FAMILY }).includes("member_limit"), "a full remote family is closed");
  assert(failing(join, empty, { ...remoteInvite, hasOwner: false }).includes("family_has_owner"), "a family without an owner is not ready for joining");
});

test("registration", "the SQL lookup is read-only and join_family checks the owner", () => {
  assert(schema.includes("function invite_family(p_code text) returns jsonb"), "the invite card RPC is missing");
  assert(schema.includes("grant execute on function invite_family(text)"), "the anonymous lookup grant is missing");
  const join = schema.slice(schema.indexOf("function join_family"), schema.indexOf("$$;", schema.indexOf("function join_family")));
  assert(join.includes("role = 'owner'"), "join_family does not check that an owner exists");
  assert(join.includes("'invite_code', v_code"), "the join result does not return the household code");
  assert(!/insert\s+into\s+(families|users)/i.test(schema.slice(schema.indexOf("function invite_family"), schema.indexOf("$$;", schema.indexOf("function invite_family")))), "the lookup must never write");
});

