/*
 * One line entry (Nurzhamalov Almansur).
 *
 * The form asks for six things, and a person who came to write down that he
 * bought groceries does not want to click through six of them. The plan for
 * this week was therefore simple: a movement must be able to arrive as ONE
 * line of text, the way it is said out loud, "12.11 4200 groceries kaspi
 * weekly shopping", and the system has to work out the rest.
 *
 * The rule set is deliberately narrow and stated out loud, because a feature
 * that guesses silently is worse than a form:
 *   1. a date word or a dd.mm / dd.mm.yyyy / yyyy-mm-dd token is the date,
 *      otherwise today;
 *   2. the first number that is not part of a date is the amount, with -
 *      meaning expense, + meaning income, and k / к meaning thousands;
 *   3. a word that names a category, in English, Russian or Kazakh, is the
 *      category, and the same for an account;
 *   4. whatever is left over is the note;
 *   5. an amount is never invented and a category is never guessed: if either
 *      is missing the draft comes back incomplete, and the screen shows what is
 *      still wanted instead of saving a wrong row.
 *
 * Nothing here writes to the store. parseOneLine returns a draft, the interface
 * shows the chips it found, and only an accepted draft becomes a Transaction.
 * Several lines at once are a bulk quick add, which is the same function run
 * over each non-empty line.
 */
import type { Account, Category, Transaction, TxType } from "./types";
import { uid } from "./types";

export interface OneLineContext {
  categories: Category[];
  accounts: Account[];
  /** Injected so the parser is pure and a test can fix the clock. */
  today: string;
  /** Used when the line names no account. */
  defaultAccountId?: string;
}

export interface OneLineDraft {
  raw: string;
  date: string;
  type: TxType;
  amount: number | null;
  categoryId: string | null;
  accountId: string | null;
  description: string;
  /** Human labels of what the line already gave us, in the order found. */
  found: string[];
  /** "amount" and "category" are the two that stop the row from being saved. */
  missing: string[];
}

const CATEGORY_ALIASES: Record<string, string[]> = {
  Salary: ["salary", "зарплата", "айлық", "жекалоп", "paycheck"],
  Groceries: ["groceries", "grocery", "еда", "продукты", "магазин", "сауда", "ашық", "supermarket", "food"],
  Utilities: ["utilities", "utility", "коммуналка", "жарық", "су", "газ", "kommunal", "internet", "интернет", "связь"],
  Transport: ["transport", "trans", "топливо", "бензин", "такси", "жол", "көлік", "taxi", "bus", "gas", "yandex"],
  Education: ["education", "учеба", "курсы", "оқу", "білім", "college", "kbtu", "book"],
  Health: ["health", "аптека", "врач", "дәрі", "денсаулық", "clinic", "pharmacy", "doctor"],
  Entertainment: ["entertainment", "кино", "кафе", "развлечения", "ойын-сауық", "cinema", "cafe", "restaurant"],
  Clothing: ["clothing", "одежда", "киім", "boutique"],
  Freelance: ["freelance", "подработка", "жұмыс", "client", "job"],
  Scholarship: ["scholarship", "стипендия"],
};

const ACCOUNT_ALIASES: Record<string, string[]> = {
  "Kaspi Gold": ["kaspi", "қаспи"],
  "Halyk Bank": ["halyk", "халық"],
  "Freedom Finance": ["freedom"],
  Cash: ["cash", "наличные", "қолма-қол", "қол"],
  "Mobile balance": ["mobile", "телефон", "баланс", "балас"],
};

/* ------------------------------------------------------------------ helpers */

function normalise(value: string): string {
  return value
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/[.,;:!?'"()[\]]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function isoOf(date: Date): string {
  const y = date.getUTCFullYear();
  const m = `${date.getUTCMonth() + 1}`.padStart(2, "0");
  const d = `${date.getUTCDate()}`.padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function addDays(iso: string, days: number): string {
  const parts = iso.split("-").map(Number);
  const date = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  date.setUTCDate(date.getUTCDate() + days);
  return isoOf(date);
}

function dayIndexOf(iso: string): number {
  const parts = iso.split("-").map(Number);
  return new Date(Date.UTC(parts[0], parts[1] - 1, parts[2])).getUTCDay();
}

/** Built from parts and read back, so 31.02 is not a date but 29.02 in a leap year is. */
function realDate(year: number, month: number, day: number): string | null {
  if (month < 1 || month > 12 || day < 1) return null;
  const iso = isoOf(new Date(Date.UTC(year, month - 1, day)));
  const back = iso.split("-").map(Number);
  if (back[0] !== year || back[1] !== month || back[2] !== day) return null;
  return iso;
}

const WEEKDAYS: Record<string, number> = {
  mon: 1, monday: 1, пн: 1, понедельник: 1, дүйсембі: 1, дүйсенбі: 1,
  tue: 2, tuesday: 2, вт: 2, вторник: 2, сейсенбі: 2,
  wed: 3, wednesday: 3, ср: 3, среда: 3, сәрсенбі: 3,
  thu: 4, thursday: 4, чт: 4, четверг: 4, бейсенбі: 4,
  fri: 5, friday: 5, пт: 5, пятница: 5, жұма: 5, жума: 5,
  sat: 6, saturday: 6, сб: 6, суббота: 6, сенбі: 6,
  sun: 0, sunday: 0, вс: 0, воскресенье: 0, жексенбі: 0,
};

/* ------------------------------------------------------------------- tokens */

interface AmountHit {
  value: number;
  sign: TxType | null;
  text: string;
}

/** A number written the way a phone keyboard writes it: 4200, 4.200, 4 200, 1,5k. */
function amountOf(token: string): AmountHit | null {
  const raw = token.replace(/₸/gu, "").trim();
  if (!raw) return null;
  const sign: TxType | null = raw.startsWith("-") ? "expense" : raw.startsWith("+") ? "income" : null;
  const body = raw.replace(/^[+-]/, "").replace(/\s+/g, "");
  const timesThousand = /[kк]$/u.test(body);
  const num = body.replace(/[kк]$/iu, "");
  if (!/^\d+([.,]\d+)*$/u.test(num)) return null;
  const groups = num.split(/[.,]/);
  const thousandsStyle =
    groups.length > 1 && groups[0].length <= 3 && groups.slice(1).every((g) => g.length === 3);
  const value = thousandsStyle ? Number(groups.join("")) : Number(groups.join("."));
  if (!Number.isFinite(value) || value <= 0) return null;
  const scaled = timesThousand ? value * 1000 : value;
  return { value: Math.round(scaled * 100) / 100, sign, text: raw };
}

/** The date part of a line, or null when the token is not a date. */
function dateOf(token: string, ctx: OneLineContext): string | null {
  // Lowered, but not normalised: normalise() eats the dots that hold a date together.
  const word = token.toLowerCase().trim();
  if (word === "today" || word === "сегодня" || word === "бүгін" || word === "bugin") return ctx.today;
  if (word === "yesterday" || word === "вчера" || word === "кеше") return addDays(ctx.today, -1);
  if (WEEKDAYS[word] !== undefined) {
    const back = (dayIndexOf(ctx.today) - WEEKDAYS[word] + 7) % 7;
    return addDays(ctx.today, back === 0 ? 0 : -back);
  }
  let m = /^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/u.exec(word);
  if (m) return realDate(Number(m[3]), Number(m[2]), Number(m[1]));
  m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/u.exec(word);
  if (m) return realDate(Number(m[1]), Number(m[2]), Number(m[3]));
  // The short form is only read as a date when the month has two digits, so
  // "12.11" is a day but "1.500" stays an amount.
  m = /^(\d{1,2})[./](\d{2})$/u.exec(word);
  if (m) {
    const year = Number(ctx.today.slice(0, 4));
    const thisYear = realDate(year, Number(m[2]), Number(m[1]));
    if (thisYear === null) return null;
    // A day that has not come yet this year was meant for last year.
    return thisYear > ctx.today ? (realDate(year - 1, Number(m[2]), Number(m[1])) ?? thisYear) : thisYear;
  }
  return null;
}

/** Two names belong to the same thing when a word of one appears in the other. */
function relatedName(word: string, names: string[]): string | null {
  for (const name of names) if (normalise(name) === word) return name;
  return null;
}

function sharesToken(a: string, b: string): boolean {
  const left = normalise(a).split(" ");
  const right = new Set(normalise(b).split(" "));
  return left.some((token) => right.has(token));
}

/**
 * Find which stored category or account a spoken word means. The word may be
 * the real name ("Cash wallet"), one word of it ("cash"), or an alias written
 * for the canonical name ("kaspi"). Aliases are only used when a name the
 * family actually owns shares a word with the alias key, so a household that
 * calls its card something else is never matched by accident.
 */
function matchName(word: string, names: string[], aliases: Record<string, string[]>): string | null {
  const exact = relatedName(word, names);
  if (exact) return exact;
  for (const [key, list] of Object.entries(aliases)) {
    if (!names.some((name) => sharesToken(name, key))) continue;
    if (list.map(normalise).includes(word)) return names.find((name) => sharesToken(name, key)) ?? null;
  }
  for (const name of names) {
    if (normalise(name).split(" ").includes(word)) return name;
  }
  return null;
}

/* ------------------------------------------------------------------ parser */

export function parseOneLine(line: string, ctx: OneLineContext): OneLineDraft {
  const raw = line.replace(/\s+/g, " ").trim();
  // "4 200" is one amount typed with a thousands space, so join it first.
  const joined = raw.replace(/(^|\s)(\d{1,3})\s(\d{3})(\s|$)/gu, "$1$2$3$4");
  const tokens = joined.split(" ").filter(Boolean);

  let date: string | null = null;
  let amount: AmountHit | null = null;
  let sign: TxType | null = null;
  let categoryName: string | null = null;
  let accountName: string | null = null;
  const leftovers: string[] = [];

  const categoryNames = ctx.categories.filter((c) => c.isActive !== false).map((c) => c.name);
  const accountNames = ctx.accounts.map((a) => a.name);

  for (const token of tokens) {
    const word = normalise(token);
    if (!amount && word === "-") {
      sign = "expense";
      continue;
    }
    if (!amount && word === "+") {
      sign = "income";
      continue;
    }
    if (!date) {
      const hit = dateOf(token, ctx);
      if (hit) {
        date = hit;
        continue;
      }
    }
    if (!amount) {
      const hit = amountOf(token);
      if (hit) {
        amount = { ...hit, sign: hit.sign ?? sign };
        continue;
      }
    }
    if (!categoryName) {
      const hit = matchName(word, categoryNames, CATEGORY_ALIASES);
      if (hit) {
        categoryName = hit;
        continue;
      }
    }
    if (!accountName) {
      const hit = matchName(word, accountNames, ACCOUNT_ALIASES);
      if (hit) {
        accountName = hit;
        continue;
      }
    }
    leftovers.push(token);
  }

  const category = ctx.categories.find((c) => c.name === categoryName) ?? null;
  const account = ctx.accounts.find((a) => a.name === accountName) ?? null;
  const type: TxType = amount?.sign ?? category?.type ?? "expense";
  const found: string[] = [];
  if (date) found.push("date");
  if (amount) found.push("amount");
  if (categoryName) found.push("category");
  if (accountName) found.push("account");
  if (leftovers.length > 0) found.push("note");

  const missing: string[] = [];
  if (!amount) missing.push("amount");
  if (!category) missing.push("category");

  return {
    raw: line,
    date: date ?? ctx.today,
    type,
    amount: amount?.value ?? null,
    categoryId: category?.id ?? null,
    accountId: account?.id ?? ctx.defaultAccountId ?? null,
    description: leftovers.join(" ").trim(),
    found,
    missing,
  };
}

/** A whole paste block: one movement per non-empty line. */
export function parseLines(text: string, ctx: OneLineContext): OneLineDraft[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith("#"))
    .map((line) => parseOneLine(line, ctx));
}

export function draftIsComplete(draft: OneLineDraft): boolean {
  return draft.missing.length === 0;
}

/** Only a complete draft may become a row; anything else answers null. */
export function draftToTransaction(
  draft: OneLineDraft,
  ctx: OneLineContext,
  ids: { familyId: string; userId: string },
): Transaction | null {
  if (!draftIsComplete(draft) || draft.amount === null) return null;
  return {
    id: uid("tx"),
    familyId: ids.familyId,
    categoryId: draft.categoryId as string,
    accountId: draft.accountId ?? "",
    createdBy: ids.userId,
    type: draft.type,
    amount: draft.amount,
    description: draft.description || labelOf(ctx, draft.categoryId, draft.accountId),
    date: draft.date,
    recurrence: "none",
    isRecurring: false,
    importKey: null,
  };
}

function labelOf(ctx: OneLineContext, categoryId: string | null, accountId: string | null): string {
  const category = ctx.categories.find((c) => c.id === categoryId);
  const account = ctx.accounts.find((a) => a.id === accountId);
  return [category?.name, account?.name].filter(Boolean).join(" · ");
}

/** The reverse direction: a stored row back to the one line it came from. */
export function renderOneLine(tx: Transaction, ctx: OneLineContext): string {
  const category = ctx.categories.find((c) => c.id === tx.categoryId)?.name ?? "";
  const account = ctx.accounts.find((a) => a.id === tx.accountId)?.name ?? "";
  const date = tx.date === ctx.today ? "" : tx.date;
  const amount = `${tx.type === "expense" ? "-" : "+"}${tx.amount}`;
  return [date, amount, category, account, tx.description].filter(Boolean).join(" ");
}

/** What the screen prints under the input box, before anything is saved. */
export function draftSummary(draft: OneLineDraft): string {
  const sign = draft.type === "expense" ? "-" : "+";
  const value = draft.amount === null ? "?" : `${sign}${draft.amount.toLocaleString("ru-RU")}`;
  return [draft.date, value, draft.missing.join("/") || ""].filter(Boolean).join(" · ");
}
