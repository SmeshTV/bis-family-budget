# Filter, search and budget state — checklist

Team 4 · Family Budget Tracker · INFT3107 · individual feature of **Alikhan Aiganym (24B031623)**

The Task 10 brief asked for "search and filtering". The screen had one text box in the
header and a list of the whole ledger, which cannot answer the question a family actually
asks: *show me the taxi rides that pushed the transport limit over this month*. This
feature adds a real filter object, a budget state for every movement, named presets, and a
checklist of 19 cases that a lecturer can run.

Code: `src/filters.ts` (207 lines, no React and no DOM — `applyFilters(db, state)` is a pure
function), `src/views.tsx` (the Transactions, Budgets and Reports screens), storage key
`fbt.filters.v1`. Tests: `tests/filter_checklist.ts`, suite name `checklist`.

Reproduce every number in this file:

```bash
npm install
npm test              # 78 passed, 0 failed  (19 of them are the checklist cases)
npm run docs:stats    # the counts quoted below, printed from src/seed.ts
```

## 1. What the filter is

`FilterState` holds ten plain fields, all strings, so one object can be serialised into
`localStorage`, named, restored and compared in a test without any hidden state:

| Field | Values | What it narrows |
| --- | --- | --- |
| `from`, `to` | `YYYY-MM-DD` | the period window |
| `type` | `all`, `income`, `expense` | direction of the movement |
| `categoryId` | `all` or a category id | spending area |
| `memberId` | `all` or a user id | who recorded it |
| `tagId` | `all` or a tag id | the M:N tag on the movement |
| `term` | free text | description, category, account, author, tag, amount |
| `budgetState` | `""`, `over`, `near`, `under`, `no_budget` | position against the monthly limit |
| `minAmount`, `maxAmount` | numbers as text | the amount range |

`isFiltered()` says whether any rule is on, `describeFilter()` turns the object into the
chips above the list, and `applyFilters()` is the only path a screen may use to get rows.
Reports and the Budgets table call the same function, so a rule cannot mean one thing on one
screen and something else on another.

## 2. Budget state

`budgetStateOf(db, tx)` looks at the **month of the movement**, not at the movement itself:
a supermarket receipt is *over* when Groceries has already passed its limit for that month.

| State | Rule | Label on screen |
| --- | --- | --- |
| `over` | used / limit > 1 | Over the limit |
| `near` | used / limit ≥ 0.8 (`NEAR_LIMIT`) | Close to the limit |
| `under` | used / limit < 0.8 | Under the limit |
| `no_budget` | no limit for that category and month, or the row is income | No limit set |

The 80 % threshold is a named constant, asserted in case 12, because the same number appears
in the requirements document and on the badge colour. Income never gets an overspend: it has
no limit to break, which case 14 proves.

Measured on the demo ledger (84 movements, 68 expenses, 42 budget rows):

| State | Rows | Where they come from |
| --- | --- | --- |
| `over` | 9 | Transport 6, Entertainment 3 |
| `near` | 14 | Groceries 4, Transport 3, Health 2, Clothing 2, Entertainment 2, Utilities 1 |
| `under` | 45 | every other expense |
| `no_budget` | 16 | exactly the 16 income rows |

Groceries is *never* over in the demo data, which is why `expense + Groceries + over` returns
0 rows; that is a property of the dataset, not a broken rule, and case 13 keeps the four
states as the only states the screen can show.

## 3. The checklist: 19 cases, what each one proves

| # | Case (the exact name the runner prints) | What it proves | Measured on the demo data |
| --- | --- | --- | --- |
| 1 | an empty filter shows the whole ledger | the neutral state is not a filter | 84 of 84 rows |
| 2 | the type control keeps one direction | the two directions are disjoint and complete | 68 expense + 16 income = 84 |
| 3 | one category narrows to that category | nothing else survives the category rule | Groceries → 23 rows |
| 4 | one member narrows to what that member recorded | authorship is a real dimension | Dias Almasov → 30 rows |
| 5 | a tag narrows to rows carrying it | the bridge table is readable through the filter | #weekly shopping → 23 rows |
| 6 | a period window keeps its dates and drops the rest | date bounds are inclusive on both ends | October → 16 rows |
| 7 | the amount range works in both directions | min and max split the ledger exactly | ≥ 30 000 → 37, ≤ 29 999.99 → 47, sum 84 |
| 8 | the text box searches description, category, account, author and tag | one box reaches five entities | "taxi" → 1, "magnit" → 2, a member name → its rows |
| 9 | search and the global box agree | the header box and the filter cannot disagree | same count for the same word |
| 10 | combining rules narrows, never widens | rules are AND-ed | expense + Groceries → 23 (≤ 68) |
| 11 | the result stays sorted newest first | filtering cannot reorder the ledger | descending by date |
| 12 | the limit boundary states are the four the screen shows | the boundaries 80 % and 100 % land in the right bucket | `NEAR_LIMIT` = 0.8 |
| 13 | the budget filter keeps its own state | the counter above the chips equals the filtered rows | 9 / 14 / 45 / 16 |
| 14 | income is never blamed for an overspend | money in has no limit | income → `no_budget` |
| 15 | the chips name every active rule | the user always sees why the list is short | 4 rules → 4 chips, empty filter → 0 chips |
| 16 | a filter survives being saved and restored | the state is serialisable, all ten fields come back | same row count after a round trip |
| 17 | presets are stored by name and replace an older one | saving "Taxi only" twice updates instead of duplicating | 1 preset after two saves, latest state kept |
| 18 | the five starting presets resolve on the demo data | a preset that matches nothing is not shipped | Over budget 9, Big spendings 33, Groceries 23, Money in 16, Tagged weekly 23 |
| 19 | the selectors module and the filter agree on the base rules | the new engine does not fork the old totals | 23 rows both ways |

Cases 17 and 18 run against `localStorage` semantics: `loadPresets()` starts empty in a fresh
runner, `savePreset()` compares names case-insensitively and keeps the newest state, the list
is capped at eight presets. Presets resolve ids through the live database (`starterPresets`)
rather than hardcoding them, because the offline demo uses readable ids and PostgreSQL uses
uuids — a preset carrying a wrong id would look like a broken filter.

## 4. What to click during the defence

1. Transactions tab → the filter bar: set Type = Expense, Budget state = Over the limit. The
   list drops from 68 to 9 rows, four chips appear above it, and the counts next to each
   budget state are visible.
2. Type `taxi` into the Words box — one row. Type it into the header search box instead: the
   overlay highlights the same single movement (case 9).
3. Click a preset, e.g. *Big spendings* (33 rows), then change the amount range and press
   *Save as preset* with the name `Big spendings` — the preset updates in place, it does not
   duplicate (case 17).
4. Budgets tab → the same budget-state select plus a category search box; filtering the table
   does not change the totals above it, because totals are always computed over the full
   period and only the rows are narrowed.
5. Reports tab → the period and the budget state run through `applyFilters` as well, so a
   report and a filtered list can never show two different numbers for the same month.
6. Switch the interface to Russian and Kazakh: every label of the filter bar is in all three
   dictionaries (197 keys each, verified by a key-set comparison).

## 5. Honest limits

The text box is a substring match, so a word can cross a name boundary: searching `dias`
returns 49 rows because it matches both Dias Almasov (30) and the patronymic inside
Madina Diaskyzy (19). That is the documented behaviour of a substring search and the case 8
assertion is written on purpose against descriptions, not against names. Amount range uses the
number the household sees, in the family currency; there is no exchange-rate conversion inside
the filter. `budgetStateOf` recomputes the month total per row, which is fine for a household
ledger of this size (84 rows measured in milliseconds) and would be replaced by a precomputed
map if the ledger grew past a few thousand movements.
