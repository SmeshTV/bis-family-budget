/*
 * Optional Supabase (PostgREST) layer.
 *
 * The application is offline-first: it always works from the built-in dataset
 * stored in localStorage, which is what the defence demonstrates when the
 * campus network fails. When VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY are
 * present the store additionally
 *   - signs a family member in with email and password (GoTrue) and pulls the
 *     nine tables with that member's access token, so the RLS policies can see
 *     auth.uid(),
 *   - pushes every accepted mutation in the background through an outbox,
 *   - reports the live status so the admin panel can show a real connection.
 *
 * Nothing here can break the offline demo: every call is wrapped, and a
 * failure only downgrades the status.
 */
import type { Account, Budget, Category, DB, Transaction, TransactionTag, User } from "./types";

export type SyncStatus = "offline" | "syncing" | "live" | "error";

export interface RemoteConfig {
  url: string;
  anonKey: string;
  /**
   * Access token issued by Supabase Auth. Row level security keys everything off
   * auth.uid(), so without it PostgREST answers with zero rows; the anon key only
   * opens the door, the token says who is standing in it.
   */
  accessToken?: string;
}

export function remoteConfig(): RemoteConfig | null {
  const env = (import.meta as unknown as { env: Record<string, string | undefined> }).env ?? {};
  const url = env.VITE_SUPABASE_URL;
  const anonKey = env.VITE_SUPABASE_ANON_KEY;
  if (!url || !anonKey) return null;
  return { url: url.replace(/\/+$/, ""), anonKey };
}

const OUTBOX_KEY = "fbt.outbox.v1";
const AUTH_KEY = "fbt.auth.v1";

export interface AuthSession {
  accessToken: string;
  refreshToken: string;
  userId: string;
  email: string;
  expiresAt: number;
}

export function readAuthSession(): AuthSession | null {
  try {
    const raw = localStorage.getItem(AUTH_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as AuthSession;
    return s.accessToken && s.expiresAt > Date.now() + 30_000 ? s : null;
  } catch {
    return null;
  }
}

export function writeAuthSession(session: AuthSession | null): void {
  if (session) localStorage.setItem(AUTH_KEY, JSON.stringify(session));
  else localStorage.removeItem(AUTH_KEY);
}

/**
 * Password sign-in against the GoTrue endpoint. Returns the session the store
 * then attaches to every PostgREST call.
 */
export async function signIn(cfg: RemoteConfig, email: string, password: string): Promise<AuthSession> {
  const res = await fetch(`${cfg.url}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: cfg.anonKey },
    body: JSON.stringify({ email, password }),
  });
  const body = (await res.json().catch(() => ({}))) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    msg?: string;
    error_description?: string;
    user?: { id?: string; email?: string };
  };
  if (!res.ok || !body.access_token) {
    throw new Error(body.msg || body.error_description || `sign-in failed with HTTP ${res.status}`);
  }
  return {
    accessToken: body.access_token,
    refreshToken: body.refresh_token ?? "",
    userId: body.user?.id ?? "",
    email: body.user?.email ?? email,
    expiresAt: Date.now() + (body.expires_in ?? 3600) * 1000,
  };
}

export async function signOut(cfg: RemoteConfig, accessToken: string): Promise<void> {
  try {
    await fetch(`${cfg.url}/auth/v1/logout`, {
      method: "POST",
      headers: { apikey: cfg.anonKey, Authorization: `Bearer ${accessToken}` },
    });
  } catch {
    /* the local session is dropped either way */
  }
}

/* ------------------------------------------------------- password recovery */

/**
 * Ask GoTrue to e-mail a recovery link. A real deployment returns 200 whether
 * or not the address exists, and the screen must repeat that wording back to
 * the person: anything more specific would turn the login page into a tool for
 * discovering which e-mails already have a household.
 */
export async function requestPasswordRecovery(cfg: RemoteConfig, email: string): Promise<void> {
  const res = await fetch(`${cfg.url}/auth/v1/recover`, {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: cfg.anonKey },
    body: JSON.stringify({ email }),
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error_description?: string; msg?: string };
    throw new Error(body.error_description || body.msg || `recovery request failed with HTTP ${res.status}`);
  }
}

/**
 * What the recovery link in the e-mail carries, depending on the flow the
 * project uses. The parser is pure so the tests can feed it real link shapes
 * without a browser.
 */
export interface RecoveryTarget {
  kind: "access_token" | "token_hash";
  accessToken?: string;
  tokenHash?: string;
  type?: string;
}

export function parseRecoveryLink(href: string): RecoveryTarget | null {
  let url: URL;
  try {
    url = new URL(href, "http://localhost");
  } catch {
    return null;
  }
  if (!/[?#]/.test(href)) return null;
  const hash = new URLSearchParams(url.hash.replace(/^#/, ""));
  const query = url.searchParams;
  if (hash.get("type") === "recovery" && hash.get("access_token")) {
    return { kind: "access_token", accessToken: hash.get("access_token") ?? "", type: "recovery" };
  }
  const tokenHash = query.get("token_hash") ?? hash.get("token_hash");
  const type = query.get("type") ?? hash.get("type");
  if (tokenHash && type === "recovery") {
    return { kind: "token_hash", tokenHash, type };
  }
  return null;
}

/** Turns the token_hash from the link into a session, the same shape sign-in returns. */
export async function verifyRecoveryToken(cfg: RemoteConfig, tokenHash: string): Promise<AuthSession> {
  const res = await fetch(`${cfg.url}/auth/v1/verify`, {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: cfg.anonKey },
    body: JSON.stringify({ type: "recovery", token_hash: tokenHash }),
  });
  const body = (await res.json().catch(() => ({}))) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    error_description?: string;
    msg?: string;
    user?: { id?: string; email?: string };
  };
  if (!res.ok || !body.access_token) {
    throw new Error(body.error_description || body.msg || `recovery verification failed with HTTP ${res.status}`);
  }
  return {
    accessToken: body.access_token,
    refreshToken: body.refresh_token ?? "",
    userId: body.user?.id ?? "",
    email: body.user?.email ?? "",
    expiresAt: Date.now() + (body.expires_in ?? 3600) * 1000,
  };
}

/** What PUT /auth/v1/user hands back: sometimes a full session, sometimes just the user. */
export interface PasswordUpdate {
  accessToken: string;
  refreshToken: string;
  userId: string;
  email: string;
  expiresIn: number;
}

/** With a recovery session (or a signed-in one) the new password is one PUT away. */
export async function setPassword(cfg: RemoteConfig, accessToken: string, password: string): Promise<PasswordUpdate> {
  const res = await fetch(`${cfg.url}/auth/v1/user`, {
    method: "PUT",
    headers: { "Content-Type": "application/json", apikey: cfg.anonKey, Authorization: `Bearer ${accessToken}` },
    body: JSON.stringify({ password }),
  });
  const body = (await res.json().catch(() => ({}))) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    id?: string;
    email?: string;
    user?: { id?: string; email?: string };
    error_description?: string;
    msg?: string;
  };
  if (!res.ok) {
    throw new Error(body.error_description || body.msg || `password update failed with HTTP ${res.status}`);
  }
  return {
    accessToken: body.access_token ?? "",
    refreshToken: body.refresh_token ?? "",
    userId: body.user?.id ?? body.id ?? "",
    email: body.user?.email ?? body.email ?? "",
    expiresIn: body.expires_in ?? 3600,
  };
}

export type OutboxOp =
  | { table: "transactions"; action: "insert" | "update" | "delete"; id: string; row?: Record<string, unknown> }
  | { table: "transaction_tags"; action: "insert" | "delete"; id: string; row?: Record<string, unknown> }
  | { table: "categories" | "accounts" | "budgets" | "tags" | "users" | "user_preferences"; action: "insert" | "update" | "delete"; id: string; row?: Record<string, unknown> };

export function readOutbox(): OutboxOp[] {
  try {
    return JSON.parse(localStorage.getItem(OUTBOX_KEY) ?? "[]") as OutboxOp[];
  } catch {
    return [];
  }
}

export function writeOutbox(ops: OutboxOp[]): void {
  localStorage.setItem(OUTBOX_KEY, JSON.stringify(ops));
}

/* -------------------------------------------------------------- row mapping */

/** Column names the REST layer uses; the store works with camelCase. */
export function transactionRow(t: Transaction): Record<string, unknown> {
  return {
    id: t.id,
    family_id: t.familyId,
    category_id: t.categoryId,
    account_id: t.accountId,
    created_by: t.createdBy,
    type: t.type,
    amount: t.amount,
    description: t.description,
    tx_date: t.date,
    recurrence: t.recurrence,
    is_recurring: t.isRecurring,
    import_key: t.importKey ?? null,
  };
}

export function categoryRow(c: Category): Record<string, unknown> {
  return { id: c.id, family_id: c.familyId, name: c.name, type: c.type, color: c.color, icon: c.icon, is_active: c.isActive };
}

export function accountRow(a: Account): Record<string, unknown> {
  return { id: a.id, family_id: a.familyId, name: a.name, type: a.type, balance: a.balance };
}

export function budgetRow(b: Budget): Record<string, unknown> {
  return { id: b.id, family_id: b.familyId, category_id: b.categoryId, period: b.period, limit_amount: b.limitAmount };
}

export function userRow(u: User): Record<string, unknown> {
  return { id: u.id, family_id: u.familyId, full_name: u.fullName, email: u.email, role: u.role, created_at: u.createdAt };
}

function bearer(cfg: RemoteConfig): string {
  return cfg.accessToken && cfg.accessToken !== cfg.anonKey ? cfg.accessToken : cfg.anonKey;
}

function select(cfg: RemoteConfig, table: string): Promise<Record<string, unknown>[]> {
  return fetch(`${cfg.url}/rest/v1/${table}?select=*`, {
    headers: { apikey: cfg.anonKey, Authorization: `Bearer ${bearer(cfg)}`, Accept: "application/json" },
  }).then(async (r) => {
    if (!r.ok) throw new Error(`${table}: HTTP ${r.status}`);
    return (await r.json()) as Record<string, unknown>[];
  });
}

/** Reads every table and returns the shape the store works with. */
export async function fetchAll(cfg: RemoteConfig): Promise<DB> {
  const [families, users, preferences, categories, accounts, tags, transactions, budgets, transactionTags] = await Promise.all([
    select(cfg, "families"),
    select(cfg, "users"),
    select(cfg, "user_preferences"),
    select(cfg, "categories"),
    select(cfg, "accounts"),
    select(cfg, "tags"),
    select(cfg, "transactions"),
    select(cfg, "budgets"),
    select(cfg, "transaction_tags"),
  ]);

  if (!families.length) throw new Error("no readable rows: sign in as a family member, or run supabase/seed.sql");

  return {
    families: families.map((f) => ({
      id: String(f.id),
      name: String(f.name),
      currency: String(f.currency),
      createdAt: String(f.created_at),
      // The cloud stores the code; when the column is still empty the offline
      // derivation produces the same shape, so the Admin panel always shows one.
      inviteCode: f.invite_code ? String(f.invite_code) : undefined,
    })),
    users: users.map((u) => ({ id: String(u.id), familyId: String(u.family_id), fullName: String(u.full_name), email: String(u.email), role: String(u.role) as User["role"], createdAt: String(u.created_at) })),
    preferences: preferences.map((p) => ({ userId: String(p.user_id), language: String(p.language) as "en", monthlyReminderDay: Number(p.monthly_reminder_day) })),
    categories: categories.map((c) => ({ id: String(c.id), familyId: String(c.family_id), name: String(c.name), type: String(c.type) as "expense", color: String(c.color), icon: String(c.icon), isActive: Boolean(c.is_active) })),
    accounts: accounts.map((a) => ({ id: String(a.id), familyId: String(a.family_id), name: String(a.name), type: String(a.type) as Account["type"], balance: Number(a.balance) })),
    tags: tags.map((t) => ({ id: String(t.id), familyId: String(t.family_id), label: String(t.label) })),
    transactions: transactions.map((t) => ({
      id: String(t.id),
      familyId: String(t.family_id),
      categoryId: String(t.category_id),
      accountId: String(t.account_id),
      createdBy: String(t.created_by),
      type: String(t.type) as Transaction["type"],
      amount: Number(t.amount),
      description: String(t.description),
      date: String(t.tx_date),
      recurrence: String(t.recurrence) as Transaction["recurrence"],
      isRecurring: Boolean(t.is_recurring),
      importKey: t.import_key === null || t.import_key === undefined ? null : String(t.import_key),
    })),
    budgets: budgets.map((b) => ({ id: String(b.id), familyId: String(b.family_id), categoryId: String(b.category_id), period: String(b.period), limitAmount: Number(b.limit_amount) })),
    transactionTags: transactionTags.map((l) => ({ transactionId: String(l.transaction_id), tagId: String(l.tag_id) })) as TransactionTag[],
  };
}

/* ------------------------------------------------------------------ writing */

async function send(cfg: RemoteConfig, op: OutboxOp): Promise<void> {
  const base = `${cfg.url}/rest/v1/${op.table}`;
  const headers = { apikey: cfg.anonKey, Authorization: `Bearer ${bearer(cfg)}`, "Content-Type": "application/json", Prefer: "return=minimal" };
  const method = op.action === "insert" ? "POST" : op.action === "update" ? "PATCH" : "DELETE";
  // The bridge table has a composite key, so it is addressed by both columns.
  const url = op.action === "insert" ? base : op.table === "transaction_tags" ? `${base}?transaction_id=eq.${op.id}` : `${base}?id=eq.${op.id}`;
  const body = op.action === "delete" ? undefined : JSON.stringify(op.row ?? {});
  const res = await fetch(url, { method, headers, body });
  if (!res.ok) throw new Error(`${op.table} ${op.action}: HTTP ${res.status}`);
}

/** Sends everything queued so far; returns how many operations succeeded. */
export async function drainOutbox(cfg: RemoteConfig): Promise<{ sent: number; remaining: number }> {
  const queue = readOutbox();
  let sent = 0;
  for (const op of queue) {
    try {
      await send(cfg, op);
      sent++;
    } catch {
      writeOutbox(queue.slice(sent));
      return { sent, remaining: queue.length - sent };
    }
  }
  writeOutbox([]);
  return { sent, remaining: 0 };
}

export function enqueue(op: OutboxOp): void {
  writeOutbox([...readOutbox(), op]);
}

/* ------------------------------------------------------------------- rpcs */

/**
 * PostgREST exposes a database function as POST /rpc/<name>. The registration
 * functions are SECURITY DEFINER because an anonymous visitor has no rights on
 * the users and families tables at all: the function reads and writes on its own
 * rights and returns only what the caller is allowed to learn.
 */
export async function callRpc<T>(cfg: RemoteConfig, name: string, args: Record<string, unknown>): Promise<T> {
  const res = await fetch(`${cfg.url}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers: { apikey: cfg.anonKey, Authorization: `Bearer ${bearer(cfg)}`, "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(args),
  });
  const text = await res.text();
  let body: unknown = text;
  try {
    body = JSON.parse(text) as unknown;
  } catch {
    /* a plain text error body stays as it is */
  }
  if (!res.ok) {
    const message =
      typeof body === "object" && body !== null ? String((body as Record<string, unknown>).message ?? "") : String(body);
    // The functions raise 'registration_rejected: <reason>', which is exactly the
    // sentence the screen should show under the failing tick.
    const clean = message.replace(/^(?:registration|import)_rejected:\s*/i, "").trim();
    throw new Error(clean || `HTTP ${res.status}`);
  }
  return body as T;
}

export interface RegisterResult {
  family_id: string;
  user_id: string;
  invite_code?: string;
  email: string;
  role: string;
}

export interface ImportResult {
  requested: number;
  inserted: number;
  skipped: number;
}

/* ------------------------------------------------- the query used at defence */

export function spendingQuery(period: string): string {
  return [
    "select c.name as category, sum(t.amount) as spent,",
    "       b.limit_amount, round(sum(t.amount) / b.limit_amount * 100, 1) as usage_percent",
    "  from transactions t",
    "  join categories c on c.id = t.category_id",
    "  join budgets    b on b.category_id = t.category_id and b.period = to_char(t.tx_date, 'YYYY-MM')",
    ` where t.type = 'expense' and to_char(t.tx_date, 'YYYY-MM') = '${period}'`,
    " group by c.name, b.limit_amount",
    " order by spent desc;",
  ].join("\n");
}
