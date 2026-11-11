/*
 * Duplicate control (Baidildanov Almansur).
 *
 * A household records a movement by hand and then uploads the bank statement
 * that contains the same payment, or presses the import button twice. Either way
 * the money must not be counted twice, so the question "is this movement already
 * in the database?" is answered in one place and the answer is enforced at three
 * levels:
 *
 *   1. the fingerprint below, a stable short hash of the five facts that make a
 *      movement what it is,
 *   2. the store, which refuses a manual duplicate unless the user insists,
 *   3. PostgreSQL, which holds a unique index on (family_id, import_key) and
 *      silently skips a repeated import through ON CONFLICT DO NOTHING.
 *
 * The hash is FNV-1a written out by hand: the same function runs in the browser,
 * in the Node test scripts and inside the seed export, so a fingerprint produced
 * offline equals the one stored in the cloud. No dependency, no Math.random.
 */
import type { Transaction } from "./types";

/** Description noise that must not hide a duplicate: case, "&" for "and", punctuation, spacing. */
export function normaliseDescription(text: string): string {
  return text
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function fnv1a(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, "0");
}

/** The same hash everywhere else a short stable code is needed. */
export function shortHash(text: string): string {
  return fnv1a(text);
}

export type FingerprintSource = Pick<
  Transaction,
  "date" | "type" | "amount" | "accountId" | "description"
>;

/**
 * The identity of a movement: same day, same direction, same amount in coins,
 * same account, same words. The category is deliberately not part of it, because
 * re-classifying a payment does not make it a second payment.
 */
export function fingerprint(tx: FingerprintSource): string {
  const body = [
    tx.date,
    tx.type,
    String(Math.round(tx.amount * 100)),
    tx.accountId,
    normaliseDescription(tx.description),
  ].join("|");
  return `fp_${fnv1a(body)}`;
}

export interface DuplicateGroup {
  key: string;
  rows: Transaction[];
  /** Rows the household should keep: the oldest entry wins. */
  keeperId: string;
  wasted: number;
}

export function hasDuplicate(existing: Transaction[], candidate: FingerprintSource): boolean {
  const key = fingerprint(candidate);
  return existing.some((tx) => (tx.importKey ?? fingerprint(tx)) === key);
}

/** The row to keep inside a group: earliest date, then smallest id, so the
 *  result never depends on the order the rows happened to arrive in. */
export function keeperOf(rows: Transaction[]): string {
  const sorted = [...rows].sort((a, b) =>
    a.date === b.date ? (a.id < b.id ? -1 : 1) : a.date < b.date ? -1 : 1,
  );
  return sorted[0].id;
}

export function duplicateGroups(transactions: Transaction[]): DuplicateGroup[] {
  const byKey = new Map<string, Transaction[]>();
  for (const tx of transactions) {
    const key = tx.importKey ?? fingerprint(tx);
    const bucket = byKey.get(key);
    if (bucket) bucket.push(tx);
    else byKey.set(key, [tx]);
  }
  return Array.from(byKey.entries())
    .filter(([, rows]) => rows.length > 1)
    .map(([key, rows]) => ({
      key,
      rows,
      keeperId: keeperOf(rows),
      wasted: rows.slice(1).reduce((s, r) => s + r.amount, 0),
    }))
    .sort((a, b) => b.rows.length - a.rows.length || b.wasted - a.wasted);
}

export interface DedupePlan {
  groups: DuplicateGroup[];
  keep: string[];
  drop: string[];
  /** How many tenge the double count would have added. */
  overstatement: number;
}

export function dedupePlan(transactions: Transaction[]): DedupePlan {
  const groups = duplicateGroups(transactions);
  const keep: string[] = [];
  const drop: string[] = [];
  for (const group of groups) {
    for (const row of group.rows) {
      if (row.id === group.keeperId) keep.push(row.id);
      else drop.push(row.id);
    }
  }
  return {
    groups,
    keep,
    drop,
    overstatement: groups.reduce((s, g) => s + g.wasted, 0),
  };
}

/**
 * The key a bank import writes into transactions.import_key. The row carries it
 * into PostgreSQL, where the unique partial index makes a second upload of the
 * same statement a no-op rather than a second expense.
 */
export function importKeyFor(tx: FingerprintSource): string {
  return fingerprint(tx);
}
