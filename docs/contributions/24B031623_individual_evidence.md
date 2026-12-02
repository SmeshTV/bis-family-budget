# My contribution - 24B031623 (Aiganym Alikhan)

Role: gamification of the household habit.

## What I own in this repository

- The whole gamification layer: src/gamify.ts - points recomputed from
  movements (nothing is stored), a 10-movements-per-day cap, streak
  multipliers, badges that explain their own rule in three languages, the
  leaderboard, the family savings goal and the copyable period summary
  (shareSummary).
- The badge-progress animation shipped in the end-term batch: .badge-fill
  in src/index.css fills each badge bar on mount and respects
  prefers-reduced-motion.
- Tests: tests/gamification.ts, 25 passing cases.

## Evidence from real runs (02.12.2026)

Demo 2026-11 leaderboard: Aigerim 246 points (35 movements, 4 of 7 badges),
Dias 235, Madina 214; the viewer is not on the board; seven kept budgets give
175 discipline points to each member. Numbers reproducible with
npm run docs:stats and npm test.

Live: https://kbtu-family-budget.netlify.app - Dashboard, score card and
leaderboard under the gamification headings.
