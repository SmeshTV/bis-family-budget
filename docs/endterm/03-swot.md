# SWOT analysis

Project: Family Budget Tracker, Team 4, INFT3107 topic 8.

## Strengths

- **Family-first model.** Four roles and a permission matrix enforced in three
  places at once: the UI, the client store (`canActInFamily`) and PostgreSQL
  row level security (18 policies). A cross-family read or write is refused at
  the database, not just hidden.
- **Offline-first.** The entire defence runs from the deterministic demo dataset
  with no network; mutations queue in an outbox and flush when the cloud returns.
- **Real import pipeline.** Kaspi/Halyk/generic CSV and .xlsx statements, with
  a hand-written OOXML reader (no spreadsheet library), duplicate-safe commit,
  per-row category choice, and an overspend warning before the rows land.
- **Multi-language and search.** English, Russian, Kazakh across all screens;
  cross-entity search over transactions, categories, members and tags.
- **Verified, not asserted.** 245 offline cases plus 20 live checks against the
  real PostgreSQL project; every document number comes from `npm run docs:stats`.

## Weaknesses

- **Classroom scope.** One demo household in the offline set; the multi-family
  story is proven by live tests, not by two fully populated families on screen.
- **Web only.** No native mobile app; phone use is through the browser.
- **Cloud depends on the instructor's project.** The invite-lookup RPC and the
  demo invite code had to be re-applied in the shared Supabase project; a fresh
  clone needs the migrations run before the live joining flow works.
- **Gamification and hints are heuristic.** They count recorded movements; they
  do not pull live bank data on a schedule.

## Opportunities

- **Bank API integration.** Kaspi/Halyk open APIs could replace manual file
  upload with a live feed and automatic categorisation.
- **Currency and FX.** KZT today; multi-currency and remittance views are a
  natural next step for Kazakh families with foreign income.
- **Reusable module.** The family-scoped RLS design is a template other student
  teams (clinic, inventory) can copy.

## Threats

- **User trust on money data.** A security or privacy slip would end adoption;
  the whole role/RLS investment exists to blunt this.
- **Bank format changes.** Statement column names and layouts change without
  notice, so the parser and its fixtures need upkeep.
- **Free personal apps.** CoinKeeper/1Money are one tap away; our survival
  depends on the shared-family and admin-control features they lack.
- **Academic timebox.** Hosting (InfinityFree) and the shared Supabase project
  are outside our long-term control after the course ends.
