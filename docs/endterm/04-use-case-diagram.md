# Use-case diagram

![Use-case diagram](../img/use_cases.png)

Four role actors, thirteen use cases, and two external systems. The roles are
nested: Viewer < Member < Admin < Owner, so every use case drawn on a weaker
actor is inherited by all stronger ones through the generalisation arrows on
the left.

## Actors

| Actor | Can | Cannot |
| --- | --- | --- |
| **Viewer** | read the dashboard, reports, personal statistics, search, switch language | record or change any money |
| **Member** | everything a viewer can, plus record income/expense (one line), edit/delete their own movements, get overspend warnings, import a statement | touch other members' rows or the family settings |
| **Admin** | everything a member can, plus set monthly limits, edit/delete any movement, manage members/categories/accounts/tags, track activity | export the household or act as the single owner |
| **Owner** | everything an admin can, plus register/join by invite code, recover or change the password, export the whole family data | (top of the ladder; exactly one per family) |

## External systems

- **PostgreSQL (Supabase)** - recording, importing and retiring data
  `<<include>>` writing the row under row level security.
- **Supabase Auth (GoTrue)** - invite-code joining, registration and
  password recovery/change `<<include>>` the auth provider.

## The use cases that carry the end-term grade

1. Sign in and pick a role - **admin panel + multi-language** demo component.
2. Switch interface language (en/ru/kk) - **multi-language**.
3. Search movements, categories, tags - **search**.
4. Read reports and personal statistics - one of the **5+ functions**.
5. Receive an overspend warning - Ikmat's new feature, fires before the row.
6. Record income or expense (one line) - Almansur's one-line entry.
7. Import a bank statement (CSV/XLSX) - the hand-written OOXML reader.
8. Track member activity, retire dormant data - Arman's retention clock.
9. Register or join a family by invite code - the safe family card.
10. Recover or change a password - GoTrue recovery flow.

The full set of thirteen, plus the role matrix behind them, is what the Admin
panel and the `tests/` suites demonstrate at the defence.
