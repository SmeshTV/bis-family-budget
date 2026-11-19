/*
 * Spreadsheet statements (Ikmat Samal).
 *
 * The import screen was built for CSV because that is what a bank export
 * button offers in the tutorial. Real households do not use the tutorial:
 * Kaspi and Halyk let a person download the period as .xlsx, and most people
 * open that file in Excel, change a column or two, and hand over the workbook.
 * The instructor's ask for this part was exactly that — "выписки формат xls,
 * not only csv" — plus "категории магазинов чтоб выходили списком".
 *
 * An .xlsx is a ZIP of XML parts, so this file does two small jobs:
 *
 *   readWorkbook   unzip, find the sheet parts, turn cells into a text grid;
 *   writeWorkbook  build the same minimal package from a text grid.
 *
 * There is no third-party spreadsheet library here. fflate only unzips and
 * rezips; the XML is read with plain scans, because the parts of OOXML a
 * statement actually uses are a handful of tags, and a hand-written reader is
 * something a student can explain line by line at a defence.
 *
 * The text grid then goes into the CSV pipeline in import.ts, so a workbook and
 * a CSV file of the same statement produce the same preview, the same
 * duplicate keys and the same rows. Nothing about the bank parsing is repeated.
 *
 * Old .xls (the binary OLE compound file from Excel 97-203) is not a ZIP and is
 * not parsed here; the screen detects it and asks for a re-save, which is the
 * honest answer rather than a wrong number.
 */
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";

export interface Sheet {
  name: string;
  /** Row-major text grid. Missing cells are empty strings, so columns stay aligned. */
  rows: string[][];
}

export interface Workbook {
  fileName: string;
  sheets: Sheet[];
  /** Plain words about what could not be read, in the same spirit as problems[]. */
  problems: string[];
}

const XLSX_TYPES = /\.(xlsx|xlsm|xltx|xltm|csv|txt)$/i;
const OLE2 = [0xd0, 0xcf, 0x11, 0xe0];
const ZIP = [0x50, 0x4b, 0x03, 0x04];

function startsWith(bytes: Uint8Array, magic: number[]): boolean {
  return magic.every((byte, i) => bytes[i] === byte);
}

/** The name the person gave the upload, without the extension. */
export function baseName(fileName: string): string {
  return fileName.replace(/^.*[\\/]/, "").replace(/\.[^.]*$/, "");
}

export function isSpreadsheetName(fileName: string): boolean {
  return XLSX_TYPES.test(fileName);
}

/**
 * What the person actually dropped. The bytes decide, not the extension: a
 * workbook renamed to .csv is still a ZIP, and an old .xls is still an OLE2
 * compound file, and each of those needs a different answer on screen.
 */
export function statementFileKind(fileName: string, bytes: Uint8Array): "xlsx" | "csv" | "xls" | "unknown" {
  if (startsWith(bytes, ZIP)) return "xlsx";
  if (startsWith(bytes, OLE2) || /\.xls$/i.test(fileName)) return "xls";
  if (/\.csv$|\.txt$/i.test(fileName)) return "csv";
  return "unknown";
}

/* ------------------------------------------------------------------ helpers */

function decodeEntities(text: string): string {
  return text
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(Number.parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)))
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

function encodeEntities(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function attribute(tag: string, name: string): string {
  const re = new RegExp(`${name}\\s*=\\s*"([^"]*)"`, "i");
  return re.exec(tag)?.[1] ?? "";
}

/** "C7" -> column 2, used to put a cell back in its column when r= is present. */
function columnIndex(reference: string): number {
  const letters = /^([A-Z]+)/.exec(reference)?.[1] ?? "";
  let index = 0;
  for (const ch of letters) index = index * 26 + (ch.charCodeAt(0) - 64);
  return Math.max(0, index - 1);
}

/**
 * Excel counts days from 1900-01-01 and believes 1900 was a leap year, so the
 * serials a statement uses sit one day off below 60. Anything modern is above
 * 35000, where the standard epoch (1899-12-30) is correct.
 */
export function serialToISO(serial: number): string | null {
  if (!Number.isFinite(serial) || serial < 1 || serial >= 2958101) return null;
  const epoch = Date.UTC(1899, 11, serial < 60 ? 31 : 30);
  return new Date(epoch + Math.floor(serial) * 86_400_000).toISOString().slice(0, 10);
}

const DATE_HEAD = /дата|date|день|операци|trans/i;
const NUMERIC_CELL = /^-?\d+(\.\d+)?$/;

function looksLikeSerial(value: string): boolean {
  if (!NUMERIC_CELL.test(value)) return false;
  const n = Number(value);
  return n >= 35_000 && n < 60_000;
}

/* ------------------------------------------------------------------- reader */

function sharedStrings(xml: string): string[] {
  const out: string[] = [];
  for (const item of xml.match(/<si(?:>[\s\S]*?)<\/si>/g) ?? []) {
    out.push(decodeEntities((item.match(/<t[^>]*>([\s\S]*?)<\/t>/g) ?? []).map((t) => /<t[^>]*>([\s\S]*?)<\/t>/.exec(t)?.[1] ?? "").join("")));
  }
  return out;
}

function cellText(cell: string, strings: string[]): string {
  const type = attribute(cell, "t");
  const inline = /<is>[\s\S]*?<\/is>/.exec(cell)?.[0];
  if (inline) return decodeEntities((inline.match(/<t[^>]*>([\s\S]*?)<\/t>/g) ?? []).map((t) => /<t[^>]*>([\s\S]*?)<\/t>/.exec(t)?.[1] ?? "").join(""));
  const value = /<v>([\s\S]*?)<\/v>/.exec(cell)?.[1] ?? "";
  if (type === "s") return strings[Number(value)] ?? "";
  if (type === "str" || type === "e") return decodeEntities(value);
  if (type === "b") return value === "1" ? "TRUE" : "FALSE";
  return decodeEntities(value);
}

function sheetRows(xml: string, strings: string[]): string[][] {
  const rows: string[][] = [];
  for (const rowTag of xml.match(/<row(?:\s[^>]*?)?(?:\/>|>[\s\S]*?<\/row>)/g) ?? []) {
    const cells: string[] = [];
    // A cell is <c>, <c r="A1">...</c> or <c r="A1"/>. The optional attribute
    // run has to start with a space, otherwise the scan also eats Excel's
    // <col .../> width tags, which begin with the same two letters.
    for (const cell of rowTag.match(/<c(?:\s[^>]*)?(?:>[\s\S]*?<\/c>|\/>)/g) ?? []) {
      const at = columnIndex(attribute(cell, "r"));
      while (cells.length < at) cells.push("");
      cells.push(cellText(cell, strings));
    }
    rows.push(cells);
  }
  // A date column exported as a number is still a date to a person, and the CSV
  // reader in import.ts expects dd.mm.yyyy, so convert before handing it over.
  // The header is not always the first row: every bank prints a title line above
  // its table, so the first eight rows are searched for the column names.
  for (let head = 0; head < Math.min(rows.length, 8); head++) {
    const labels = rows[head];
    const columns = labels
      .map((label, index) => (DATE_HEAD.test(label) ? index : -1))
      .filter((index) => index >= 0);
    if (!columns.length) continue;
    for (const column of columns) {
      for (let r = head + 1; r < rows.length; r++) {
        const cell = rows[r][column];
        if (!cell || !looksLikeSerial(cell)) continue;
        const iso = serialToISO(Number(cell));
        if (!iso) continue;
        const [y, m, d] = iso.split("-");
        rows[r][column] = `${d}.${m}.${y}`;
      }
    }
    break;
  }
  return rows;
}

/**
 * Turn uploaded bytes into sheets. Anything that is not a ZIP gets a problem
 * instead of an exception, so the screen can explain the file rather than crash.
 */
export function readWorkbook(bytes: Uint8Array, fileName = "statement.xlsx"): Workbook {
  const problems: string[] = [];
  const kind = statementFileKind(fileName, bytes);
  if (kind === "xls") {
    return {
      fileName,
      sheets: [],
      problems: ["legacy_xls: Excel 97-203 — откройте файл и сохраните как .xlsx"],
    };
  }
  if (kind === "unknown") {
    return { fileName, sheets: [], problems: ["not_a_spreadsheet: .xlsx, .csv or .txt expected"] };
  }
  if (kind === "csv") {
    // A text drop still goes through the same grid, so the screen has one shape
    // of data to show whatever the person uploaded.
    return { fileName, sheets: [{ name: baseName(fileName) || "text", rows: textToGrid(strFromU8(stripBom(bytes))) }], problems: [] };
  }

  let parts: Record<string, Uint8Array>;
  try {
    parts = unzipSync(bytes);
  } catch {
    return { fileName, sheets: [], problems: ["corrupt_package: the file is not a readable .xlsx"] };
  }

  const text = (path: string): string => (parts[path] ? strFromU8(parts[path]) : "");
  const workbook = text("xl/workbook.xml");
  if (!workbook) return { fileName, sheets: [], problems: ["no_workbook: xl/workbook.xml is missing"] };

  const strings = sharedStrings(text("xl/sharedStrings.xml"));
  const rels = text("xl/_rels/workbook.xml.rels");
  const relationship = (id: string): string => {
    const tag = (rels.match(/<Relationship[^>]*>/g) ?? []).find((t) => attribute(t, "Id") === id) ?? "";
    return attribute(tag, "Target");
  };

  const sheets: Sheet[] = [];
  for (const tag of workbook.match(/<sheet\s[^>]*\/?>/g) ?? []) {
    const name = decodeEntities(attribute(tag, "name")) || `Sheet${sheets.length + 1}`;
    const id = attribute(tag, "r:id") || attribute(tag, "id");
    let target = relationship(id);
    if (!target) {
      // Google Sheets and Apple Numbers export without the relationship file;
      // the sheet order then decides, which is how the parts are named anyway.
      target = `worksheets/sheet${sheets.length + 1}.xml`;
    }
    const path = target.startsWith("xl/") ? target : `xl/${target.replace(/^\//, "")}`;
    const xml = text(path);
    if (!xml) {
      problems.push(`missing_sheet:${name}`);
      continue;
    }
    sheets.push({ name, rows: sheetRows(xml, strings) });
  }

  if (!sheets.length) problems.push("empty_workbook: the package has no readable sheet");
  return { fileName, sheets, problems };
}

function stripBom(bytes: Uint8Array): Uint8Array {
  return bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf ? bytes.slice(3) : bytes;
}

/**
 * Which character separates the columns. A bank prints a prose title above its
 * table, and that title often carries a comma while the table itself runs on
 * semicolons, so looking at the first line alone picks the wrong separator and
 * the whole file arrives as one column. Instead every candidate is tried on
 * every line, and the one that splits the most lines into the same number of
 * cells wins.
 */
function sniffDelimiter(lines: string[]): string {
  let best = ",";
  let bestScore = -1;
  let bestColumns = 1;
  for (const candidate of ["\t", ";", ","]) {
    const counts = lines.filter((line) => line.length > 0).map((line) => splitLine(line, candidate).length);
    const columns = Math.max(0, ...counts);
    if (columns < 2) continue;
    const score = counts.filter((count) => count === columns).length;
    if (score > bestScore || (score === bestScore && columns > bestColumns)) {
      best = candidate;
      bestScore = score;
      bestColumns = columns;
    }
  }
  return best;
}

/** Plain text into a grid, on whichever separator the text actually uses. */
export function textToGrid(text: string): string[][] {
  const clean = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const lines = clean.split("\n");
  const delimiter = sniffDelimiter(lines);
  return lines.map((line) => splitLine(line, delimiter));
}

function splitLine(line: string, delimiter: string): string[] {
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

/* ------------------------------------------------------- grid to CSV / XLSX */

/**
 * Quote a cell when it holds the separator, a comma, a quote or a line break.
 * A comma is quoted even when the separator is a semicolon: Excel on a Russian
 * or Kazakh locale splits on ";", but the same file opened in an English Excel
 * splits on ",", and the description "MAGNUM TOO, fil 5" must not become two
 * columns there. Quoting is always legal, so it is the safe choice.
 */
export function escapeCsvValue(value: string, delimiter = ","): string {
  if (value.includes('"') || value.includes(delimiter) || value.includes(",") || value.includes("\n")) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

/**
 * One sheet back to the text the CSV reader in import.ts already understands.
 * The separator defaults to ";" rather than "," on purpose: a KZT statement
 * number is printed as "1,234.56" or "1 234,56", and a comma between the
 * columns would then be ambiguous. import.ts counts the separators on the
 * header line and picks ";" itself, and splitCsvLine respects quotes, so a
 * description that contains ";" is quoted above.
 */
export function sheetToText(sheet: Sheet, delimiter = ";"): string {
  return sheet.rows.map((row) => row.map((cell) => escapeCsvValue(cell, delimiter)).join(delimiter)).join("\n");
}

/**
 * The statement lives on one sheet, not on all of them. A workbook can hold a
 * summary tab and a detail tab; the one that looks like a table of movements
 * (a header with a date-ish column and an amount-ish column, and the most data
 * rows) is the one the reader should see. Concatenating every sheet would let
 * the header of the first tab decide the columns of the second.
 */
export function workbookToText(workbook: Workbook, preferredSheet?: string): string {
  const scored = workbook.sheets.map((sheet) => {
    const head = sheet.rows[0]?.join(" ").toLowerCase() ?? "";
    const hasDate = /дата|date|операци|trans/.test(head);
    const hasAmount = /сумм|amount|дебет|кредит|итог|total|debit|credit/.test(head);
    const named = preferredSheet && sheet.name === preferredSheet ? 1000 : 0;
    return { sheet, score: (hasDate ? 1 : 0) + (hasAmount ? 1 : 0) + sheet.rows.length + named };
  });
  if (!scored.length) return "";
  scored.sort((a, b) => b.score - a.score);
  return sheetToText(scored[0].sheet);
}

/** Read the file the person dropped and hand the import screen its text. */
export function statementTextFromBytes(bytes: Uint8Array, fileName: string): { text: string; problems: string[] } {
  const kind = statementFileKind(fileName, bytes);
  if (kind === "csv") {
    // A genuine CSV or text drop: pass the bytes straight through.
    return { text: strFromU8(stripBom(bytes)), problems: [] };
  }
  const workbook = readWorkbook(bytes, fileName);
  return { text: workbookToText(workbook), problems: workbook.problems };
}

const CONTENT_TYPES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
%SHEETS%
</Types>`;

const ROOT_RELS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

function workbookXml(sheets: Sheet[]): string {
  const list = sheets
    .map((sheet, i) => `<sheet name="${encodeEntities(sheetTitle(sheet.name))}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`)
    .join("");
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${list}</sheets></workbook>`;
}

function workbookRels(count: number): string {
  const list = Array.from({ length: count }, (_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("");
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${list}</Relationships>`;
}

/** Excel rejects a bracket, a slash or a name longer than 31 characters. */
export function sheetTitle(name: string): string {
  const clean = name.replace(/[[\]:*?/\\]/g, " ").trim().slice(0, 31);
  return clean || "Sheet";
}

function worksheetXml(sheet: Sheet): string {
  const body = sheet.rows
    .map((row, r) => {
      const cells = row
        .map((value, c) => {
          if (value === "") return "";
          const ref = `${columnName(c)}${r + 1}`;
          // Write a real number when the text round-trips exactly, so Excel can
          // sum the column; "007" and "1.50" stay text on purpose.
          if (NUMERIC_CELL.test(value) && String(Number(value)) === value) {
            return `<c r="${ref}"><v>${value}</v></c>`;
          }
          return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${encodeEntities(value)}</t></is></c>`;
        })
        .join("");
      return `<row r="${r + 1}">${cells}</row>`;
    })
    .join("");
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${body}</sheetData></worksheet>`;
}

function columnName(index: number): string {
  let n = index + 1;
  let name = "";
  while (n > 0) {
    const rest = (n - 1) % 26;
    name = String.fromCharCode(65 + rest) + name;
    n = Math.floor((n - 1) / 26);
  }
  return name;
}

/** Build the package: the same shape Excel, LibreOffice and Google Sheets read. */
export function writeWorkbook(sheets: Sheet[]): Uint8Array {
  const list = sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("");
  const files: Record<string, Uint8Array> = {
    "[Content_Types].xml": strToU8(CONTENT_TYPES.replace("%SHEETS%", list)),
    "_rels/.rels": strToU8(ROOT_RELS),
    "xl/workbook.xml": strToU8(workbookXml(sheets)),
    "xl/_rels/workbook.xml.rels": strToU8(workbookRels(sheets.length)),
  };
  sheets.forEach((sheet, i) => {
    files[`xl/worksheets/sheet${i + 1}.xml`] = strToU8(worksheetXml(sheet));
  });
  return zipSync(files, { level: 6 });
}

export function workbookToCsv(workbook: Workbook): string {
  return workbook.sheets.map((sheet) => sheetToText(sheet, ";")).join("\n\n");
}
