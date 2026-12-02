# My contribution - 24B031594 (Abilda Azamat)

Role: architecture and security - family boundaries, joining, passwords.

## What I own in this repository

- Cross-family protection: supabase/schema.sql - 9 tables, 18 row level
  security policies, family-scope triggers, one-owner-per-family as a
  database rule; src/access.ts - canActInFamily guards every store
  mutation before local state or the outbox change; familyDb narrows every
  table before any screen reads it.
- Joining by invite code: the anonymous read-only invite_family() RPC
  returns only a safe family card (never members, e-mails or money), and
  join_family() refuses a household without an owner.
- Forgotten password and password change (end-term batch): src/remote.ts -
  requestPasswordRecovery against GoTrue with wording that never reveals
  whether an address exists, parseRecoveryLink for both link shapes,
  setPassword to finish; the Admin panel "My password" card.
- Tests: tests/family_scope.ts (6), family access group (9),
  tests/password_flow.ts (7), and the 20 live checks in
  tests/rls_live.ts run against the real PostgreSQL.

## Evidence from real runs (02.12.2026)

npm run test:live - 265 passed, 0 failed, including anon reads returning
zero rows, cross-family writes refused and the invite lookup returning only
the card. In the browser F0008 finds Serik family (4 members, owner) and
F9999 creates nothing; a recovery request for an unknown address answers
the same neutral sentence as any other.

Live: https://kbtu-family-budget.netlify.app - login screen (code, recovery),
Admin panel (role matrix, members).
