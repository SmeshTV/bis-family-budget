# Aim and objectives

Course: INFT3107 Basics of Information Systems, Thursday 8:00-11:00.
Team 4, approved topic 8: *Track household income and expenses*.

## Aim

One information system where a family records every money movement in tenge
and instantly sees the consequence: the account balance, the position of each
monthly budget, the category picture, and each member's own month - in
English, Russian and Kazakh, protected so that no other household can read or
change a single row.

## Objectives

1. Model the domain as nine related tables (families, users, preferences,
   categories, accounts, tags, transactions, transaction_tags, budgets) with
   foreign keys that cannot cross a family boundary.
2. Implement recording, editing and deleting of income and expense with
   validation: amounts, dates, duplicate detection by movement fingerprint.
3. Implement monthly budget limits with usage percentages and an overspend
   warning that fires before a row is written, not after.
4. Implement reporting: category share, six-month trend, shop list, personal
   statistics and status for one member in one selected month.
5. Implement multi-language (en/ru/kk) and cross-entity search.
6. Implement an admin panel with role-based CRUD: owner, admin, member,
   viewer, enforced identically in the UI, in the store and in PostgreSQL
   row level security.
7. Support household onboarding: registration with live checks, joining by
   invite code, password recovery through the auth provider.
8. Work offline-first: the whole defence is possible with no network, from
   the deterministic demo dataset in localStorage, and queue writes in an
   outbox when the cloud reappears.
9. Import real bank statements (Kaspi, Halyk, generic CSV/XLSX) with
   per-row decisions, duplicate-safe commits and category memory.
10. Operate the system: public GitHub repository, Netlify and InfinityFree
    hosts, Supabase PostgreSQL project, 245 offline plus 20 live checks.
