
import { readFileSync } from "node:fs";
import { test } from "./harness";

const TABLES = ["families", "users", "user_preferences", "categories", "accounts", "tags", "transactions", "budgets", "transaction_tags"];

function env(name: string): string {
  const fromProcess = process.env[name];
  if (fromProcess) return fromProcess;
  try {
    const raw = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
    const line = raw.split(/\r?\n/).find((l) => l.startsWith(`${name}=`));
    return line ? line.slice(name.length + 1).replace(/^"|"$/g, "").trim() : "";
  } catch {
    return "";
  }
}

const URL_BASE = env("VITE_SUPABASE_URL").replace(/\/+$/, "");
const ANON = env("VITE_SUPABASE_ANON_KEY");

interface Reply {
  status: number;
  body: unknown;
}

async function rest(path: string, init?: RequestInit): Promise<Reply> {
  const res = await fetch(`${URL_BASE}/rest/v1/${path}`, {
    ...init,
    headers: { apikey: ANON, Authorization: `Bearer ${ANON}`, "Content-Type": "application/json", Accept: "application/json", ...(init?.headers ?? {}) },
  });
  const text = await res.text();
  let body: unknown = text;
  try {
    body = JSON.parse(text);
  } catch {
    /* plain text error bodies stay as they are */
  }
  return { status: res.status, body };
}

const rows = (body: unknown): unknown[] => (Array.isArray(body) ? body : []);
const forbidden = (status: number): boolean => status === 401 || status === 403;

/**
 * PostgREST answers PGRST202 when a function is not in the database. For the
 * security question the answer is the same either way - the anonymous caller
 * gets no data - but the difference has to be printed, because "not deployed
 * in this project yet" is information the reader needs.
 */
function rpcAnonymouslyUnreachable(body: unknown): boolean {
  return JSON.stringify(body).includes("PGRST202");
}

function guard(): void {
  if (!URL_BASE || !ANON) throw new Error("VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY are not available - run this suite from the project root");
}

/* ------------------------------------------- two real households, for the cross family checks */

interface Probe {
  email: string;
  password: string;
  familyName: string;
}

/**
 * Two throwaway households, created once and reused by every later run. Real
 * access tokens are the only way to ask the question the instructor will ask:
 * what happens when somebody from the Serik family knocks at the Nurmakhanbetov
 * family rows. The anon key cannot answer that, because it is refused
 * everywhere, including where it should be.
 */
const PROBE_A: Probe = { email: "probe.owner.a@rls-family.test", password: "probe-family-2026", familyName: "RLS probe family A" };
const PROBE_B: Probe = { email: "probe.owner.b@rls-family.test", password: "probe-family-2026", familyName: "RLS probe family B" };

async function passwordToken(p: Probe): Promise<string> {
  const res = await fetch(`${URL_BASE}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: ANON, "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ email: p.email, password: p.password }),
  });
  const body = (await res.json().catch(() => ({}))) as { access_token?: string; error_description?: string };
  if (!body.access_token) throw new Error(`the probe account ${p.email} cannot sign in: ${body.error_description ?? `HTTP ${res.status}`}`);
  return body.access_token;
}

async function signInOrRegister(p: Probe): Promise<string> {
  guard();
  try {
    return await passwordToken(p);
  } catch (e) {
    // First run against a fresh project: the household does not exist yet, so
    // the same SECURITY DEFINER path the login screen uses creates it.
    const r = await rest("rpc/register_family", {
      method: "POST",
      body: JSON.stringify({ p_family_name: p.familyName, p_full_name: p.email.split(".")[1], p_email: p.email, p_password: p.password, p_currency: "KZT" }),
    });
    if (r.status !== 200) throw new Error(`${(e as Error).message}; register_family answered HTTP ${r.status} ${JSON.stringify(r.body).slice(0, 140)}`);
    return passwordToken(p);
  }
}

/** Same REST call as the anon helper, but standing in the door as a member. */
async function as(token: string, path: string, init?: RequestInit): Promise<Reply> {
  const res = await fetch(`${URL_BASE}/rest/v1/${path}`, {
    ...init,
    headers: { apikey: ANON, Authorization: `Bearer ${token}`, "Content-Type": "application/json", Accept: "application/json", ...(init?.headers ?? {}) },
  });
  const text = await res.text();
  let body: unknown = text;
  try {
    body = JSON.parse(text);
  } catch {
    /* plain text error bodies stay as they are */
  }
  return { status: res.status, body };
}

interface Household {
  token: string;
  userId: string;
  familyId: string;
  familyName: string;
  categoryId: string;
  accountId: string;
  tagId: string;
}

async function household(p: Probe): Promise<Household> {
  const token = await signInOrRegister(p);
  const fam = rows((await as(token, "families?select=id,name")).body)[0] as Record<string, unknown>;
  const me = rows((await as(token, "users?select=id")).body)[0] as Record<string, unknown>;
  const cat = rows((await as(token, "categories?select=id&type=eq.expense&limit=1&order=name.asc")).body)[0] as Record<string, unknown>;
  const acc = rows((await as(token, "accounts?select=id&limit=1&order=name.asc")).body)[0] as Record<string, unknown>;
  const tag = rows((await as(token, "tags?select=id&limit=1&order=label.asc")).body)[0] as Record<string, unknown>;
  if (!fam || !me || !cat || !acc || !tag) throw new Error(`the probe household ${p.familyName} is not fully seeded - run supabase/schema.sql and supabase/seed.sql`);
  return {
    token,
    userId: String(me.id),
    familyId: String(fam.id),
    familyName: String(fam.name),
    categoryId: String(cat.id),
    accountId: String(acc.id),
    tagId: String(tag.id),
  };
}

let cacheA: Household | null = null;
let cacheB: Household | null = null;

async function probeA(): Promise<Household> {
  cacheA = cacheA ?? (await household(PROBE_A));
  return cacheA;
}

async function probeB(): Promise<Household> {
  cacheB = cacheB ?? (await household(PROBE_B));
  return cacheB;
}

/** One movement written by [from] into its own household, addressed by id afterwards. */
async function ownMovement(from: Household, description: string): Promise<string> {
  const r = await as(from.token, "transactions", {
    method: "POST",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify({
      family_id: from.familyId,
      category_id: from.categoryId,
      account_id: from.accountId,
      created_by: from.userId,
      type: "expense",
      amount: 1111,
      description,
      tx_date: "2026-11-05",
    }),
  });
  const row = rows(r.body)[0] as Record<string, unknown> | undefined;
  if (!row) throw new Error(`a household could not write its own movement: HTTP ${r.status} ${JSON.stringify(r.body).slice(0, 160)}`);
  return String(row.id);
}

async function forget(from: Household, id: string): Promise<void> {
  await as(from.token, `transactions?id=eq.${id}`, { method: "DELETE" });
}

export function registerLiveRlsTests(): void {
  const suite = "role layer security (live postgres)";

  test(suite, "1. all nine tables answer the anon key with zero rows", async () => {
    guard();
    const counts: string[] = [];
    for (const table of TABLES) {
      const r = await rest(`${table}?select=*`);
      if (r.status !== 200 && !forbidden(r.status)) throw new Error(`${table}: unexpected HTTP ${r.status}`);
      const n = rows(r.body).length;
      counts.push(`${table}=${n}`);
      if (n !== 0) throw new Error(`${table} leaked ${n} row(s) to an anonymous caller`);
    }
    console.log(`      ${counts.join(", ")}`);
  });

  test(suite, "2. no member email is discoverable through the users table", async () => {
    guard();
    const r = await rest("users?select=email");
    if (rows(r.body).length !== 0) throw new Error("the users table exposed rows to the anon key");
  });

  test(suite, "3. a filter cannot be used to peek at one row", async () => {
    guard();
    const r = await rest("transactions?select=*&limit=1&id=eq.00000000-0000-0000-0000-000000000000");
    if (rows(r.body).length !== 0) throw new Error("a primary-key filter bypassed row level security");
  });

  test(suite, "4. the anon key writes no transaction", async () => {
    guard();
    // return=representation is what makes this a proof instead of a status code:
    // PostgreSQL hands back the row it actually wrote. An anonymous caller must
    // get either a refusal or an empty list, never the new row.
    const probe = `rls probe ${Date.now()}`;
    const r = await rest("transactions", {
      method: "POST",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({ id: "00000000-0000-0000-0000-000000000000", family_id: "00000000-0000-0000-0000-000000000000", type: "expense", amount: 1, description: probe, tx_date: "2026-11-01" }),
    });
    const written = rows(r.body);
    if (written.length > 0) throw new Error(`the anon key inserted a transaction (HTTP ${r.status})`);
    if (r.status !== 400 && r.status !== 401 && r.status !== 403) {
      throw new Error(`insert was answered with HTTP ${r.status}, expected a refusal`);
    }
  });

  test(suite, "5. the anon key may not create a family", async () => {
    guard();
    const r = await rest("families", {
      method: "POST",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({ name: "rls probe family", currency: "KZT" }),
    });
    if (rows(r.body).length > 0) throw new Error("the anon key inserted a family");
    if (!forbidden(r.status)) throw new Error(`insert into families was answered with HTTP ${r.status}, expected 401 or 403`);
  });

  test(suite, "6. the anon key updates no budget", async () => {
    guard();
    const r = await rest("budgets?id=eq.00000000-0000-0000-0000-000000000000", {
      method: "PATCH",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({ limit_amount: 1 }),
    });
    if (r.status !== 204 && rows(r.body).length > 0) {
      throw new Error(`the anon key changed a budget row: HTTP ${r.status} ${JSON.stringify(r.body).slice(0, 120)}`);
    }
  });

  test(suite, "7. the anon key deletes no transaction", async () => {
    guard();
    const r = await rest("transactions?id=eq.00000000-0000-0000-0000-000000000000", {
      method: "DELETE",
      headers: { Prefer: "return=representation" },
    });
    if (r.status !== 204 && rows(r.body).length > 0) {
      throw new Error(`the anon key deleted a transaction row: HTTP ${r.status} ${JSON.stringify(r.body).slice(0, 120)}`);
    }
  });

  test(suite, "8. import_movements() gives the anon caller nothing", async () => {
    guard();
    const r = await rest("rpc/import_movements", { method: "POST", body: JSON.stringify({ p_rows: [] }) });
    if (r.status === 200 && typeof r.body === "object" && r.body !== null && "inserted" in (r.body as Record<string, unknown>)) {
      throw new Error("the import RPC accepted an anonymous caller");
    }
    if (forbidden(r.status)) return;
    if (rpcAnonymouslyUnreachable(r.body)) {
      console.log("      note: import_movements() is not in this project yet (PGRST202) - nothing to reach, apply supabase/schema.sql");
      return;
    }
    const message = JSON.stringify(r.body);
    if (!/row level security|permission denied|not authorized/i.test(message)) throw new Error(`unexpected answer HTTP ${r.status}: ${message.slice(0, 160)}`);
  });

  test(suite, "9. email_is_taken() never leaks a row to the anon caller", async () => {
    guard();
    const r = await rest("rpc/email_is_taken", { method: "POST", body: JSON.stringify({ p_email: "nobody-at-all@rls-probe.invalid" }) });
    if (rpcAnonymouslyUnreachable(r.body)) {
      console.log("      note: email_is_taken() is not in this project yet (PGRST202) - an anonymous caller cannot read any address");
      return;
    }
    if (r.status !== 200 || typeof r.body !== "boolean") throw new Error(`expected a boolean, got HTTP ${r.status} ${JSON.stringify(r.body).slice(0, 160)}`);
    if (r.body !== false) throw new Error("a made-up address reported as taken");
  });

  test(suite, "10. family_by_invite_code() returns an id or null, not the family", async () => {
    guard();
    const r = await rest("rpc/family_by_invite_code", { method: "POST", body: JSON.stringify({ p_code: "F0000" }) });
    if (rpcAnonymouslyUnreachable(r.body)) {
      console.log("      note: family_by_invite_code() is not in this project yet (PGRST202) - no invite lookup is exposed to the anon key");
      return;
    }
    if (r.status !== 200) throw new Error(`expected HTTP 200, got ${r.status} ${JSON.stringify(r.body).slice(0, 160)}`);
    if (r.body !== null && typeof r.body !== "string") throw new Error("the lookup returned a structure instead of a single id");
    if (typeof r.body === "string" && !/^[0-9a-f-]{36}$/.test(r.body)) throw new Error("the lookup returned something that is not a uuid");
  });

  /* -------------------------------------------------------------------------------------
     Checks 11 to 19 ask the same questions as members. The anonymous key can only prove
     that everything is closed; Azamat's topic is what happens between two open doors, so
     these nine checks sign in as the owners of two throwaway households and try to reach
     each other's rows. Every probe row it writes is deleted again inside the same check.
     ------------------------------------------------------------------------------------- */

  const PROBE_NOTE = "cross family probe";

  /** Rows the members of [h] see in one table, as plain objects. */
  async function visible(h: Household, table: string): Promise<Record<string, unknown>[]> {
    return rows((await as(h.token, `${table}?select=*`)).body) as Record<string, unknown>[];
  }

  /** Remove the leftovers of an interrupted earlier run before measuring anything. */
  async function clearNotes(...houses: Household[]): Promise<void> {
    for (const h of houses) await as(h.token, `transactions?description=eq.${encodeURIComponent(PROBE_NOTE)}`, { method: "DELETE" });
  }

  test(suite, "11. two probe households sign in and get two different families", async () => {
    const a = await probeA();
    const b = await probeB();
    if (a.familyId === b.familyId) throw new Error("both probe accounts landed in one family - the isolation checks below would prove nothing");
    console.log(`      ${a.familyName} ${a.familyId.slice(0, 8)} - ${b.familyName} ${b.familyId.slice(0, 8)}`);
  });

  test(suite, "12. a member reads exactly one family row: their own", async () => {
    const a = await probeA();
    const b = await probeB();
    for (const [h, other] of [[a, b], [b, a]] as const) {
      const families = await visible(h, "families");
      if (families.length !== 1) throw new Error(`${h.familyName} sees ${families.length} families, expected 1`);
      if (String(families[0].id) !== h.familyId) throw new Error(`${h.familyName} was handed another family row`);
      if (families.some((f) => String(f.id) === other.familyId)) throw new Error(`${h.familyName} read ${other.familyName}`);
      const members = await visible(h, "users");
      if (members.some((m) => String(m.family_id) !== h.familyId)) throw new Error(`${h.familyName} read a member of another family`);
    }
  });

  test(suite, "13. a movement of one family is invisible to the other", async () => {
    const a = await probeA();
    const b = await probeB();
    await clearNotes(a, b);
    const id = await ownMovement(b, PROBE_NOTE);
    try {
      const asOwner = rows((await as(b.token, `transactions?id=eq.${id}&select=id`)).body);
      if (asOwner.length !== 1) throw new Error(`family B cannot even read the movement it wrote (HTTP ${JSON.stringify(asOwner)})`);
      const peek = await as(a.token, `transactions?id=eq.${id}&select=*`);
      if (rows(peek.body).length !== 0) throw new Error("family A read a movement of family B by primary key");
      const byNote = await as(a.token, `transactions?description=eq.${encodeURIComponent(PROBE_NOTE)}&select=*`);
      if (rows(byNote).length !== 0) throw new Error("a description filter leaked family B rows to family A");
    } finally {
      await forget(b, id);
    }
  });

  test(suite, "14. a member writes no row into another family", async () => {
    const a = await probeA();
    const b = await probeB();
    await clearNotes(a, b);
    const before = (await visible(b, "transactions")).length;
    const r = await as(a.token, "transactions", {
      method: "POST",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({ family_id: b.familyId, category_id: a.categoryId, account_id: a.accountId, created_by: a.userId, type: "expense", amount: 1, description: PROBE_NOTE, tx_date: "2026-11-05" }),
    });
    if (rows(r.body).length > 0) throw new Error(`family A inserted a row into family B (HTTP ${r.status})`);
    if (!forbidden(r.status) && r.status !== 400) throw new Error(`expected a refusal, got HTTP ${r.status} ${JSON.stringify(r.body).slice(0, 140)}`);
    const after = (await visible(b, "transactions")).length;
    if (after !== before) throw new Error(`family B gained ${after - before} row(s) from an outsider`);
  });

  test(suite, "15. every row a member reads carries their own family id", async () => {
    const a = await probeA();
    const checked: string[] = [];
    for (const table of ["categories", "accounts", "tags", "budgets", "transactions"]) {
      const seen = await visible(a, table);
      const foreign = seen.filter((row) => String(row.family_id) !== a.familyId);
      if (foreign.length > 0) throw new Error(`${table} handed ${foreign.length} row(s) of another family to ${a.familyName}`);
      checked.push(`${table}=${seen.length}`);
    }
    console.log(`      ${a.familyName}: ${checked.join(", ")}, all rows inside its own family`);
  });

  test(suite, "16. a member cannot move their own account into another family", async () => {
    const a = await probeA();
    const b = await probeB();
    const r = await as(a.token, `users?id=eq.${a.userId}`, {
      method: "PATCH",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({ family_id: b.familyId }),
    });
    if (rows(r.body).length > 0) throw new Error(`an owner re-pointed their membership into ${b.familyName} (HTTP ${r.status})`);
    // An error is not required here, and neither is an empty 200: row level
    // security makes the caller's own row invisible to a write that points it
    // at another family, so the update matches nothing. Either way the proof is
    // the read below, which is the only answer that matters.
    if (r.status >= 500) throw new Error(`the server broke instead of refusing: HTTP ${r.status}`);
    const still = rows((await as(a.token, `users?id=eq.${a.userId}&select=family_id`)).body)[0] as Record<string, unknown>;
    if (String(still?.family_id) !== a.familyId) throw new Error("the membership row left its family after all");
  });

  test(suite, "17. the tag bridge cannot be used to reach another family", async () => {
    const a = await probeA();
    const b = await probeB();
    await clearNotes(a, b);
    const id = await ownMovement(b, PROBE_NOTE);
    try {
      const write = await as(a.token, "transaction_tags", {
        method: "POST",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify({ transaction_id: id, tag_id: a.tagId }),
      });
      if (rows(write.body).length > 0) throw new Error(`family A tagged a movement of family B (HTTP ${write.status})`);
      if (!forbidden(write.status) && write.status !== 400) throw new Error(`expected a refusal, got HTTP ${write.status} ${JSON.stringify(write.body).slice(0, 140)}`);
      const links = await as(b.token, `transaction_tags?transaction_id=eq.${id}&select=*`);
      if (rows(links.body).length !== 0) throw new Error("family B's movement carries a tag written by an outsider");
      const untag = await as(a.token, `transaction_tags?transaction_id=eq.${id}`, {
        method: "DELETE",
        headers: { Prefer: "return=representation" },
      });
      if (rows(untag.body).length > 0) throw new Error("family A deleted rows of family B");
    } finally {
      await forget(b, id);
    }
  });

  test(suite, "18. a movement cannot borrow a category, an account or an author from another family", async () => {
    const a = await probeA();
    const b = await probeB();
    await clearNotes(a, b);
    // The row is addressed to family A, so the row level policies are satisfied.
    // What makes it impossible is the scope trigger: the referenced rows belong
    // to somebody else.
    const r = await as(a.token, "transactions", {
      method: "POST",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({ family_id: a.familyId, category_id: b.categoryId, account_id: a.accountId, created_by: a.userId, type: "expense", amount: 2, description: PROBE_NOTE, tx_date: "2026-11-05" }),
    });
    if (rows(r.body).length > 0) throw new Error(`a movement was filed under another family's category (HTTP ${r.status})`);
    const message = JSON.stringify(r.body);
    if (!/another family|42501|row level security|permission denied/i.test(message)) throw new Error(`expected the scope guard to refuse, got HTTP ${r.status} ${message.slice(0, 160)}`);
    const leftovers = rows((await as(a.token, `transactions?description=eq.${encodeURIComponent(PROBE_NOTE)}&select=id`)).body);
    if (leftovers.length !== 0) throw new Error("the refused movement stayed in the table");
    console.log(`      refused: ${message.slice(0, 96)}`);
  });

  test(suite, "19. import_movements() files nothing under another family's ids", async () => {
    const a = await probeA();
    const b = await probeB();
    await clearNotes(a, b);
    const before = (await visible(a, "transactions")).length;
    const r = await as(a.token, "rpc/import_movements", {
      method: "POST",
      body: JSON.stringify({ p_rows: [{ categoryId: b.categoryId, accountId: b.accountId, type: "expense", amount: 3, description: PROBE_NOTE, date: "2026-11-05", importKey: `rls-cross-${Date.now()}` }] }),
    });
    if (rpcAnonymouslyUnreachable(r.body)) throw new Error("import_movements() is not in this project yet - apply supabase/schema.sql");
    if (forbidden(r.status)) return; // closed at the function level: nothing to import
    const answer = r.body as { inserted?: number; skipped?: number };
    if ((answer.inserted ?? 0) !== 0) throw new Error(`the import RPC wrote ${answer.inserted} row(s) out of another family's ids`);
    const after = (await visible(a, "transactions")).length;
    if (after !== before) throw new Error(`the family gained ${after - before} row(s) from an import of foreign ids`);
    await as(a.token, `transactions?description=eq.${encodeURIComponent(PROBE_NOTE)}`, { method: "DELETE" });
  });

  test(suite, "20. an anonymous invite lookup returns only the family card", async () => {
    guard();
    const a = await probeA();
    const family = rows((await as(a.token, "families?select=invite_code")).body)[0] as Record<string, unknown> | undefined;
    const code = String(family?.invite_code ?? "");
    if (!code) throw new Error("the probe family has no invite code");
    const known = await rest("rpc/invite_family", { method: "POST", body: JSON.stringify({ p_code: code }) });
    if (rpcAnonymouslyUnreachable(known.body)) throw new Error("invite_family() is not deployed - apply supabase/migrations/20261123_invite_family.sql");
    if (known.status !== 200 || !known.body || typeof known.body !== "object") throw new Error(`expected a family card, got HTTP ${known.status} ${JSON.stringify(known.body).slice(0, 140)}`);
    const card = known.body as Record<string, unknown>;
    if (String(card.family_id) !== a.familyId) throw new Error("the lookup returned another family");
    if (typeof card.member_count !== "number" || typeof card.has_owner !== "boolean") throw new Error("the family card has no member count or owner state");
    const leaked = Object.keys(card).filter((key) => /email|transaction|amount|balance|password/i.test(key));
    if (leaked.length > 0) throw new Error(`the invite card exposed protected fields: ${leaked.join(", ")}`);
    const missing = await rest("rpc/invite_family", { method: "POST", body: JSON.stringify({ p_code: "F0000" }) });
    if (missing.status !== 200 || missing.body !== null) throw new Error("an unknown code must answer null");

    const demo = await rest("rpc/invite_family", { method: "POST", body: JSON.stringify({ p_code: "F0008" }) });
    if (demo.status !== 200 || !demo.body || typeof demo.body !== "object") {
      throw new Error("the README demo code F0008 has no family card - apply supabase/migrations/20261124_restore_demo_invite.sql");
    }
    const demoCard = demo.body as Record<string, unknown>;
    if (String(demoCard.family_id) !== "600ac8e2-3ea2-ce26-72c5-bce83594a403") throw new Error("F0008 returned another family");
    if (Number(demoCard.member_count) !== 4 || demoCard.has_owner !== true) throw new Error("the demo family card has the wrong member or owner count");
  });
}

export function liveSuiteAvailable(): boolean {
  return Boolean(URL_BASE && ANON);
}
