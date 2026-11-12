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
}

export function liveSuiteAvailable(): boolean {
  return Boolean(URL_BASE && ANON);
}
