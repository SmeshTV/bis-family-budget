# My contribution - 24B031671 (Baidildanov Almansur)

Role: application and development - one-line entry and smart hints.

## What I own in this repository

- The one-line parser: src/oneLine.ts - one sentence becomes one movement
  (date, amount, category, account, note), three written date forms, thousands
  words, direction from the category when the line gives no sign; an
  unfinished line is reported as unfinished, nothing is invented.
- Smart hints: src/hints.ts - suggestions from this family's own history,
  the two-row evidence rule with a clear winner, the usual-amount hint, and
  the most-used-category hint added in the end-term batch; a hint changes the
  draft only after an explicit button press.
- Tests: tests/one_line.ts (22 cases) and tests/smart_hints.ts (13 cases).

## Evidence from real runs (02.12.2026)

12.11 4200 продукты каспи weekly shopping parses to 2026-11-12, expense
4,200, Groceries, Cash wallet with the note preserved; history offers Kaspi
Gold from 3 supporting rows; an unknown merchant line offers
Groceries · most-used category (25) in the browser.

Live: https://kbtu-family-budget.netlify.app - Transactions, "One line per
movement" panel.
