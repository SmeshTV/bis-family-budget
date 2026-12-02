# Competitor analysis

Four household budget tools a Kazakh family would realistically consider, and
where Team 4's system differs. Compared on the four demo components the course
grades (5+ functions, multi-language, search, admin panel) plus the family and
security angle that is our focus.

| Product | What it does well | Where it falls short for a KZ family | What our system does instead |
| --- | --- | --- | --- |
| **CoinKeeper** | Very fast one-tap entry, strong mobile UX, multi-currency, widgets. | Personal-first, weak true multi-member roles; English-centric; subscription; data in vendor cloud. | Four explicit roles (owner/admin/member/viewer) with a permission matrix; three built-in languages; the whole ledger can live only on your device. |
| **Family Wall** | Purpose-built family sharing, shared list, simple charts, child accounts. | Limited reporting and no per-member monthly stats; no bank-statement import; no overspend warning before the row; Russian/Kazakh support thin. | Reports plus personal status/statistics for one member in one month; XLSX/CSV bank import; overspend warning at the entry form and in the import preview. |
| **1Money** | Clean balance and transaction recording, budget goals, cloud sync. | Single-user mindset, no bank-statement parser, no gamification, no three-language admin, minimal cross-family isolation. | Gamification layer (points, streaks, badges, leaderboard, family goal) plus a cross-family row level security design proven by 20 live checks. |
| **Zamma / Finogram** | Nice budgets and recurring rules, Kazakh-market aware. | Personal budgeting, not a shared household with roles; no invite-code joining, no retention/activity notice; search is basic. | Invite-code onboarding with a safe family card, forgotten-password recovery, member activity tracking with a retention warning, and cross-entity search over transactions, categories, members and tags. |

## What we deliberately learned from them

- One-line, almost zero-tap entry (CoinKeeper) became our `one line per movement` parser.
- Shared household visibility (Family Wall) became the family-scoped store and role matrix.
- Budget goal nudges (1Money) became the over-limit warning and the gamified discipline bonus.

## Our unique angle

A family, not a person. Every number is scoped to one household and one role,
the same rule is enforced in the interface, in the client store and in
PostgreSQL, and the system works with no network at all - which none of the
four guarantees for a classroom demo on campus Wi-Fi.
