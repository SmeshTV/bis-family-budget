/*
 * Role layer security, tested against the live Supabase project (Abilda).
 *
 * The offline suite proves the permission matrix in TypeScript and reads the
 * policy text; this suite proves that PostgreSQL actually enforces it. It runs
 * with the public anon key and no access token, which is exactly what an
 * attacker holding a leaked frontend key has. Row level security is a default
 * deny system, so the correct answer to every request is either "zero rows" or
 * "401/403" - a 200 with data in it is a vulnerability.
 *
 *   RUN_LIVE=1 npm run test:live
 *
 * The two credentials are read from .env.local, which is git-ignored, and are
 * never printed. Nothing here writes, so no test row has to be cleaned up.
 */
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

function guard(): void {
  if (!URL_BASE || !ANON) throw new Error("VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY are not available - run this suite from the project root");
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

  test(suite, "4. the anon key may not insert a transaction", async () => {
    guard();
    const r = await rest("transactions", {
      method: "POST",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify({ id: "00000000-0000-0000-0000-000000000000", family_id: "00000000-0000-0000-0000-000000000000", type: "expense", amount: 1, description: "rls probe", tx_date: "2026-11-01" }),
    });
    if (!forbidden(r.status)) throw new Error(`insert was answered with HTTP ${r.status}, expected 401 or 403`);
  });

  test(suite, "5. the anon key may not create a family", async () => {
    guard();
    const r = await rest("families", { method: "POST", body: JSON.stringify({ name: "rls probe family", currency: "KZT" }) });
    if (!forbidden(r.status)) throw new Error(`insert into families was answered with HTTP ${r.status}`);
  });

  test(suite, "6. the anon key may not update a budget", async () => {
    guard();
    const r = await rest("budgets?id=eq.00000000-0000-0000-0000-000000000000", {
      method: "PATCH",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify({ limit_amount: 1 }),
    });
    if (!forbidden(r.status)) throw new Error(`update was answered with HTTP ${r.status}`);
  });

  test(suite, "7. the anon key may not delete a transaction", async () => {
    guard();
    const r = await rest("transactions?id=eq.00000000-0000-0000-0000-000000000000", { method: "DELETE", headers: { Prefer: "return=minimal" } });
    if (!forbidden(r.status)) throw new Error(`delete was answered with HTTP ${r.status}`);
  });

  test(suite, "8. import_movements() refuses the anon caller", async () => {
    guard();
    const r = await rest("rpc/import_movements", { method: "POST", body: JSON.stringify({ p_rows: [] }) });
    if (r.status === 200 && typeof r.body === "object" && r.body !== null && "inserted" in (r.body as Record<string, unknown>)) {
      throw new Error("the import RPC accepted an anonymous caller");
    }
    if (forbidden(r.status)) return;
    const message = JSON.stringify(r.body);
    if (!/row level security|permission denied|not authorized/i.test(message)) throw new Error(`unexpected answer HTTP ${r.status}: ${message.slice(0, 160)}`);
  });

  test(suite, "9. email_is_taken() answers with one bit, never a row", async () => {
    guard();
    const r = await rest("rpc/email_is_taken", { method: "POST", body: JSON.stringify({ p_email: "nobody-at-all@rls-probe.invalid" }) });
    if (r.status !== 200 || typeof r.body !== "boolean") throw new Error(`expected a boolean, got HTTP ${r.status} ${JSON.stringify(r.body).slice(0, 160)}`);
    if (r.body !== false) throw new Error("a made-up address reported as taken");
  });

  test(suite, "10. family_by_invite_code() returns a uuid or null, not the family", async () => {
    guard();
    const r = await rest("rpc/family_by_invite_code", { method: "POST", body: JSON.stringify({ p_code: "F0000" }) });
    if (r.status !== 200) throw new Error(`expected HTTP 200, got ${r.status} ${JSON.stringify(r.body).slice(0, 160)}`);
    if (r.body !== null && typeof r.body !== "string") throw new Error("the lookup returned a structure instead of a single id");
    if (typeof r.body === "string" && !/^[0-9a-f-]{36}$/.test(r.body)) throw new Error("the lookup returned something that is not a uuid");
  });
}

export function liveSuiteAvailable(): boolean {
  return Boolean(URL_BASE && ANON);
}
