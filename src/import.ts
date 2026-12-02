/*
 * Bank statement import (Ikmat Samal).
 *
 * A family does not keep its records by hand any more than it has to: the three
 * banks most households in Almaty use — Kaspi, Halyk and Freedom — all let you
 * save a period of the statement as CSV. The system analysis behind this screen
 * is in docs/bank_import_analysis.md; this file is the part of it that decides
 * what a statement row means.
 *
 * Three separate questions, three separate functions, so each can be tested on
 * its own:
 *   detectFormat      which bank produced this file,
 *   parseBankStatement  how to read the columns, whatever order they are in,
 *   suggestMapping      where the money went, from the words the bank left.
 *
 * Nothing here writes. analyzeBankImport returns a preview, the screen shows it,
 * and only the rows the user accepts reach the store, each carrying an
 * import_key so a second upload of the same file cannot add it twice.
 */
import type { DB, Transaction, TxType } from "./types";
import { fingerprint } from "./dedupe";

export type BankFormat = "kaspi" | "halyk" | "freedom" | "generic";

export interface BankRow {
  /** 1-based line number inside the uploaded file, so a problem can be pointed at. */
  line: number;
  date: string;
  description: string;
  /** Always positive: the direction is stored separately. */
  amount: number;
  direction: TxType;
  /** Card or account name as the bank printed it, used to pick our account. */
  accountHint: string;
  raw: string;
}

export interface ParsedStatement {
  format: BankFormat;
  delimiter: string;
  header: string[];
  rows: BankRow[];
  /** Lines that were skipped and why, in plain words. */
  problems: string[];
}

const ALIAS: Record<BankFormat, string> = {
  kaspi: "Kaspi",
  halyk: "Halyk Bank",
  freedom: "Freedom Finance",
  generic: "generic CSV",
};

export function formatLabel(format: BankFormat): string {
  return ALIAS[format];
}

/* ------------------------------------------------------------------ formats */

/**
 * Kaspi prints "Дата/Описание/Номер карты/Категория/Сумма/Итог", Halyk prints
 * "Дата операции/Описание/Дебет/Кредит", Freedom prints English headers with a
 * separate currency column. Only the top of the file is searched, because every
 * export names the bank in its title or header row while the movement lines
 * mention other banks freely: a Freedom statement contains "Transfer to Kaspi",
 * and reading the whole file would label that file Kaspi.
 */
export function detectFormat(text: string): BankFormat {
  const head = text
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .filter((line) => line.trim().length > 0)
    .slice(0, 4)
    .join("\n")
    .toLowerCase()
    .slice(0, 400);
  if (/kaspi|каспи/.test(head)) return "kaspi";
  if (/halyk|халик|halys/.test(head)) return "halyk";
  if (/freedom|ffyn|trade date|settlement date/.test(head)) return "freedom";
  // No vendor name in the file: fall back to the shape of the columns.
  if (/дебет/.test(head) && /кредит/.test(head)) return "halyk";
  if (/"?итог"?/.test(head) && /категор|контент/.test(head)) return "kaspi";
  if (/currency/.test(head) && /ticker|symbol/.test(head)) return "freedom";
  return "generic";
}

export function detectDelimiter(headerLine: string): string {
  const counts: Array<[string, number]> = [
    [",", (headerLine.match(/,/g) ?? []).length],
    [";", (headerLine.match(/;/g) ?? []).length],
    ["\t", (headerLine.match(/\t/g) ?? []).length],
  ];
  counts.sort((a, b) => b[1] - a[1]);
  return counts[0][1] > 0 ? counts[0][0] : ",";
}

/* --------------------------------------------------------------- primitives */

const MONTHS: Record<string, string> = {
  jan: "01", feb: "02", mar: "03", apr: "04", may: "05", jun: "06",
  jul: "07", aug: "08", sep: "09", oct: "10", nov: "11", dec: "12",
  yan: "01", fev: "02", mar2: "03", apr2: "04", mai: "05", jun2: "06",
};

/** dd.mm.yyyy, dd/mm/yyyy, dd-mm-yyyy, yyyy-mm-dd and a leading ISO time. */
export function normaliseDate(value: string): string | null {
  const text = value.trim().replace(/\s*\d{2}:\d{2}(:\d{2})?\s*$/, "").trim();
  const iso = /^(\d{4})[-./](\d{1,2})[-./](\d{1,2})/.exec(text);
  if (iso) return `${iso[1]}-${iso[2].padStart(2, "0")}-${iso[3].padStart(2, "0")}`;
  const eu = /^(\d{1,2})[-./](\d{1,2})[-./](\d{4})/.exec(text);
  if (eu) return `${eu[3]}-${eu[2].padStart(2, "0")}-${eu[1].padStart(2, "0")}`;
  const named = /^(\d{1,2})\s*([a-zа-я]{3})[a-zа-я]*\s*(\d{4})/i.exec(text);
  if (named) {
    const month = MONTHS[named[2].toLowerCase()];
    if (month) return `${named[3]}-${month}-${named[1].padStart(2, "0")}`;
  }
  return null;
}

/**
 * "1 234,56", "-1 234.00", "1,234.56", "(350)", "₸900" and "900 KZT" all mean
 * one number here. The sign is kept, the currency noise is dropped, and the
 * separator that is followed by two digits (or by one) is the decimal point.
 */
export function normaliseAmount(value: string): number | null {
  let text = value.trim().toLowerCase();
  if (!text) return null;

  let negative = false;
  if (/^\(.*\)$/.test(text)) {
    negative = true;
    text = text.slice(1, -1);
  }
  text = text.replace(/[^0-9.,\-+]/g, "");
  if (text.startsWith("-")) {
    negative = true;
    text = text.replace(/-/g, "");
  }
  text = text.replace(/[+]/g, "");
  if (!/[0-9]/.test(text)) return null;

  const lastComma = text.lastIndexOf(",");
  const lastDot = text.lastIndexOf(".");
  const decimalAt = Math.max(lastComma, lastDot);
  const decimals = decimalAt >= 0 ? text.slice(decimalAt + 1).replace(/[^0-9]/g, "") : "";

  // A separator with three digits after it is a thousands mark, not a point:
  // "1,234" and "1.234" both mean one thousand two hundred thirty four here.
  const hasDecimal = decimals.length === 1 || decimals.length === 2;
  const integerPart = (decimalAt >= 0 && hasDecimal ? text.slice(0, decimalAt) : text).replace(/[^0-9]/g, "");
  if (!integerPart && !hasDecimal) return null;

  const number = Number(`${integerPart || "0"}${hasDecimal ? `.${decimals}` : ""}`);
  if (!Number.isFinite(number)) return null;
  return negative ? -number : number;
}

/* ------------------------------------------------------------------ reading */

function splitCsvLine(line: string, delimiter: string): string[] {
  const cells: string[] = [];
  let current = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (quoted && line[i + 1] === '"') {
        current += '"';
        i++;
      } else quoted = !quoted;
    } else if (ch === delimiter && !quoted) {
      cells.push(current);
      current = "";
    } else current += ch;
  }
  cells.push(current);
  return cells.map((c) => c.trim());
}

/**
 * The first line that has at least two recognised column names is the header,
 * and the delimiter is whatever that line uses. The delimiter cannot be taken
 * from the first line of the file: every bank prints a title row above the
 * header, and Halyk's title row is comma separated while its table is not.
 */
function findHeader(lines: string[]): { index: number; cells: string[]; delimiter: string } | null {
  for (let i = 0; i < Math.min(lines.length, 8); i++) {
    const delimiter = detectDelimiter(lines[i]);
    const cells = splitCsvLine(lines[i], delimiter).map((c) => c.toLowerCase());
    const hits = cells.filter((c) => /дата|date|описан|description|сумма|amount|операци/.test(c)).length;
    if (hits >= 2) return { index: i, cells, delimiter };
  }
  return null;
}

/** First column whose name matches one of the patterns, optionally skipping one. */
function column(header: string[], patterns: RegExp[], skip = -1): number {
  return header.findIndex((cell, i) => i !== skip && patterns.some((p) => p.test(cell)));
}

export function parseBankStatement(text: string, forcedFormat?: BankFormat): ParsedStatement {
  const clean = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const lines = clean.split("\n").filter((l) => l.trim().length > 0);
  const problems: string[] = [];
  if (!lines.length) return { format: "generic", delimiter: ",", header: [], rows: [], problems: ["empty_file"] };

  const headerHit = findHeader(lines);
  const delimiter = headerHit?.delimiter ?? detectDelimiter(lines[0]);
  const format = forcedFormat ?? detectFormat(clean);

  if (!headerHit) {
    problems.push("no_header");
    return { format, delimiter, header: [], rows: [], problems };
  }

  const header = headerHit.cells;
  const dateCol = column(header, [/дата|date|^\s*день/]);
  // "Дата операции" contains the word "операция", so the description search has
  // to start after the date column or it reads the date as the merchant name.
  const descCol = column(header, [/описан|наименован|операци|назван|description|merchant|details|comment|summary|trx/i], dateCol);
  const amountCol = column(header, [/^сумм|^amount|^итог|^sum|^total|balance change/i]);
  const debitCol = column(header, [/дебет|debit|снятие|withdraw|расход|paid out|^out$/i]);
  const creditCol = column(header, [/кредит|credit|пополнен|зачислен|приход|deposit|paid in|^in$|income/i]);
  const accountCol = column(header, [/карта|счет|счёт|account|card|masked/i]);

  if (dateCol < 0) problems.push("no_date_column");
  if (descCol < 0 && amountCol < 0) problems.push("no_amount_column");
  if (dateCol < 0 || (descCol < 0 && amountCol < 0)) {
    return { format, delimiter, header, rows: [], problems };
  }

  // One pass to find out whether this bank prints signed amounts at all. Kaspi
  // and Freedom put a minus in front of every withdrawal, some Halyk exports
  // print everything positive and rely on the words. Guessing the direction per
  // row would mix the two conventions inside one file, so the file decides.
  const amounts = lines
    .slice(headerHit.index + 1)
    .map((l) => normaliseAmount(splitCsvLine(l, delimiter)[amountCol] ?? ""))
    .filter((n): n is number => n !== null);
  const signed = amounts.some((n) => n < 0);

  const INCOME_WORDS =
    /поступлен|зачислен|пополнен|перевод на|возврат|cashback|кешбек|зарплат|salary|dividend|депозит|deposit|credit|refund|income|пособие|пенсия|pension|стипенд/i;

  const rows: BankRow[] = [];
  for (let i = headerHit.index + 1; i < lines.length; i++) {
    const line = lines[i];
    const cells = splitCsvLine(line, delimiter);
    if (cells.length < 2) {
      problems.push(`line_${i + 1}:_too_few_columns`);
      continue;
    }
    const date = dateCol >= 0 ? normaliseDate(cells[dateCol] ?? "") : null;
    if (!date) {
      problems.push(`line_${i + 1}:_unreadable_date`);
      continue;
    }
    const description = (cells[descCol] ?? "").replace(/\s+/g, " ").trim();
    let amount: number;
    let direction: TxType;

    const debit = debitCol >= 0 ? normaliseAmount(cells[debitCol] ?? "") : null;
    const credit = creditCol >= 0 ? normaliseAmount(cells[creditCol] ?? "") : null;
    if (debit !== null && Math.abs(debit) > 0) {
      // Two-column statements (Halyk): the money is in whichever column moved.
      amount = Math.abs(debit);
      direction = "expense";
    } else if (credit !== null && Math.abs(credit) > 0) {
      amount = Math.abs(credit);
      direction = "income";
    } else {
      const rawAmount = amountCol >= 0 ? normaliseAmount(cells[amountCol] ?? "") : null;
      if (rawAmount === null) {
        problems.push(`line_${i + 1}:_unreadable_amount`);
        continue;
      }
      if (signed) {
        // The file uses minus for money that left the account.
        direction = rawAmount < 0 ? "expense" : "income";
      } else {
        // The file prints every number positive, so the words are the only
        // evidence. Anything that does not say "received" is treated as a
        // payment, which is the safe mistake: it stays an expense column.
        direction = INCOME_WORDS.test(description) ? "income" : "expense";
      }
      amount = Math.abs(rawAmount);
    }
    if (!(amount > 0)) {
      problems.push(`line_${i + 1}:_zero_amount`);
      continue;
    }

    rows.push({
      line: i + 1,
      date,
      description: description || `line ${i + 1}`,
      amount: Math.round(amount * 100) / 100,
      direction,
      accountHint: accountCol >= 0 ? (cells[accountCol] ?? "").trim() : "",
      raw: line,
    });
  }

  return { format, delimiter, header, rows, problems };
}

/* ----------------------------------------------------------------- mapping  */

/**
 * The decision table from the system analysis, in code. Matched against the
 * description the bank left behind; the category is then checked against the
 * family's own list, so a renamed or extra category still resolves.
 */
export const KEYWORD_MAP: Array<[RegExp, string, TxType]> = [
  [/зарплат|payroll|salary|оклад|wage|начислен/i, "Salary", "income"],
  [/стипенд|scholarship|грант|пособие|пенсия|pension|benefit|allowance/i, "Scholarship", "income"],
  [/фриланс|freelance|hire|project payment|гонорар|возврат|refund|cashback|кешбек|дивиденд|dividend/i, "Freelance", "income"],
  // "Суhари" is a Kazakh chain that spells its own name with a Latin h, so both
  // alphabets are listed: a case-insensitive flag does not fold one script into
  // the other.
  [/магнум|magnum|сухар|суhари|supermarket|grocer|продукт|гипер|market|бауак|конфетк/i, "Groceries", "expense"],
  [/коммунал|комунал|komut|энерг|energ|elight|вода|water|тепл|heat|газ|internet|intelex|kcell|beeline|telecom|квартплат|связ/i, "Utilities", "expense"],
  [/yandex|bolt|такси|taxi|метро|автобус|bus|urban|парковк|parking|бензин|fuel|газпром|shell|omo|a-100|дорог|transport|проезд/i, "Transport", "expense"],
  [/универ|kbtu|школ|school|курс|course|книг|book|образов|educat|репетитор|tutor|детсад|кружок|обучен/i, "Education", "expense"],
  [/аптек|pharmac|клиник|clinic|стоматол|dent|медусл|health|medical|врач|лаборатор|анализ|emc|emas/i, "Health", "expense"],
  [/кино|cinema|netflix|spotify|steam|игр|game|концерт|кафе|coffee|ресторан|cafe|restaurant|развлеч|entertain|зоопарк|парк|подписк/i, "Entertainment", "expense"],
  [/одежд|cloth|dress|shoe|обув|бутик|boutique|zara|h&m|костюм|гардероб/i, "Clothing", "expense"],
];

export interface MappingSuggestion {
  categoryId: string;
  categoryName: string;
  accountId: string;
  accountName: string;
  type: TxType;
  /** True when a keyword decided it; false means the screen asks the user. */
  confident: boolean;
  reason: string;
}

const ACCOUNT_BY_FORMAT: Record<BankFormat, RegExp[]> = {
  kaspi: [/kaspi/i],
  halyk: [/halyk|халик|банк.?центр/i],
  freedom: [/freedom|ffyn|брокер/i],
  generic: [],
};

export function suggestMapping(row: BankRow, db: DB, format: BankFormat): MappingSuggestion {
  const haystack = `${row.description} ${row.accountHint}`;
  const hit = KEYWORD_MAP.find(([pattern, , type]) => pattern.test(haystack) && type === row.direction);

  const wantedName = hit?.[1] ?? "";
  const category =
    db.categories.find((c) => c.isActive && c.type === row.direction && c.name === wantedName) ??
    db.categories.find((c) => c.isActive && c.type === row.direction && wantedName && c.name.toLowerCase() === wantedName.toLowerCase());

  const byHint = row.accountHint
    ? db.accounts.find((a) => {
        const digits = row.accountHint.replace(/\D/g, "");
        return digits.length >= 4 && a.name.toLowerCase().includes(digits.slice(-4).toLowerCase());
      })
    : undefined;
  const byFormat = ACCOUNT_BY_FORMAT[format]
    .map((pattern) => db.accounts.find((a) => pattern.test(a.name)))
    .find(Boolean);
  // A statement row is a card movement unless the bank said otherwise, so the
  // last resort is the family's card account and only then the first account.
  const account = byHint ?? byFormat ?? db.accounts.find((a) => a.type === "card") ?? db.accounts[0];

  return {
    categoryId: category?.id ?? "",
    categoryName: category?.name ?? "",
    accountId: account?.id ?? "",
    accountName: account?.name ?? "",
    type: row.direction,
    confident: Boolean(category),
    reason: category && hit ? `keyword:${hit[1]}` : "no_keyword",
  };
}

/* ----------------------------------------------------------------- preview  */

export type RowStatus = "new" | "duplicate" | "invalid" | "needs_category";

export interface ImportRow {
  source: BankRow;
  suggestion: MappingSuggestion;
  status: RowStatus;
  importKey: string;
  note: string;
}

export interface ImportPreview {
  format: BankFormat;
  rows: ImportRow[];
  counts: Record<RowStatus, number>;
  totals: { newAmount: number; duplicateAmount: number; rows: number };
  problems: string[];
}

export interface ImportContext {
  familyId: string;
  createdBy: string;
}

/**
 * Everything the import screen shows and the test asserts: the same statement
 * parsed twice inside one file, or against movements already in the database,
 * comes back marked as a duplicate before a single row is written.
 */
export function analyzeBankImport(
  text: string,
  db: DB,
  ctx: ImportContext,
  forcedFormat?: BankFormat,
): ImportPreview {
  const parsed = parseBankStatement(text, forcedFormat);
  const rows: ImportRow[] = parsed.rows.map((source) => {
    const suggestion = suggestMapping({ ...source }, db, parsed.format);
    return { source, suggestion, status: "new", importKey: "", note: suggestion.reason };
  });

  return finishPreview({ format: parsed.format, rows, counts: emptyCounts(), totals: emptyTotals(), problems: parsed.problems }, db, ctx.familyId);
}

function emptyCounts(): Record<RowStatus, number> {
  return { new: 0, duplicate: 0, invalid: 0, needs_category: 0 };
}

function emptyTotals(): ImportPreview["totals"] {
  return { newAmount: 0, duplicateAmount: 0, rows: 0 };
}

/** Recompute every status after a choice, including duplicates inside the file. */
function finishPreview(preview: ImportPreview, db: DB, familyId: string): ImportPreview {
  const seen = new Set<string>();
  const existing = new Set(
    db.transactions.filter((t) => t.familyId === familyId).map((t) => t.importKey ?? fingerprint(t)),
  );
  const rows = preview.rows.map((row) => {
    const account = db.accounts.find((item) => item.id === row.suggestion.accountId);
    const category = db.categories.find((item) => item.id === row.suggestion.categoryId && item.isActive && item.type === row.source.direction);
    const suggestion = {
      ...row.suggestion,
      accountId: account?.id ?? "",
      accountName: account?.name ?? "",
      categoryId: category?.id ?? "",
      categoryName: category?.name ?? "",
    };
    const key = fingerprint({
      date: row.source.date,
      type: row.source.direction,
      amount: row.source.amount,
      accountId: suggestion.accountId,
      description: row.source.description,
    });

    let status: RowStatus = "new";
    let note = suggestion.reason;
    if (!(row.source.amount > 0)) {
      status = "invalid";
      note = "zero_or_negative_amount";
    } else if (!suggestion.accountId) {
      status = "invalid";
      note = "no_account_match";
    } else if (seen.has(key) || existing.has(key)) {
      status = "duplicate";
      note = "already_recorded";
    } else if (!suggestion.categoryId) {
      status = "needs_category";
      note = "no_category_match";
    }
    seen.add(key);
    return { ...row, suggestion, status, importKey: key, note };
  });

  const counts = emptyCounts();
  for (const row of rows) counts[row.status]++;
  return {
    ...preview,
    rows,
    counts,
    totals: {
      newAmount: rows.filter((r) => r.status === "new").reduce((s, r) => s + r.source.amount, 0),
      duplicateAmount: rows.filter((r) => r.status === "duplicate").reduce((s, r) => s + r.source.amount, 0),
      rows: rows.length,
    },
  };
}

/**
 * A manual category is the only thing this changes. Invalid, stale and foreign
 * categories are refused; a duplicate never becomes a new row after selection.
 */
export function applyImportChoices(
  preview: ImportPreview,
  choices: Record<number, string>,
  db: DB,
  familyId: string,
): ImportPreview {
  const rows = preview.rows.map((row) => {
    const categoryId = choices[row.source.line];
    if (!categoryId) return row;
    const category = db.categories.find((item) => item.id === categoryId && item.familyId === familyId && item.isActive && item.type === row.source.direction);
    if (!category) return row;
    return {
      ...row,
      suggestion: { ...row.suggestion, categoryId: category.id, categoryName: category.name, confident: false, reason: "manual_category" },
    };
  });
  return finishPreview({ ...preview, rows }, db, familyId);
}

/**
 * The drafts the store receives when the user accepts the preview. Only the
 * category and the account the preview already resolved are needed here, so the
 * database is not consulted twice and a row cannot change between the two calls.
 */
export function importDrafts(preview: ImportPreview, ctx: ImportContext): Omit<Transaction, "id">[] {
  return preview.rows
    .filter((r) => r.status === "new" && r.suggestion.categoryId && r.suggestion.accountId)
    .map((r) => ({
      familyId: ctx.familyId,
      categoryId: r.suggestion.categoryId,
      accountId: r.suggestion.accountId,
      createdBy: ctx.createdBy,
      type: r.source.direction,
      amount: r.source.amount,
      description: r.source.description,
      date: r.source.date,
      recurrence: "none" as const,
      isRecurring: false,
      importKey: r.importKey,
    }));
}
