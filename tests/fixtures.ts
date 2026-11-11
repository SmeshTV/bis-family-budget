/*
 * Fixtures every suite shares.
 *
 * buildSeedDb() is the deterministic offline dataset, the same 84 movements the
 * defence demonstrates, so a number in a test failure is a number a person can
 * reproduce by running npm test twice.
 */
import { buildSeedDb } from "../src/seed";
import type { DB, Transaction } from "../src/types";

export function demoDb(): DB {
  return buildSeedDb();
}

export function emptyDb(): DB {
  const base = buildSeedDb();
  return {
    ...base,
    transactions: [],
    transactionTags: [],
    budgets: [],
  };
}

/** One expense in Groceries for the given month, with an id easy to assert on. */
export function movement(over: Partial<Transaction> & { id: string }): Transaction {
  const base = buildSeedDb();
  const groceries = base.categories.find((c) => c.name === "Groceries")!;
  const cash = base.accounts.find((a) => a.name === "Cash wallet")!;
  const owner = base.users.find((u) => u.role === "owner")!;
  return {
    familyId: base.families[0].id,
    categoryId: groceries.id,
    accountId: cash.id,
    createdBy: owner.id,
    type: "expense",
    amount: 1000,
    description: "test movement",
    date: "2026-11-05",
    recurrence: "none",
    isRecurring: false,
    importKey: null,
    ...over,
  };
}

export function withTransactions(extra: Transaction[]): DB {
  const base = buildSeedDb();
  return { ...base, transactions: [...base.transactions, ...extra] };
}
