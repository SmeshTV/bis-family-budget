# My contribution - 24B031816 (Ikmat Samal)

Role: systems analysis and requirements - bank statements, shop lists,
category memory, overspend warning.

## What I own in this repository

- Spreadsheet statements: src/xlsx.ts - a hand-written OOXML reader/writer
  over fflate (no spreadsheet library), the file type decided by the bytes and
  not the extension, old binary .xls refused with an honest instruction;
  the same statement as CSV and XLSX gives the same preview and rows.
- Shop lists: src/shops.ts - merchant names normalised across bank
  spellings, grouped by shop with visits, recency and category breakdowns,
  exportable to XLSX/CSV.
- Category memory: src/categoryMemory.ts - the last explicitly chosen
  category per merchant per family, a suggestion only, never a silent import
  decision; manual choice re-checked by applyImportChoices before saving.
- Overspend warning (end-term batch): src/overspend.ts - the form, the
  one-line draft and the import preview all warn before a row passes the
  monthly limit; income and unlimited categories never warn; editing excludes
  the old value.
- Tests: tests/xlsx_statements.ts, tests/shops.ts,
  tests/category_memory.ts (8), tests/overspend.ts (8).

## Evidence from real runs (02.12.2026)

Groceries 2026-11 limit 160,000: filling it exactly warns nothing, one tenge
more warns with over_by=1; in the browser the chip read
Groceries · 2026-11 · KZT 588,200 / KZT 160,000 · over by KZT 428,200.
A Halyk .xlsx gave 10 new rows, 0 duplicates, 2 needing a category.

Live: https://kbtu-family-budget.netlify.app - Transactions, Import from
bank; Reports, the shop list card.
