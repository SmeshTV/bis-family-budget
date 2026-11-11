/*
 * Registration checks (Nurmakhanbetov Arman).
 *
 * Until now the household existed because a seed file said so. For a real
 * family that is not enough: the first person to arrive has to be able to
 * create the family, and the rest have to be able to join it without inventing
 * a second copy of the same household. Both paths are decided here, as one
 * ordered list of named checks, so the screen can show a live tick list, the
 * store can refuse the write, and the same rules can be re-checked in SQL by
 * register_family() and join_family() in supabase/schema.sql.
 *
 * The rule that carries the security weight is the last one: the person who
 * registers is the only owner of the family they create, and a family is never
 * allowed to end up with no owner or two of them.
 */
import type { DB, Family, Role, User } from "./types";
import { ROLES, uid } from "./types";
import { shortHash } from "./dedupe";
import { seedAccounts, seedCategories, seedTags } from "./seed";

export type RegistrationMode = "new_family" | "join_family";

export interface RegistrationInput {
  mode: RegistrationMode;
  familyName: string;
  fullName: string;
  email: string;
  password: string;
  confirm: string;
  currency: string;
  inviteCode: string;
}

export interface RegistrationCheck {
  key: string;
  /** Message key resolved by i18n; kept in the check so the test can name it. */
  message: string;
  ok: boolean;
}

export const SUPPORTED_CURRENCIES = ["KZT", "USD", "EUR", "RUB"];
export const MIN_PASSWORD_LENGTH = 8;
export const MAX_MEMBERS_PER_FAMILY = 10;
export const MAX_FAMILIES = 50;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/**
 * The code a relative types in to join. Four characters derived from the family
 * id: short enough to send in a message, stable enough to print on a screen,
 * and not a secret — it only names the household, the password is what proves
 * the person.
 */
export function inviteCodeFor(family: Pick<Family, "id">): string {
  return `F${shortHash(family.id).slice(0, 4).toUpperCase()}`;
}

export function normaliseInviteCode(code: string): string {
  return code.trim().toUpperCase().replace(/\s+/g, "");
}

export function emptyRegistration(): RegistrationInput {
  return {
    mode: "new_family",
    familyName: "",
    fullName: "",
    email: "",
    password: "",
    confirm: "",
    currency: "KZT",
    inviteCode: "",
  };
}

export function emailTaken(db: DB, email: string): boolean {
  const q = email.trim().toLowerCase();
  return db.users.some((u) => u.email.toLowerCase() === q);
}

export function familyForInvite(db: DB, code: string): Family | undefined {
  const q = normaliseInviteCode(code);
  if (!q) return undefined;
  return db.families.find((f) => (f.inviteCode ?? inviteCodeFor(f)) === q);
}

function check(key: string, message: string, ok: boolean): RegistrationCheck {
  return { key, message, ok };
}

/**
 * The ordered list the login screen renders. Every rule is evaluated on every
 * keystroke, so the person registering sees which requirement is still open
 * instead of getting one error after a failed submit.
 */
export function checkRegistration(input: RegistrationInput, db: DB): RegistrationCheck[] {
  const isNew = input.mode === "new_family";
  const family = isNew ? undefined : familyForInvite(db, input.inviteCode);
  const members = family ? db.users.filter((u) => u.familyId === family.id) : [];

  const checks: RegistrationCheck[] = [
    check("name_required", "reg_name_required", input.fullName.trim().length >= 3),
    check("email_format", "reg_email_format", EMAIL_PATTERN.test(input.email.trim())),
    check("email_free", "reg_email_free", !emailTaken(db, input.email)),
    check("password_length", "reg_password_length", input.password.length >= MIN_PASSWORD_LENGTH),
    check("password_match", "reg_password_match", input.password.length > 0 && input.password === input.confirm),
  ];

  if (isNew) {
    checks.unshift(
      check("family_required", "reg_family_required", input.familyName.trim().length >= 2),
    );
    checks.push(
      check("currency_supported", "reg_currency", SUPPORTED_CURRENCIES.includes(input.currency)),
      check(
        "family_limit",
        "reg_family_limit",
        db.families.length < MAX_FAMILIES,
      ),
    );
  } else {
    checks.unshift(
      check("invite_exists", "reg_invite_unknown", Boolean(family)),
    );
    checks.push(
      check("member_limit", "reg_member_limit", Boolean(family) && members.length < MAX_MEMBERS_PER_FAMILY),
      check("family_has_owner", "reg_owner_exists", members.some((u) => u.role === "owner")),
    );
  }

  return checks;
}

export function registrationOk(checks: RegistrationCheck[]): boolean {
  return checks.every((c) => c.ok);
}

/** The first failing rule, the way the store refuses a write. */
export function registrationFailure(checks: RegistrationCheck[]): string | null {
  const failing = checks.find((c) => !c.ok);
  return failing ? failing.message : null;
}

export interface NewFamilyRecord {
  family: Family;
  owner: User;
}

/**
 * What a successful new-family registration produces: the household row and its
 * one owner. The invite code is generated here so the offline database and the
 * cloud agree on it without a round trip.
 */
export function buildNewFamily(input: RegistrationInput, now = new Date()): NewFamilyRecord {
  const id = uid("fam");
  const family: Family = {
    id,
    name: input.familyName.trim(),
    currency: input.currency,
    createdAt: now.toISOString().slice(0, 10),
    inviteCode: inviteCodeFor({ id }),
  };
  const owner: User = {
    id: uid("usr"),
    familyId: id,
    fullName: input.fullName.trim(),
    email: input.email.trim().toLowerCase(),
    role: "owner",
    createdAt: family.createdAt,
  };
  return { family, owner };
}

export function buildJoiningMember(input: RegistrationInput, family: Family, now = new Date()): User {
  return {
    id: uid("usr"),
    familyId: family.id,
    fullName: input.fullName.trim(),
    email: input.email.trim().toLowerCase(),
    // A person who joins never joins as an owner: that title is created with
    // the family and is passed on deliberately from the Admin panel.
    role: "member" as Role,
    createdAt: now.toISOString().slice(0, 10),
  };
}

export const ROLE_OPTIONS = ROLES;

/* ------------------------------------------------------- offline defaults */

/**
 * The starting taxonomy a new household gets: the same ten categories, four
 * accounts and six tags the demo family has, copied with the new family id and
 * fresh row ids. supabase/schema.sql does exactly this in seed_family_defaults(),
 * so a family registered offline and a family registered in the cloud open with
 * the same list rather than an empty screen.
 */
export function defaultsForFamily(familyId: string) {
  return {
    categories: seedCategories.map((c) => ({ ...c, id: uid(`cat`), familyId })),
    accounts: seedAccounts.map((a) => ({ ...a, id: uid(`acc`), familyId, balance: 0 })),
    tags: seedTags.map((t) => ({ ...t, id: uid(`tag`), familyId })),
  };
}
