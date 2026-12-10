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
import type { DB, Family, Lang, Role, User } from "./types";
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

/** The small, non-secret family card returned by the anonymous invite lookup. */
export interface InviteFamily {
  familyId: string;
  name: string;
  inviteCode: string;
  currency: string;
  createdAt: string;
  memberCount: number;
  hasOwner: boolean;
}

export function familyFromInvite(invite: InviteFamily): Family {
  return {
    id: invite.familyId,
    name: invite.name,
    inviteCode: invite.inviteCode,
    currency: invite.currency,
    createdAt: invite.createdAt,
  };
}

/** Turns the observed PostgREST JSON shape into the card the screens use. */
export function inviteFamilyFromResult(value: unknown): InviteFamily | null {
  if (value === null) return null;
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("reg_cloud_unavailable");
  const row = value as Record<string, unknown>;
  const text = (key: string): string => {
    const item = row[key];
    if (typeof item !== "string" || !item.trim()) throw new Error("reg_cloud_unavailable");
    return item;
  };
  const memberCount = Number(row.member_count);
  if (!Number.isInteger(memberCount) || memberCount < 0 || typeof row.has_owner !== "boolean") throw new Error("reg_cloud_unavailable");
  return {
    familyId: text("family_id"),
    name: text("name"),
    inviteCode: normaliseInviteCode(text("invite_code")),
    currency: text("currency"),
    createdAt: text("created_at"),
    memberCount,
    hasOwner: row.has_owner,
  };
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
export function checkRegistration(
  input: RegistrationInput,
  db: DB,
  confirmedInvite?: InviteFamily | null,
): RegistrationCheck[] {
  const isNew = input.mode === "new_family";
  const localFamily = isNew ? undefined : familyForInvite(db, input.inviteCode);
  const invite = !isNew && confirmedInvite && normaliseInviteCode(confirmedInvite.inviteCode) === normaliseInviteCode(input.inviteCode)
    ? confirmedInvite
    : undefined;
  const family = invite ? familyFromInvite(invite) : localFamily;
  const members = family ? db.users.filter((u) => u.familyId === family.id) : [];
  const memberCount = invite?.memberCount ?? members.length;
  const hasOwner = invite?.hasOwner ?? members.some((u) => u.role === "owner");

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
      check("member_limit", "reg_member_limit", Boolean(family) && memberCount < MAX_MEMBERS_PER_FAMILY),
      check("family_has_owner", "reg_owner_exists", Boolean(family) && hasOwner),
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

/* ------------------------------------------------ households this device knows */

export interface KnownMember {
  id: string;
  fullName: string;
  email: string;
  role: Role;
}

/**
 * One household as the login screen remembers it. Row level security lets an
 * access token read only its own family, so the moment a person signs in
 * somewhere else the previous family disappears from the fetched data. Nothing
 * is lost in the database, only in this browser's view, and this list is what
 * keeps the door back open: the names, the codes and the member accounts of
 * every household this device has ever been inside.
 */
export interface KnownHousehold {
  familyId: string;
  name: string;
  inviteCode: string;
  currency: string;
  createdAt: string;
  members: KnownMember[];
  lastSeen: string;
  /** Where this copy of the household lives: the browser's own data or Supabase. */
  source: "offline" | "cloud";
}

export function householdsFromDb(db: DB, source: "offline" | "cloud" = "offline"): KnownHousehold[] {
  const today = new Date().toISOString().slice(0, 10);
  return db.families.map((f) => ({
    familyId: f.id,
    name: f.name,
    inviteCode: f.inviteCode ?? inviteCodeFor(f),
    currency: f.currency,
    createdAt: f.createdAt,
    members: db.users
      .filter((u) => u.familyId === f.id)
      .map((u) => ({ id: u.id, fullName: u.fullName, email: u.email, role: u.role })),
    lastSeen: today,
    source,
  }));
}

/**
 * Folds a freshly read household into the remembered list. A household is
 * replaced, never appended twice, and the list stays in the order the person
 * last saw them, newest first, so their own family is the top button.
 */
export function mergeHouseholds(known: KnownHousehold[], incoming: KnownHousehold[]): KnownHousehold[] {
  const byId = new Map(known.map((h) => [h.familyId, { ...h, source: h.source ?? ("offline" as const) }]));
  for (const h of incoming) byId.set(h.familyId, h);
  return Array.from(byId.values()).sort((a, b) => (a.lastSeen < b.lastSeen ? 1 : a.lastSeen > b.lastSeen ? -1 : 0));
}

/** The household a typed code belongs to, looked up without opening any list. */
export function householdByCode(known: KnownHousehold[], code: string): KnownHousehold | undefined {
  const q = normaliseInviteCode(code);
  if (!q) return undefined;
  return known.find((h) => h.inviteCode === q);
}

/**
 * The database the registration checks should run against. Row level security
 * hands a signed-in member exactly one household, so on this device a relative's
 * invite code can point at a family that is remembered but not currently loaded.
 * Without this union typing that code would fail the invite check before the
 * request ever reached PostgreSQL. Rows already present in db always win, the
 * remembered copy only fills the gaps.
 */
export function withRememberedHouseholds(db: DB, known: KnownHousehold[]): DB {
  const missing = known.filter((h) => !db.families.some((f) => f.id === h.familyId));
  if (!missing.length) return db;
  return {
    ...db,
    families: [
      ...db.families,
      ...missing.map((h): Family => ({ id: h.familyId, name: h.name, currency: h.currency, createdAt: h.createdAt, inviteCode: h.inviteCode })),
    ],
    users: [
      ...db.users,
      ...missing.flatMap((h) =>
        h.members.map((m): User => ({ id: m.id, familyId: h.familyId, fullName: m.fullName, email: m.email, role: m.role, createdAt: h.createdAt })),
      ),
    ],
  };
}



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

export interface NewHouseholdResult {
  db: DB;
  family: Family;
  owner: User;
}

/**
 * Registers a household offline without touching the others. The first version
 * of this screen replaced the whole local dataset, so creating a second family
 * hid the first one from the account list until the browser storage was reset:
 * the rows were still fine in PostgreSQL, only this device forgot them. Adding
 * instead of replacing keeps every household the device has legitimately seen.
 */
export function withNewHousehold(prev: DB, input: RegistrationInput, language: Lang, now = new Date()): NewHouseholdResult {
  const { family, owner } = buildNewFamily(input, now);
  const defaults = defaultsForFamily(family.id);
  return {
    family,
    owner,
    db: {
      families: [...prev.families.filter((f) => f.id !== family.id), family],
      users: [...prev.users.filter((u) => u.id !== owner.id), owner],
      preferences: [...prev.preferences.filter((p) => p.userId !== owner.id), { userId: owner.id, language, monthlyReminderDay: 10 }],
      categories: [...prev.categories, ...defaults.categories],
      accounts: [...prev.accounts, ...defaults.accounts],
      tags: [...prev.tags, ...defaults.tags],
      transactions: prev.transactions,
      transactionTags: prev.transactionTags,
      budgets: prev.budgets,
    },
  };
}

