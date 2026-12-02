# End-term report content (to paste into the Teams DOCX templates)

This file holds the text for the two attached templates. Fill the template,
then save as PDF with the names below.

- Group report: `Thu-(8-11)_Team4_FamilyBudgetTracker_GroupReport.pdf`
- Individual report: `<student-id>_<surname>_<name>_Individual.pdf`
  (e.g. `24B031935_Nurmakhanbetov_Arman_Individual.pdf`)

Verified numbers (02.12.2026): `npm test` 245/245, `npm run test:live` 265/265,
`npm run lint` 0 errors / 8 warnings, build 438.80 kB JS (134.42 kB gzip) +
17.12 kB CSS (4.28 kB gzip). Live site https://kbtu-family-budget.netlify.app
(deploy `6b0fe6c98b52c2d4f47edba9`). Repo https://github.com/SmeshTV/bis-family-budget
(public).

---

## GROUP REPORT

### 1. Aim and objectives
Use `docs/endterm/01-aim-and-objectives.md`.

### 2. Competitor analysis
Use `docs/endterm/02-competitor-analysis.md` (CoinKeeper, Family Wall, 1Money,
Finogram/Zamma; our family+roles+offline angle).

### 3. SWOT
Use `docs/endterm/03-swot.md`.

### 4. Use-case diagram
Image `docs/img/use_cases.png`; narrative in `docs/endterm/04-use-case-diagram.md`
(4 nested role actors, 13 use cases, PostgreSQL + Supabase Auth external actors).

### 5. ER diagram
Image `docs/img/erd.png`; narrative in `docs/endterm/05-er-diagram.md`
(9 entities, transaction_tags bridge, cardinalities, DB-enforced rules).

### 6. The 4 demo components (system progress)
- 5+ functions: record/edit/delete, budgets + overspend warning, reports,
  bank import, search, gamification, personal statistics, activity/retention,
  registration/joining, password recovery.
- Multi-language: English / Russian / Kazakh on every screen.
- Search: cross-entity (transactions, categories, members, tags).
- Admin panel: role-based CRUD, permission matrix, invite code, activity.
All four work and are shown; see README "Status of the 4 demo components".

### 7. Engineering quality
- README run steps and structure: top of README.md.
- Clean structure, no secrets, seed data, `.env.example`: verified with
  `git grep` for tokens/passwords (none); `.env.local` is git-ignored;
  `seed/demo-data.json` + `supabase/seed.sql`; `.env.example` present.
- `AI_USAGE.md`: Qoder used for code/SQL/tests/docs; every number from a real
  run; commits from human accounts; secrets never entered the repo.

---

## INDIVIDUAL REPORTS (role + evidence, two code pieces, AI use)

### 24B031623 Alikhan - gamification
- Role: gamification of the household habit.
- Evidence: `tests/gamification.ts` 25 cases; leaderboard Aigerim 246 / Dias
  235 / Madina 214; this batch added the badge-progress animation.
- Code pieces: `src/gamify.ts` `totalPoints`/`streakOn` (recomputed, not stored);
  `.badge-fill` animation in `src/index.css`.
- AI: Qoder drafted the scoring module; checked against the demo ledger.

### 24B031671 Almansur - one-line entry + smart hints
- Role: one movement as one line, then smart hints.
- Evidence: `tests/one_line.ts` 22 cases, `tests/smart_hints.ts` 13 cases; this
  batch closed the most-used-category hint (browser: `Groceries · most-used
  category (25)`).
- Code pieces: `src/oneLine.ts` `parseOneLine`; `src/hints.ts` `frequent_category`
  branch with the two-row + clear-winner rule.
- AI: Qoder wrote the parser/hint layer; the tie and evidence rules were tested.

### 24B031816 Ikmat - statements, shops, overspend warning
- Role: bank import (CSV/XLSX), shop lists, category memory, overspend warning.
- Evidence: `tests/xlsx_statements.ts`, `tests/shops.ts`, `tests/category_memory.ts`
  (8), `tests/overspend.ts` (8); browser chip `KZT 588,200 / KZT 160,000 · over
  by KZT 428,200`.
- Code pieces: `src/xlsx.ts` `statementFileKind` (bytes decide, not extension);
  `src/overspend.ts` `overspendWarning` (excludes the edited row, strict >).
- AI: Qoder built the OOXML reader; validated against real Kaspi/Halyk files.

### 24B031594 Azamat - family security + onboarding + passwords
- Role: cross-family protection, invite joining, registration, forgotten password.
- Evidence: `supabase/schema.sql` 18 RLS policies; `tests/rls_live.ts` 20 live
  checks green incl. `invite_family`; `tests/password_flow.ts` 7 cases; browser
  recovery request returns the neutral sentence.
- Code pieces: `src/access.ts` `canActInFamily`; `src/remote.ts`
  `parseRecoveryLink` + `requestPasswordRecovery`.
- AI: Qoder drafted SQL and the GoTrue client; the no-leak wording was reviewed.

### 24B031935 Arman - registration checks, deployment, statistics, activity
- Role: registration rules, deployment, personal statistics, activity/retention.
- Evidence: `tests/registration_checks.ts`; `tests/personal_stats.ts` (8);
  `tests/activity.ts` (8); Netlify deploy `6b0fe6c98b52c2d4f47edba9` live;
  demo code F0008 resolves to Serik family / 4 members / owner.
- Code pieces: `src/personalStats.ts` `memberStatistics` (one member, one month,
  own family, createdBy); `src/activity.ts` `memberActivity` + `retentionDue`.
- AI: Qoder ran the deploy and wrote the modules; every count from `docs:stats`.
