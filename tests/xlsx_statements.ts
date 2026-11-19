/*
 * Spreadsheet statement checks (Ikmat Samal).
 *
 * The instructor's words were "выписки формат xls not only csv" and
 * "категории магазинов чтоб выходили списком". The shop list half lives in the
 * shops suite; this one proves the first half: a .xlsx a person downloads from
 * Kaspi or Halyk opens, turns into the same text the CSV reader already
 * understands, and therefore lands in the same duplicate-proof import.
 *
 * The workbooks here are built from raw OOXML parts, not by our own writer, so
 * the reader is tested against something it did not produce. The writer is
 * tested by round-tripping through the reader.
 */
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { test, assert, assertEqual } from "./harness";
import { demoDb } from "./fixtures";
import { analyzeBankImport, detectFormat, importDrafts } from "../src/import";
import {
  baseName,
  escapeCsvValue,
  isSpreadsheetName,
  readWorkbook,
  serialToISO,
  sheetTitle,
  sheetToText,
  statementFileKind,
  statementTextFromBytes,
  textToGrid,
  workbookToCsv,
  workbookToText,
  writeWorkbook,
  type Sheet,
  type Workbook,
} from "../src/xlsx";

const db = demoDb();
const importCtx = {
  familyId: db.families[0].id,
  createdBy: db.users.find((u) => u.role === "owner")!.id,
};

/** A real .xlsx is a ZIP of XML parts, so a fixture is a ZIP of strings. */
function packageOf(parts: Record<string, string>): Uint8Array {
  const files: Record<string, Uint8Array> = {};
  for (const [path, xml] of Object.entries(parts)) files[path] = strToU8(xml);
  return zipSync(files);
}

/** The same package opened again, for assertions about the XML we write. */
function unzipText(bytes: Uint8Array): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [path, data] of Object.entries(unzipSync(bytes))) out[path] = strFromU8(data);
  return out;
}

const CONTENT_TYPES =
  '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>';
const ROOT_RELS =
  '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="t" Target="xl/workbook.xml"/></Relationships>';

function workbookPart(tabs: Array<{ name: string; id: string }>): string {
  const sheets = tabs.map((t) => `<sheet name="${t.name}" sheetId="1" r:id="${t.id}"/>`).join("");
  return `<?xml version="1.0"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheets}</sheets></workbook>`;
}

function relsPart(targets: Record<string, string>): string {
  const list = Object.entries(targets)
    .map(([id, target]) => `<Relationship Id="${id}" Type="t" Target="${target}"/>`)
    .join("");
  return `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${list}</Relationships>`;
}

function shared(strings: string[]): string {
  const list = strings.map((s) => `<si><t>${s}</t></si>`).join("");
  return `<?xml version="1.0"?><sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${list}</sst>`;
}

function sheetPart(...rows: string[]): string {
  return `<?xml version="1.0"?><worksheet><sheetData>${rows.join("")}</sheetData></worksheet>`;
}

function row(...cells: string[]): string {
  return `<row>${cells.join("")}</row>`;
}

/** A text cell that points at the shared string table, the way Excel writes it. */
function s(ref: string, index: number): string {
  return `<c r="${ref}" t="s"><v>${index}</v></c>`;
}

/** A number, which is what a bank leaves in the amount column. */
function n(ref: string, value: string): string {
  return `<c r="${ref}"><v>${value}</v></c>`;
}

/* ------------------------------------------------------------------- basics */

test("xlsx", "the file name is read the way the screen prints it", () => {
  assertEqual(baseName("C:/Users/Arman/Downloads/kaspi_2026-11.xlsx"), "kaspi_2026-11", "the path and the extension go away");
  assert(isSpreadsheetName("Statement.XLSX"), "an xlsx is a spreadsheet");
  assert(isSpreadsheetName("statement.csv"), "so is a csv");
  assert(!isSpreadsheetName("statement.pdf"), "a pdf is not");
});

test("xlsx", "the bytes decide what the file is, not the extension", () => {
  const zip = packageOf({ "[Content_Types].xml": CONTENT_TYPES });
  assertEqual(statementFileKind("kaspi.xlsx", zip), "xlsx", "a package named xlsx");
  assertEqual(statementFileKind("renamed.csv", zip), "xlsx", "the same package renamed to .csv is still a package");
  const ole = new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
  assertEqual(statementFileKind("old.xls", ole), "xls", "Excel 97-203 is an OLE2 compound file");
  assertEqual(statementFileKind("old.xlsx", ole), "xls", "even when somebody renamed it");
  assertEqual(statementFileKind("st.txt", strToU8("Дата;Сумма\n01.11;100")), "csv", "plain text");
  assertEqual(statementFileKind("invoice.pdf", strToU8("%PDF-1.7")), "unknown", "and a pdf is none of these");
});

test("xlsx", "a real workbook package opens into named sheets and cells", () => {
  const bytes = packageOf({
    "[Content_Types].xml": CONTENT_TYPES,
    "_rels/.rels": ROOT_RELS,
    "xl/workbook.xml": workbookPart([{ name: "Kaspi 2417", id: "rId10" }, { name: "Итог", id: "rId11" }]),
    "xl/_rels/workbook.xml.rels": relsPart({ rId10: "worksheets/sheet1.xml", rId11: "worksheets/sheet2.xml" }),
    "xl/sharedStrings.xml": shared(["Дата", "Описание", "Сумма", "MAGNUM TOO"]),
    "xl/worksheets/sheet1.xml": sheetPart(
      row(s("A1", 0), s("B1", 1), s("C1", 2)),
      row(s("A2", 3), s("C2", 0)),
    ),
  });
  const wb = readWorkbook(bytes, "kaspi_november.xlsx");
  assertEqual(wb.problems.join(","), "missing_sheet:Итог", "the tab whose part is absent is reported, the one present still opens");
  assertEqual(wb.sheets.length, 1, "one readable sheet");
  assertEqual(wb.sheets[0].name, "Kaspi 2417", "with the tab name the bank printed");
  assertEqual(wb.sheets[0].rows[0].join("|"), "Дата|Описание|Сумма", "the header row");
  assertEqual(wb.sheets[0].rows[1].join("|"), "MAGNUM TOO||Дата", "a skipped cell keeps its column");
  assert(wb.problems.every((p) => !p.startsWith("missing_sheet:Kaspi")), `the good tab is not reported, got ${wb.problems.join(",")}`);
});

test("xlsx", "inline text, cached formulas and escapes all come through", () => {
  const bytes = packageOf({
    "[Content_Types].xml": CONTENT_TYPES,
    "_rels/.rels": ROOT_RELS,
    "xl/workbook.xml": workbookPart([{ name: "S", id: "rId1" }]),
    "xl/_rels/workbook.xml.rels": relsPart({ rId1: "worksheets/sheet1.xml" }),
    "xl/worksheets/sheet1.xml": sheetPart(
      row(
        '<c r="A1" t="inlineStr"><is><t>O&apos;Case &amp; Co</t></is></c>',
        '<c r="B1" t="str"><v>12.11.2026</v></c>',
        n("C1", "4200.5"),
        '<c r="D1" t="b"><v>1</v></c>',
      ),
    ),
  });
  const cells = readWorkbook(bytes, "x.xlsx").sheets[0].rows[0];
  assertEqual(cells[0], "O'Case & Co", "the entities are decoded back to what the person sees in Excel");
  assertEqual(cells[1], "12.11.2026", "a cached formula result is text");
  assertEqual(cells[2], "4200.5", "a number keeps its digits");
  assertEqual(cells[3], "TRUE", "a boolean reads as the word");
});

test("xlsx", "a workbook without a relationships file still opens", () => {
  // Google Sheets and Numbers export the parts in order but skip the rels file,
  // which is exactly the case a hand written reader tends to miss.
  const bytes = packageOf({
    "[Content_Types].xml": CONTENT_TYPES,
    "_rels/.rels": ROOT_RELS,
    "xl/workbook.xml": workbookPart([{ name: "Sheet1", id: "rIdX" }]),
    "xl/worksheets/sheet1.xml": sheetPart(row(n("A1", "7"))),
  });
  const wb = readWorkbook(bytes, "sheets_export.xlsx");
  assertEqual(wb.sheets.length, 1, "the sheet was found by position");
  assertEqual(wb.sheets[0].rows[0][0], "7", "and its cell was read");
});

test("xlsx", "an Excel date number becomes a date the import can read", () => {
  assertEqual(serialToISO(44197), "2021-01-01", "serial 44197 is New Year 2021");
  assertEqual(serialToISO(1), "1900-01-01", "and serial 1 is the first day of 1900");
  assertEqual(serialToISO(0), null, "zero is not a date");
  assertEqual(serialToISO(3_000_000), null, "nor is a number past the calendar");

  const bytes = packageOf({
    "[Content_Types].xml": CONTENT_TYPES,
    "_rels/.rels": ROOT_RELS,
    "xl/workbook.xml": workbookPart([{ name: "Выписка", id: "rId1" }]),
    "xl/_rels/workbook.xml.rels": relsPart({ rId1: "worksheets/sheet1.xml" }),
    "xl/sharedStrings.xml": shared(["Дата операции", "ПЕРЕВОД НА KASPI", "Итого"]),
    // The bank exported the day as a serial number and the money as a number.
    "xl/worksheets/sheet1.xml": sheetPart(
      row(s("A1", 0), s("B1", 1), s("C1", 2)),
      row(n("A2", "46337"), s("B2", 1), n("C2", "15000")),
    ),
  });
  const grid = readWorkbook(bytes, "halyk.xlsx").sheets[0].rows;
  assert(/^[0-9]{2}\.[0-9]{2}\.[0-9]{4}$/.test(grid[1][0]), `the serial turned into dd.mm.yyyy, got ${grid[1][0]}`);
  assertEqual(grid[1][2], "15000", "the amount column was left alone");
});

test("xlsx", "an old .xls is refused with an instruction, not a wrong number", () => {
  const ole = new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0x00, 0x01]);
  const wb = readWorkbook(ole, "выдача_2019.xls");
  assertEqual(wb.sheets.length, 0, "nothing is read from a binary compound file");
  assert(wb.problems[0].startsWith("legacy_xls"), `the screen gets the reason, got ${wb.problems[0]}`);
  assert(wb.problems[0].includes(".xlsx"), "and it says what to do about it");
});

test("xlsx", "a file that is not a spreadsheet answers with a problem", () => {
  const wb = readWorkbook(strToU8("not a zip at all, sorry"), "statement.xlsx");
  assertEqual(wb.sheets.length, 0, "nothing was read");
  assert(wb.problems.length > 0, "and the reader says so");
  assert(wb.problems[0].startsWith("not_a_spreadsheet"), `got ${wb.problems[0]}`);
});

/* ------------------------------------------------------------------ the text */

test("xlsx", "a grid turns into the text the CSV reader already parses", () => {
  const sheet: Sheet = {
    name: "Kaspi",
    rows: [
      ["Дата", "Описание", "Сумма"],
      ["12.11.2026", "MAGNUM TOO, fil 5", "-4200"],
      ["13.11.2026", "Kaspi Transfer; internal", "1500"],
    ],
  };
  const lines = sheetToText(sheet).split("\n");
  assertEqual(lines.length, 3, "one line per row");
  assertEqual(lines[0], "Дата;Описание;Сумма", "the separator is a semicolon, so a comma inside an amount stays one cell");
  assert(lines[1].includes('"MAGNUM TOO, fil 5"'), "a comma inside a description is quoted");
  assert(lines[2].includes('"Kaspi Transfer; internal"'), "and so is the separator itself");
  assertEqual(escapeCsvValue("plain"), "plain", "nothing to quote");
  assertEqual(escapeCsvValue('say "hi"'), '"say ""hi"""', "a quote doubles");
});

test("xlsx", "the movements sheet is chosen over the summary sheet", () => {
  const wb: Workbook = {
    fileName: "x.xlsx",
    problems: [],
    sheets: [
      { name: "Итог", rows: [["Период", "Курс"]] },
      { name: "Операции", rows: [["Дата операции", "Описание", "Сумма"], ["12.11.2026", "MAGNUM", "-4200"]] },
    ],
  };
  const text = workbookToText(wb);
  assert(text.includes("MAGNUM"), "the detail tab was the one read");
  assert(!text.includes("Период"), "the summary tab was left out");
  assert(workbookToText(wb, "Итог").includes("Период"), "unless the person asked for the other tab");
});

/* ------------------------------------------------ the same pipeline as CSV */

const KASPI_STRINGS = [
  "Отчет по карте Kaspi Gold 5468",
  "Дата",
  "Описание",
  "Номер карты",
  "Категория",
  "Сумма",
  "12.11.2026",
  "MAGNUM TOO",
  "13.11.2026",
  "Yandex Taxi",
  "14.11.2026",
  "АПТЕКА RADUS",
  "15.11.2026",
  "Перевод на Kaspi Gold",
  "Кешбек по карте",
  "5468",
  "Продукты",
  "Транспорт",
  "Здоровье",
];

/**
 * The real Kaspi shape: a title row above the table, then Дата / Описание /
 * Номер карты / Категория / Сумма, with a minus in front of everything that
 * left the card. Built from parts, so the reader has to work and not guess.
 */
function kaspiWorkbook(): Uint8Array {
  const CARD = 15;
  const lines: Array<{ date: number; desc: number; amount: string; category: number }> = [
    { date: 6, desc: 7, amount: "-4200", category: 16 },
    { date: 8, desc: 9, amount: "-890", category: 17 },
    { date: 10, desc: 11, amount: "-3450", category: 18 },
    { date: 12, desc: 13, amount: "15000", category: 16 },
    { date: 12, desc: 14, amount: "650", category: 16 },
  ];
  const body = lines.map((line, i) => {
    const r = i + 3;
    return row(s(`A${r}`, line.date), s(`B${r}`, line.desc), s(`C${r}`, CARD), s(`D${r}`, line.category), n(`E${r}`, line.amount));
  });
  return packageOf({
    "[Content_Types].xml": CONTENT_TYPES,
    "_rels/.rels": ROOT_RELS,
    "xl/workbook.xml": workbookPart([{ name: "Kaspi Gold", id: "rId1" }]),
    "xl/_rels/workbook.xml.rels": relsPart({ rId1: "worksheets/sheet1.xml" }),
    "xl/sharedStrings.xml": shared(KASPI_STRINGS),
    "xl/worksheets/sheet1.xml": sheetPart(
      row(s("A1", 0)),
      row(s("A2", 1), s("B2", 2), s("C2", 3), s("D2", 4), s("E2", 5)),
      ...body,
    ),
  });
}

function kaspiText(): string {
  const { text, problems } = statementTextFromBytes(kaspiWorkbook(), "kaspi_november.xlsx");
  assertEqual(problems.join(","), "", `the workbook opened without problems, got ${problems.join(",")}`);
  return text;
}

test("xlsx", "a Kaspi workbook imports through the bank pipeline it was built for", () => {
  const text = kaspiText();
  assertEqual(detectFormat(text), "kaspi", "the bank is still recognised from the title row");
  const preview = analyzeBankImport(text, db, importCtx);
  assertEqual(preview.rows.length, 5, `five movements, got ${preview.rows.length}`);
  const first = preview.rows[0];
  assertEqual(first.source.date, "2026-11-12", "the date survived the workbook");
  assertEqual(first.source.description, "MAGNUM TOO", "and so did the merchant name");
  assertEqual(first.source.amount, 4200, "the minus became an expense of 4200, not -4200");
  assertEqual(first.source.direction, "expense", "and the direction is right");
  assertEqual(first.suggestion.categoryName, "Groceries", "Magnum is groceries");
  assertEqual(preview.rows[1].suggestion.categoryName, "Transport", "Yandex Taxi is transport");
  assertEqual(preview.rows[2].suggestion.categoryName, "Health", "the pharmacy line is health");
});

test("xlsx", "a movement the keywords cannot name is flagged, never guessed", () => {
  const preview = analyzeBankImport(kaspiText(), db, importCtx);
  const transfer = preview.rows[3];
  assertEqual(transfer.source.direction, "income", "the plus made it income");
  assertEqual(transfer.status, "needs_category", "but nothing in the description names a category");
  assertEqual(transfer.note, "no_category_match", "and the screen is told why");
  assertEqual(preview.rows[4].suggestion.categoryName, "Freelance", "the cashback row it could name it named");
  assertEqual(preview.counts.new, 4, `four of the five are ready to save, got ${preview.counts.new}`);
});

test("xlsx", "the same workbook uploaded twice adds nothing the second time", () => {
  const text = kaspiText();
  const drafts = importDrafts(analyzeBankImport(text, db, importCtx), importCtx);
  assertEqual(drafts.length, 4, "the first upload brings the four named rows");
  const twice = { ...db, transactions: [...db.transactions, ...drafts.map((d) => ({ ...d, id: `tx_${d.importKey}` }))] };
  const second = analyzeBankImport(text, twice, importCtx);
  assertEqual(second.counts.new, 0, "the second upload finds nothing new");
  assertEqual(second.counts.duplicate, 4, "and says that all four are already recorded");
  assertEqual(importDrafts(second, importCtx).length, 0, "so the store receives no rows at all");
});

test("xlsx", "the identical statement as CSV and as XLSX gives the same totals", () => {
  const rows = analyzeBankImport(kaspiText(), db, importCtx).rows;
  const csv = [
    "Отчет по карте Kaspi Gold 5468",
    "Дата;Описание;Номер карты;Категория;Сумма",
    "12.11.2026;MAGNUM TOO;5468;Продукты;-4200",
    "13.11.2026;Yandex Taxi;5468;Такси;-890",
    "14.11.2026;АПТЕКА RADUS;5468;Аптека;-3450",
    "15.11.2026;Перевод на Kaspi Gold;5468;Перевод;15000",
    "15.11.2026;Кешбек по карте;5468;Кешбек;650",
  ].join("\n");
  const fromCsv = analyzeBankImport(csv, db, importCtx).rows;
  assertEqual(fromCsv.length, rows.length, "the same number of movements");
  assertEqual(
    fromCsv.map((r) => `${r.source.date}:${r.source.amount}`).join(","),
    rows.map((r) => `${r.source.date}:${r.source.amount}`).join(","),
    "the same dates and amounts, whichever container they arrived in",
  );
});

/* ------------------------------------------------------------------- writer */

test("xlsx", "a semicolon table under a comma title still splits into columns", () => {
  const text = [
    "Halyk Bank,выписка по счёту HK0123456789",
    "Дата операции;Описание;Дебет;Кредит;Баланс",
    "04.10.2026;Магнум Cash&Market;31 640;;1 177 160",
    "09.10.2026;Зачисление пенсии;;125 000;1 267 160",
  ].join("\n");
  const grid = textToGrid(text);
  assertEqual(grid[1].length, 5, "the header line has five columns");
  assertEqual(grid[2].length, 5, "so does the row under it");
  const back = statementTextFromBytes(writeWorkbook([{ name: "Отчёт", rows: grid }]), "halyk.xlsx");
  const read = analyzeBankImport(back.text, db, importCtx);
  assertEqual(read.problems.length + back.problems.length, 0, "nothing had to be guessed about this file");
  assertEqual(read.format, "halyk", "the workbook is still the same bank format");
  assertEqual(read.rows.length, 2, "both movements survived the trip through the package");
  assertEqual(read.rows[0].source.amount, 31_640, "the debit amount is a number, not prose");
  assertEqual(read.rows[1].source.direction, "income", "the empty debit column still reads as money in");
});

test("xlsx", "the writer produces a package the reader opens unchanged", () => {
  const sheets: Sheet[] = [
    { name: "Movements", rows: [["Дата", "Описание", "Сумма"], ["2026-11-12", "Magnum", "-4200"], ["2026-11-13", "Yandex Taxi", "-890"]] },
    { name: "Shops", rows: [["Shop", "Total"], ["Magnum", "4200"]] },
  ];
  const bytes = writeWorkbook(sheets);
  assertEqual(statementFileKind("report.xlsx", bytes), "xlsx", "a real ZIP package");
  const back = readWorkbook(bytes, "report.xlsx");
  assertEqual(back.problems.length, 0, `round trip without problems, got ${back.problems.join(",")}`);
  assertEqual(back.sheets.length, 2, "both tabs survived");
  assertEqual(back.sheets[0].name, "Movements", "with their names");
  assertEqual(back.sheets[0].rows[1].join("|"), "2026-11-12|Magnum|-4200", "and their cells");
  assertEqual(back.sheets[1].rows[1][1], "4200", "numbers read back as numbers");
});

test("xlsx", "amounts are written as numbers so Excel can sum the column", () => {
  const sheet1 = unzipText(writeWorkbook([{ name: "S", rows: [["Amount", "Code"], ["4200", "007"], ["1.50", "A-1"]] }]))[
    "xl/worksheets/sheet1.xml"
  ];
  assert(sheet1.includes("<v>4200</v>"), "4200 is a number cell");
  assert(sheet1.includes("007"), "007 stays text, because 007 is not 7");
  assert(sheet1.includes("1.50"), "and so does 1.50");
});

test("xlsx", "a sheet name is made safe for Excel", () => {
  assertEqual(sheetTitle("Отчет по карте [2417] *?"), "Отчет по карте  2417", "the characters Excel forbids are gone");
  assertEqual(sheetTitle("x".repeat(50)).length, 31, "and the name fits in thirty one characters");
  assertEqual(sheetTitle("   "), "Sheet", "an empty name still names something");
});

test("xlsx", "the export hands the screen both files it offers", () => {
  const wb: Workbook = {
    fileName: "shops.xlsx",
    problems: [],
    sheets: [{ name: "Shops", rows: [["Shop", "Total"], ["Magnum", "4200"]] }],
  };
  assert(workbookToCsv(wb).includes("Magnum;4200"), "the csv of the same list");
  assert(writeWorkbook(wb.sheets).length > 400, "and a package with real bytes in it");
});
