# AI_USAGE.md

## Which AI tools we used

**Qoder** (agentic coding assistant, desktop). It was the assistant working
inside the repository across the whole term: Tasks 09 through the end-term.

No other AI tool produced project code. Speech-to-text, translation sites and
similar helpers were not part of the build.

## What the AI did

- Wrote and refactored the application code: the offline store, the family
  scope selector, the role permission matrix, the bank statement reader
  (CSV and hand-written OOXML XLSX parser over fflate), the one-line parser,
  smart hints, category memory, gamification scoring, personal statistics,
  the overspend warning, the activity/retention clock and the password
  recovery client.
- Wrote the Supabase schema: 9 tables, 18 row level security policies,
  the family-scope triggers and the `register_family`, `join_family`,
  `invite_family` and `import_movements` functions.
- Wrote the test runner suites (245 offline cases) and the reproducible
  numbers script (`npm run docs:stats`) used in every weekly document.
- Prepared the deployment batches (Netlify, InfinityFree) and the weekly
  write-ups, all from real run output rather than typed numbers.

## What we checked or changed afterwards

- Every claim in the documents is backed by a run of `npm test`,
  `npm run test:live`, `npm run lint`, `npm run build` or the browser demo;
  the printed counts come from `npm run docs:stats`.
- Each team member reviews the section about their own feature before it is
  handed in, and the code pieces quoted in the individual reports are read
  together line by line.
- Live security checks run against the real PostgreSQL project: anonymous
  reads return zero rows, cross-family writes are refused, the invite lookup
  never leaks emails or money.
- The AI cannot commit as a person: every commit in this repository is made
  from a team member's own GitHub account, and history attributes the work to
  people, not to the assistant.
- Secrets: the database password, the `service_role` key and the dashboard
  session were never passed through the chat and are not in this repository;
  only the public URL and anon key live in the local `.env.local`, which
  `.gitignore` keeps out.

The assistant's suggestions were not accepted blindly: several of them were
rejected or corrected during the term (test fixtures that did not match real
bank output, wording that over-promised features, a probe-account purge that
had to stay unconfirmed). The history of those corrections lives in the
session logs and the weekly `docs/Task*_each_member_did_EN_RU.md` files.
