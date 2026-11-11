# Family Budget Tracker · Team 4

KBTU INFT3107 "Basics of information systems", approved topic 8: *Track household
income and expenses*. One family records a money movement and the system turns it
into a balance, a budget position and a report, in three languages, with four roles.

## Run it

```bash
npm install
npm run dev          # http://localhost:5173
```

Live site: `https://kbtu-family-budget.netlify.app` (Supabase-backed, see Deploy status).

No sign-up and no network are needed: the app boots with a deterministic demo dataset
(seed 20261105) and stores every edit in `localStorage`. Pick any of the four demo
accounts on the login screen; the role controls what you are allowed to do.

## Run it without installing anything

`FamilyBudgetTracker_offline_demo.html` (root of this folder) is the built site packed
into one file. Double-click it. No npm, no server, no internet. This is the fallback the
Task 10 rules ask for: "prepare offline data in case the network fails".

Rebuild it after changing the app:

```bash
npm run build
node scripts/inline-demo.mjs FamilyBudgetTracker_offline_demo.html
```

## What is in the box

| Path | What it is |
| --- | --- |
| `src/App.tsx` | session, language and view routing |
| `src/store.tsx` | the context store, atomic mutations, `localStorage` persistence |
| `src/seed.ts` | the demo family: 4 members, 10 categories, 4 accounts, 84 transactions, 42 budget rows, 6 tags |
| `src/views.tsx` | dashboard, transactions, budgets, reports, admin panel, search overlay |
| `src/selectors.ts` | derived totals: balances, budget usage, category spending |
| `src/i18n.ts` | English, Russian, Kazakh dictionaries |
| `src/types.ts` | domain types plus the `PERMISSIONS` role matrix |
| `src/remote.ts` | Supabase Auth sign-in, the PostgREST read path and the write outbox |
| `supabase/schema.sql` | 9 tables, 18 row-level-security policies, 5 functions, 2 triggers, 2 views |
| `supabase/seed.sql` | the same demo data as SQL, produced by `scripts/export-sql.mjs` |
| `docs/` | Task 09 and Task 10 deliverables, per-member defence briefs, diagrams |

## Functionality demonstrated at the defence

Authentication with four roles, add and edit income and expense, budget limits with
over-spend warnings, reports, cross-entity search, admin panel with CRUD, three-language
UI, an offline-first store, and a documented Postgres schema that mirrors the same rules
in row-level security.

## Deploy status

Both halves are live and were verified against the running services, not only against the
local machine:

- **Netlify** - `https://kbtu-family-budget.netlify.app`, serving the production `dist`
  build with the Supabase keys baked in at build time.
- **Supabase** - project `kbtu-family-budget` (`bczpcuwphnpxragwpgga`, eu-central-1).
  `supabase/schema.sql` and `supabase/seed.sql` are applied to the real PostgreSQL
  instance, so the cloud holds the same data as the offline demo: 1 family, 4 members,
  4 preference rows, 10 categories, 4 accounts, 6 tags, 84 transactions, 65 tag links and
  42 budget rows, with the accounts reconciled to 84 000 / 412 500 / 1 250 000 / 6 200 KZT.
- **Row level security** - 18 policies are active. Reading with the anon key alone returns
  zero rows; reading after a sign-in returns the household's rows. Verified live: owner and
  admin reads return 84 transactions, a viewer posting a transaction is refused with HTTP
  403 (`42501: new row violates row-level security policy`), and a member's tag insert
  written from the running app landed in PostgreSQL and was read back.

The keys used by the browser build are the public `anon` key plus the project URL, kept in
`.env.local` (git-ignored, never committed). The database password, the `service_role` key
and the dashboard session were handled inside the authenticated browser tab only.

To repeat the deployment from a clean machine: create the project, run `schema.sql` then
`seed.sql` in the SQL editor, create the four auth users in Authentication (e-mail and
password below), then rebuild with `.env.local` present and `npx netlify deploy --prod
--dir=dist --no-build`.

## Demo logins for the cloud project

These four accounts exist only in the class demo project and protect no real data. The
same password is used by all four so the family can sign in during the defence.

| Member | E-mail | Role | Password |
| --- | --- | --- | --- |
| Aigerim Serikkyzy | `aigerim@family.kz` | owner | `family2026` |
| Dias Almasov | `dias@family.kz` | admin | `family2026` |
| Madina Diaskyzy | `madina@family.kz` | member | `family2026` |
| Bekzat Serikuly | `bekzat@family.kz` | viewer | `family2026` |

Sign in on Admin panel -> Data source. The token is kept in `localStorage` under
`fbt.auth.v1`, so the browser reconnects on the next opening until the token expires.
The app is offline-first regardless: if the network or the project is unavailable, it
stays on the dataset stored in the browser and only the status badge changes.
