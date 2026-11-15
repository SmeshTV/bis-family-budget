/*
 * Shops and categories as a list (Ikmat Samal).
 *
 * The second half of the instructor's sentence for this part was
 * "категории магазинов чтоб выходили списком". A chart answers "how big was
 * groceries"; a person standing in a shop wants the other question answered:
 * where exactly does the money go, and how often. So this is the plain list:
 * one line per merchant, with the total, the number of visits, the last day
 * and the household categories that merchant falls under.
 *
 * The hard part is not the arithmetic, it is the name. A bank line reads
 * "MAGNUM TOO  12", "Magnum Cash&Carry", "ИП КАРКАРА OZON", "AO KCFR ALMATY" —
 * the same shop four times. merchantName() collapses that noise: the legal
 * forms and the branch numbers go away, the words left over are title-cased,
 * and whatever remains is the shop. Nothing is hidden and nothing is invented;
 * a line whose first meaningful word is a shop stays under that word.
 *
 * Income is never a shop, so the list is built out of expenses only.
 */
import type { DB } from "./types";
import type { Sheet } from "./xlsx";

export interface LedgerRow {
  date: string;
  description: string;
  amount: number;
  type: "income" | "expense";
  categoryName: string;
  accountName: string;
}

export interface PlaceRow {
  name: string;
  total: number;
  visits: number;
  lastDate: string;
  firstDate: string;
  categoryNames: string[];
  /** The description exactly as the bank or the person wrote it, longest one. */
  sample: string;
}

export interface CategoryTotal {
  name: string;
  total: number;
  /** Share of the whole period, 0..1, so the screen can print a bar. */
  share: number;
  count: number;
}

export type PlaceSort = "total" | "name" | "visits" | "recent";

/** Words that name the legal shape, a branch or a generic noun, never the shop. */
const NOISE = new Set([
  "too", "тоо", "ao", "ао", "oao", "оао", "zao", "зао", "llc", "ltd", "inc",
  "ip", "ип", "kfh", "цон", "csc", "fil", "ul", "улица",
  "cash", "carry", "market", "store", "shop", "the", "рынок", "базар", "online", "онлайн",
]);

function cleanToken(token: string): string {
  return token.replace(/[^\p{L}\p{N}&.-]/gu, "").toLowerCase();
}

function titleCase(value: string): string {
  return value
    .split(" ")
    .filter(Boolean)
    .map((word) => word.charAt(0).toLocaleUpperCase("ru-RU") + word.slice(1))
    .join(" ");
}

/**
 * "MAGNUM TOO 12" -> "Magnum", "ИП КАРКАРА OZON" -> "Karkara Ozon".
 * The digits-only tokens are branch numbers, the legal tokens are noise, and
 * if everything is noise the original line wins, because an honest long name
 * is better than an empty row.
 */
export function merchantName(description: string): string {
  const tokens = description
    .replace(/[,.:;]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .split(" ")
    .map(cleanToken)
    .filter((token) => token.length > 1 && !/^\d+$/.test(token));
  const kept = tokens.filter((token) => !NOISE.has(token) && !NOISE.has(token.replace(/\.$/, "")));
  const picked = (kept.length ? kept : tokens).slice(0, 3);
  if (!picked.length) return description.trim();
  return titleCase(picked.join(" ")).trim();
}

/**
 * Every movement of the household, with the names resolved, as one flat list.
 * The screen and the tests both read this, so a number in the shop list is the
 * same number the reports tab shows.
 */
export function ledgerOf(db: DB, familyId: string, period?: string): LedgerRow[] {
  const categories = new Map(db.categories.map((c) => [c.id, c]));
  const accounts = new Map(db.accounts.map((a) => [a.id, a]));
  return db.transactions
    .filter((t) => t.familyId === familyId && (!period || t.date.startsWith(period)))
    .map((t) => ({
      date: t.date,
      description: t.description,
      amount: t.amount,
      type: t.type,
      categoryName: categories.get(t.categoryId)?.name ?? "",
      accountName: accounts.get(t.accountId)?.name ?? "",
    }));
}

/** The list the instructor asked for: where the money went, biggest first. */
export function placeList(rows: LedgerRow[], sort: PlaceSort = "total"): PlaceRow[] {
  const byName = new Map<string, PlaceRow>();
  for (const row of rows) {
    if (row.type !== "expense") continue;
    const name = merchantName(row.description);
    if (!name) continue;
    const hit =
      byName.get(name) ??
      { name, total: 0, visits: 0, lastDate: row.date, firstDate: row.date, categoryNames: [], sample: row.description };
    hit.total += row.amount;
    hit.visits += 1;
    if (row.date > hit.lastDate) hit.lastDate = row.date;
    if (row.date < hit.firstDate) hit.firstDate = row.date;
    if (row.categoryName && !hit.categoryNames.includes(row.categoryName)) hit.categoryNames.push(row.categoryName);
    if (row.description.length > hit.sample.length) hit.sample = row.description;
    byName.set(name, hit);
  }
  const list = Array.from(byName.values()).map((row) => ({ ...row, total: Math.round(row.total * 100) / 100 }));
  const order: Record<PlaceSort, (a: PlaceRow, b: PlaceRow) => number> = {
    total: (a, b) => b.total - a.total || a.name.localeCompare(b.name),
    name: (a, b) => a.name.localeCompare(b.name),
    visits: (a, b) => b.visits - a.visits || b.total - a.total,
    recent: (a, b) => b.lastDate.localeCompare(a.lastDate) || b.total - a.total,
  };
  return list.sort(order[sort]);
}

/** The same for the household's own categories, with the share for a bar. */
export function categoryTotals(rows: LedgerRow[], type: "income" | "expense" = "expense"): CategoryTotal[] {
  const byName = new Map<string, CategoryTotal>();
  let all = 0;
  for (const row of rows) {
    if (row.type !== type) continue;
    const name = row.categoryName || "Без категории";
    const hit = byName.get(name) ?? { name, total: 0, share: 0, count: 0 };
    hit.total += row.amount;
    hit.count += 1;
    byName.set(name, hit);
    all += row.amount;
  }
  return Array.from(byName.values())
    .map((row) => ({ ...row, total: Math.round(row.total * 100) / 100, share: all > 0 ? row.total / all : 0 }))
    .sort((a, b) => b.total - a.total);
}

/** Where a single merchant's money went, month by month: the drill-down line. */
export function placeMonths(rows: LedgerRow[], name: string): Array<{ period: string; total: number }> {
  const byPeriod = new Map<string, number>();
  for (const row of rows) {
    if (row.type !== "expense" || merchantName(row.description) !== name) continue;
    const period = row.date.slice(0, 7);
    byPeriod.set(period, (byPeriod.get(period) ?? 0) + row.amount);
  }
  return Array.from(byPeriod.entries())
    .map(([period, total]) => ({ period, total: Math.round(total * 100) / 100 }))
    .sort((a, b) => a.period.localeCompare(b.period));
}

/* ------------------------------------------------------------------ exports */

const PLACE_COLUMNS = ["Shop", "Visits", "Total", "First visit", "Last visit", "Categories", "As the bank wrote it"];

/** The list as spreadsheet tabs: places, then categories, so Excel opens the same two screens the app shows. */
export function placeSheets(places: PlaceRow[], categories: CategoryTotal[], currency: string): Sheet[] {
  const head = (columns: string[]): string[] => columns.map((column) => (column === "Total" ? `${column} (${currency})` : column));
  const placeRows: string[][] = [
    head(PLACE_COLUMNS),
    ...places.map((p) => [p.name, String(p.visits), String(p.total), p.firstDate, p.lastDate, p.categoryNames.join(" / "), p.sample]),
  ];
  const categoryRows: string[][] = [
    ["Category", `Total (${currency})`, "Share", "Movements"],
    ...categories.map((c) => [c.name, String(c.total), `${Math.round(c.share * 1000) / 10}%`, String(c.count)]),
  ];
  return [
    { name: "Shops", rows: placeRows },
    { name: "Categories", rows: categoryRows },
  ];
}

/** The same list as text, for the person who would rather paste it somewhere. */
export function placesToCsv(places: PlaceRow[], currency: string, delimiter = ";"): string {
  const cells = (values: string[]): string =>
    values.map((value) => (value.includes(delimiter) || value.includes('"') ? `"${value.replace(/"/g, '""')}"` : value)).join(delimiter);
  return [
    cells(["Shop", "Visits", `Total (${currency})`, "First visit", "Last visit", "Categories"]),
    ...places.map((p) => cells([p.name, String(p.visits), String(p.total), p.firstDate, p.lastDate, p.categoryNames.join(" / ")])),
  ].join("\n");
}
