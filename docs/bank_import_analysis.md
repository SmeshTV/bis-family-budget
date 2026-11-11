# Bank statement import — frontend, logic, system analysis

Team 4 · Family Budget Tracker · INFT3107 · individual feature of **Ikmat Samal (24B031816)**

The household writes movements by hand and then receives a CSV from the bank. Re-typing the
statement is the work the system is supposed to remove, so the import has to take a file as
the bank prints it, not as our schema wants it. This feature covers the whole path: file →
format detection → parsing → mapping to categories and accounts → preview → write, with the
system-analysis decisions written down where the code makes them.

Code: `src/import.ts` (488 lines), `src/samples.ts` (four statements), `docs/fixtures/*.csv`
(the same text as files, regenerated with `npm run docs:fixtures`), UI in `src/views.tsx`
(Import tab, guarded by the `importBank` permission). Tests: `tests/bank_import.ts`, 13 cases.

```bash
npm test              # 78 passed, 0 failed (13 of them are the import cases)
npm run docs:stats    # the row counts and totals quoted below
```

## 1. System analysis: what the bank actually gives us

Four real export shapes are modelled. None of them agrees with the others.

| Format | Header | Amount | Delimiter |
| --- | --- | --- | --- |
| Kaspi Gold | a title row above the table ("Отчет по карте Kaspi Gold …") | one signed column, `"‑23 480,00"` in quotes, space as thousands separator, comma as decimal | `,` |
| Halyk Bank | title row with the account number | two columns, Дебет / Кредит, all numbers positive | `;` for the table, but `,` in the title row |
| Freedom Finance | English headers, no title row | one column, always positive, direction only in the words | `,` |
| anything else | `date,description,amount` | one column, positive | `,` |

Four decisions fall out of that table, and each of them is the reason a naive parser fails:

**The delimiter is taken from the header line, not the first line.** Every bank prints a title
row above the table, and Halyk's title row uses a comma while its table uses semicolons.
`findHeader()` scans the first eight lines and accepts the first one carrying at least two
recognised column names; whatever that line uses becomes the delimiter.

**The date column is excluded from the description search.** "Дата операции" contains the word
"операция", so a plain description match reads the date as the merchant name.

**The direction convention is decided per file, not per row.** A first pass reads every amount
in the amount column: if any of them is negative, the file uses the minus convention and the
sign decides. If none is negative, the words decide, through `INCOME_WORDS`
(`зачислен|пособие|пенсия|salary|dividend|refund|…`). Mixing the two per row would make one
file half trustworthy. When the words say nothing the row stays an expense — the safe mistake,
because it does not invent income.

**Dates and amounts are normalised before anything else.** `dd.mm.yyyy`, `yyyy-mm-dd`,
`dd/mm/yy` and `dd-mm-yyyy` all resolve to the ISO date the store uses; non-breaking spaces,
narrow spaces, comma decimals and currency suffixes all resolve to a number. A row whose date
or amount cannot be read is not silently dropped: it comes back as a problem code
(`line_3:_unreadable_date`, `line_7:_zero_amount`) that the screen prints next to the line
number.

## 2. Mapping: the decision table

`KEYWORD_MAP` is the mapping table from the requirements document written in code: ten rules,
each `[pattern, category, direction]`, matched against the merchant text the bank left behind.
Both alphabets are listed for the merchants that mix them — "Суhари" spells its own name with a
Latin **h**, and a case-insensitive flag does not fold one script into the other, so
`сухар|суhари` are both there. The result is then checked against the family's own category
list, so a renamed or extra category still resolves instead of pointing at an id that does not
exist.

| Rule | Example in the sample files | Result |
| --- | --- | --- |
| зарплат/salary → Salary (income) | "Зачисление зарплаты", "Salary from employer" | Salary |
| стипенд/пособие/пенсия → Scholarship (income) | "Зачисление пенсии", "Пособие на ребёнка" | Scholarship |
| магнум/суhари/продукт → Groceries | "Магнум Cash&Market", "Magnit grocery run" | Groceries |
| коммунал/kcell/internet → Utilities | "Kcell", "Internet Intelex", "Комунальные услуги" | Utilities |
| такси/бензин/проезд → Transport | "Yandex Taxi", "Gazprom Neft бензин", "Almaty card" | Transport |
| аптека/стоматол → Health, универ/курс → Education, кино/кафе → Entertainment, одежду/zara → Clothing | "Аптека Emas", "KBTU обучение", "Кафе Green Light", "Clothing store Zara" | as named |

Measured keyword coverage, confident = a keyword decided it and the screen does not have to ask:

| File | Rows | Expenses | Income | Keyword-decided | Expense total, KZT | Unreadable lines |
| --- | --- | --- | --- | --- | --- | --- |
| kaspi.csv | 11 | 10 | 1 | 11 / 11 | 185 930.00 | 0 |
| halyk.csv | 12 | 10 | 2 | 10 / 12 | 227 160.00 | 0 |
| freedom.csv | 6 | 4 | 2 | 4 / 6 | 109 790.00 | 0 |
| generic.csv | 4 | 4 | 0 | 3 / 4 | 45 877.00 | 0 |

The undecided rows are the honest ones: "Unknown merchant 5211", "Commission for brokerage",
"Transfer to Kaspi". `suggestMapping()` returns `confident: false` for them and the preview
leaves the category box open for the person to choose — an unmapped amount is never imported
silently, which is test case 12.

The account is picked from the bank that issued the file (case 11), so a Kaspi export lands on
Kaspi Gold rather than on the first account in the list.

## 3. Front end

The Import tab (owner, admin, member; closed to a viewer by the `importBank` permission) offers
the four sample statements, a drop zone for a real file, a format override for the rare export
that matches no known bank, then a preview table with, per line: the date as parsed, the
merchant, the amount in the family format, the direction, the suggested category, the suggested
account, and a status — mapped / needs a choice / duplicate / unreadable. The totals the screen
prints (movements, expenses, income, sum) are computed from the same rows the write path uses,
and are asserted by case 13 so the preview cannot lie.

## 4. Where the money double-counting is stopped

The Kaspi fixture prints the same Magnum receipt twice on 02.11.2026 at `"-23 480,00"` with two
different running totals — exactly what a repeated card write looks like in a real statement.
Import is protected three times over, and the middle and outer layers belong to Almansur's
duplicate control rather than to the parser: the fingerprint (`fp_…` over date, direction,
amount in coins, account, normalised description), the store guard that refuses a manual
duplicate unless the user insists, and the PostgreSQL unique index on `(family_id, import_key)`
with `ON CONFLICT DO NOTHING`. Measured through this path: the Kaspi file gives 11 rows → 1
duplicate group, 1 row dropped, 23 480 KZT that would have been counted twice; uploading the
same statement a second time reports 0 new and 11 already recorded (test cases 10 and 11).

## 5. Limits stated out loud

Only CSV is parsed; a bank that exports XLSX has to be saved as CSV first. Column detection is
pattern-based, so a brand-new bank whose headers match nothing is refused with `no_header`
rather than guessed. The merchant dictionary is a decision table, not a trained classifier:
coverage on the four fixtures is 28 of 33 rows, and the remaining five are left for a human on
purpose. Amount normalisation assumes the Kazakh printing convention (space thousands, comma
decimal); a file using `1,234.56` is read as written only if its own amounts resolve
consistently, otherwise it becomes a problem row, not a wrong number.
