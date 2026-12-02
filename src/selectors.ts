import type { DB, Lang, Transaction } from "./types";
import { periodOf } from "./types";


export function familyDb(db: DB, familyId: string): DB {
  const transactions = db.transactions.filter((t) => t.familyId === familyId);
  const ids = new Set(transactions.map((t) => t.id));
  return {
    families: db.families.filter((f) => f.id === familyId),
    users: db.users.filter((u) => u.familyId === familyId),
    preferences: db.preferences.filter((p) => db.users.some((u) => u.id === p.userId && u.familyId === familyId)),
    categories: db.categories.filter((c) => c.familyId === familyId),
    accounts: db.accounts.filter((a) => a.familyId === familyId),
    tags: db.tags.filter((t) => t.familyId === familyId),
    transactionTags: db.transactionTags.filter((link) => ids.has(link.transactionId)),
    transactions,
    budgets: db.budgets.filter((b) => b.familyId === familyId),
  };
}

export function formatMoney(amount: number, currency: string, lang: Lang): string {
  const locale = lang === "kk" ? "ru-RU" : lang === "ru" ? "ru-RU" : "en-US";
  try {
    return new Intl.NumberFormat(locale, { style: "currency", currency, maximumFractionDigits: 0 }).format(amount);
  } catch {
    return `${Math.round(amount).toLocaleString(locale)} ${currency}`;
  }
}

export function currentPeriod(db: DB): string {
  const dates = db.transactions.map((t) => t.date).sort();
  return periodOf(dates[dates.length - 1] ?? new Date().toISOString().slice(0, 10));
}

export function periodList(db: DB): string[] {
  return Array.from(new Set(db.transactions.map((t) => periodOf(t.date)))).sort();
}

export function totalsFor(db: DB, period: string | null) {
  const rows = period ? db.transactions.filter((t) => periodOf(t.date) === period) : db.transactions;
  const income = rows.filter((t) => t.type === "income").reduce((s, t) => s + t.amount, 0);
  const expense = rows.filter((t) => t.type === "expense").reduce((s, t) => s + t.amount, 0);
  return { income, expense, net: income - expense, count: rows.length };
}

export function spendingByCategory(db: DB, period: string) {
  const rows = db.transactions.filter((t) => t.type === "expense" && periodOf(t.date) === period);
  const map = new Map<string, number>();
  for (const t of rows) map.set(t.categoryId, (map.get(t.categoryId) ?? 0) + t.amount);
  return Array.from(map.entries())
    .map(([categoryId, amount]) => {
      const category = db.categories.find((c) => c.id === categoryId);
      return { categoryId, amount, category };
    })
    .sort((a, b) => b.amount - a.amount);
}

export function budgetRows(db: DB, period: string) {
  const spent = new Map<string, number>();
  for (const t of db.transactions) {
    if (t.type !== "expense" || periodOf(t.date) !== period) continue;
    spent.set(t.categoryId, (spent.get(t.categoryId) ?? 0) + t.amount);
  }
  const expenseCategories = db.categories.filter((c) => c.type === "expense" && c.isActive);
  return expenseCategories.map((category) => {
    const budget = db.budgets.find((b) => b.categoryId === category.id && b.period === period);
    const used = spent.get(category.id) ?? 0;
    const limit = budget?.limitAmount ?? 0;
    return {
      category,
      budget,
      used,
      limit,
      remaining: limit > 0 ? limit - used : 0,
      ratio: limit > 0 ? used / limit : 0,
      over: limit > 0 && used > limit,
    };
  });
}

export function monthlyTrend(db: DB, months = 6) {
  const periods = periodList(db).slice(-months);
  return periods.map((period) => {
    const t = totalsFor(db, period);
    return { period, income: t.income, expense: t.expense, net: t.net };
  });
}

export function tagIdsFor(db: DB, transactionId: string): string[] {
  return db.transactionTags.filter((l) => l.transactionId === transactionId).map((l) => l.tagId);
}

export interface SearchHit {
  kind: "transaction" | "category" | "member" | "tag";
  id: string;
  title: string;
  subtitle: string;
  amount?: number;
  date?: string;
}

export function search(db: DB, term: string, scopes: string[], currency: string, lang: Lang): SearchHit[] {
  const q = term.trim().toLowerCase();
  if (!q) return [];
  const hits: SearchHit[] = [];

  if (scopes.includes("transaction")) {
    for (const t of db.transactions) {
      const category = db.categories.find((c) => c.id === t.categoryId)?.name ?? "";
      const account = db.accounts.find((a) => a.id === t.accountId)?.name ?? "";
      const author = db.users.find((u) => u.id === t.createdBy)?.fullName ?? "";
      const tags = tagIdsFor(db, t.id)
        .map((id) => db.tags.find((x) => x.id === id)?.label ?? "")
        .join(" ");
      const hay = `${t.description} ${category} ${account} ${author} ${tags} ${t.amount}`.toLowerCase();
      if (hay.includes(q)) {
        hits.push({
          kind: "transaction",
          id: t.id,
          title: t.description,
          subtitle: `${category} · ${account} · ${author}`,
          amount: t.type === "income" ? t.amount : -t.amount,
          date: t.date,
        });
      }
    }
  }

  if (scopes.includes("category")) {
    for (const c of db.categories) {
      if (c.name.toLowerCase().includes(q)) {
        const sum = db.transactions.filter((t) => t.categoryId === c.id).reduce((s, t) => s + t.amount, 0);
        hits.push({ kind: "category", id: c.id, title: c.name, subtitle: `${c.type} · ${formatMoney(sum, currency, lang)}` });
      }
    }
  }

  if (scopes.includes("member")) {
    for (const u of db.users) {
      if (`${u.fullName} ${u.email}`.toLowerCase().includes(q)) {
        const count = db.transactions.filter((t) => t.createdBy === u.id).length;
        hits.push({ kind: "member", id: u.id, title: u.fullName, subtitle: `${u.email} · ${u.role} · ${count}` });
      }
    }
  }

  if (scopes.includes("tag")) {
    for (const tag of db.tags) {
      if (tag.label.toLowerCase().includes(q)) {
        const count = db.transactionTags.filter((l) => l.tagId === tag.id).length;
        hits.push({ kind: "tag", id: tag.id, title: tag.label, subtitle: String(count) });
      }
    }
  }

  return hits.slice(0, 60);
}

export function filterTransactions(
  db: DB,
  opts: { from?: string; to?: string; type?: string; categoryId?: string; memberId?: string },
): Transaction[] {
  return db.transactions
    .filter((t) => (opts.from ? t.date >= opts.from : true))
    .filter((t) => (opts.to ? t.date <= opts.to : true))
    .filter((t) => (opts.type && opts.type !== "all" ? t.type === opts.type : true))
    .filter((t) => (opts.categoryId && opts.categoryId !== "all" ? t.categoryId === opts.categoryId : true))
    .filter((t) => (opts.memberId && opts.memberId !== "all" ? t.createdBy === opts.memberId : true))
    .sort((a, b) => (a.date < b.date ? 1 : -1));
}

export function toCsv(rows: Transaction[], db: DB): string {
  const header = ["date", "type", "category", "account", "member", "description", "amount"];
  const body = rows.map((t) => [
    t.date,
    t.type,
    db.categories.find((c) => c.id === t.categoryId)?.name ?? "",
    db.accounts.find((a) => a.id === t.accountId)?.name ?? "",
    db.users.find((u) => u.id === t.createdBy)?.fullName ?? "",
    `"${t.description.replace(/"/g, '""')}"`,
    String(t.amount),
  ]);
  return [header.join(","), ...body.map((r) => r.join(","))].join("\n");
}
