# My contribution - 24B031935 (Arman Nurmakhanbetov)

Role: data and database, deployment, personal statistics, activity tracking.

## What I own in this repository

- Registration rules so a family can actually register: `src/register.ts`,
  `tests/registration_checks.ts` (27 cases) - live tick list, invite codes,
  one-owner rule, mirrored by `register_family()` and `join_family()` in
  `supabase/schema.sql`.
- Personal status and statistics for one member in one month:
  `src/personalStats.ts`, `tests/personal_stats.ts` (8 cases), the card on the
  Dashboard with the income/expense split and the monthly category bars.
- Activity tracking and the retention warning: `src/activity.ts`,
  `tests/activity.ts` (8 cases), the Member activity card in the Admin panel
  and the idle notice on the Dashboard. Removal is guarded: explicit
  confirmation, 90 quiet days, never the owner.
- Deployment: Netlify https://kbtu-family-budget.netlify.app
  (deploy `6b0fe6c98b52c2d4f47edba9`), InfinityFree
  https://family-budget.infinityfreeapp.com, Supabase project
  `kbtu-family-budget` with schema, seed and migrations applied; the live
  suite `tests/rls_live.ts` (20 checks) runs against that real database.
- End-term engineering artifacts: README structure, `.env.example`,
  `seed/` export (`npm run export:seed`), `AI_USAGE.md`, `docs/endterm/`.

## Evidence from real runs (02.12.2026)

```
npm test           245 passed, 0 failed
npm run test:live  265 passed, 0 failed
npm run lint       0 errors, 8 warnings
npm run build      438.80 kB JS (134.42 kB gzip), 17.12 kB CSS (4.28 kB gzip)
```
