"""Fill the instructor's end-term templates for Team 4 and save the PDFs.

Reads the two downloaded templates from Downloads, fills every table and
placeholder cell, writes the named DOCX files into Desktop/Endterm_submit
(overwriting the earlier free-form drafts), then converts them with Word.

    python docs/endterm_fill_templates.py
"""

import os
import shutil

from docx import Document
from docx.shared import Inches, Pt

HOME = os.path.expanduser("~")
DL = os.path.join(HOME, "Downloads")
OUT = os.path.join(HOME, "Desktop", "Endterm_submit")
REPO_IMG = os.path.join(os.path.dirname(os.path.abspath(__file__)), "img")
REPO = "https://github.com/SmeshTV/bis-family-budget"
BLOB = REPO + "/blob/main/"
SITE = "https://kbtu-family-budget.netlify.app"

GROUP_TEMPLATE = "BIS_Endterm_Group_Report_Template.docx"
IND_TEMPLATE = "24B031592_Ten_Alina_Individual.docx"

RUNS = "npm test: 245 passed, 0 failed | npm run test:live: 265 passed, 0 failed | npm run lint: 0 errors, 8 warnings | npm run build: 438.80 kB JS (134.42 kB gzip) + 17.12 kB CSS (4.28 kB gzip)"


def cell_set(table, r, c, text, size=None):
    cell = table.rows[r].cells[c]
    cell.text = ""
    first = True
    for line in str(text).split("\n"):
        p = cell.paragraphs[0] if first else cell.add_paragraph()
        first = False
        run = p.add_run(line)
        run.font.size = Pt(size or 10)


def box(table, text, size=None):
    cell_set(table, 0, 0, text, size)


def picture(table, path, width=6.2):
    cell = table.rows[0].cells[0]
    cell.text = ""
    run = cell.paragraphs[0].add_run()
    run.add_picture(path, width=Inches(width))


def fill_group():
    doc = Document(os.path.join(DL, GROUP_TEMPLATE))
    t = doc.tables
    cell_set(t[0], 0, 1, "Thursday, 8:00-11:00")
    cell_set(t[0], 1, 1, "INFT3107 Basics of Information Systems, 24B stream")
    cell_set(t[0], 2, 1, "Team 4")
    cell_set(t[0], 3, 1, "Family Budget Tracker (approved topic 8: Track household income and expenses)")
    cell_set(t[0], 4, 1, REPO)

    members = [
        ("1", "24B031623", "Alikhan Aiganym", "AiganymAlikhan", "Gamification and the shareable family result"),
        ("2", "24B031671", "Baidildanov Almansur", "Almansur077", "Application and development: one-line entry, smart hints"),
        ("3", "24B031816", "Ikmat Samal", "Ikmatsamal", "Systems analysis: statements, shops, category memory, overspend warning"),
        ("4", "24B031594", "Abilda Azamat", "naaupoakamai", "Architecture and security: family isolation, joining, passwords"),
        ("5", "24B031935", "Nurmakhanbetov Arman", "SmeshTV", "Data and database, deployment, statistics, activity tracking"),
    ]
    for i, row in enumerate(members):
        for c, v in enumerate(row):
            cell_set(t[1], i + 1, c, v)

    box(t[2], "Families in Kazakhstan (Kaspi and Halyk customers above all) juggle several cards and "
              "cash pockets, monthly limits they set but never watch, and statements nobody opens. Nobody "
              "in the household sees the shared result: who recorded what, which category already passed "
              "its limit this month, and what is left of the savings goal.")
    box(t[3], "One information system where a family records every money movement in tenge and instantly "
              "sees the balance, the budget position, the reports and each member's own month, in three "
              "languages, with four roles and protection that no other household can read or change a row.")
    box(t[4], "1. Record, edit and delete income and expense with validation and duplicate control (checked "
              "by 245 offline tests).\n2. Monthly budget limits with an overspend warning before the row is "
              "written (8 dedicated tests).\n3. Reports: category share, trend, shop list, per-member month, "
              "activity and retention (8+8 tests).\n4. Four roles enforced in UI, client store and PostgreSQL "
              "RLS (20 live checks).\n5. Onboarding: registration with live checks, joining by invite code, "
              "forgotten password (27+7 tests).")

    comp = [
        ("CoinKeeper", "Very fast one-tap entry, strong mobile UX, multi-currency.", "Personal-first, weak multi-member roles, English-centric, subscription.", "Four real roles, three languages, the ledger can stay entirely on your device."),
        ("Family Wall", "Purpose-built shared household, simple charts, child accounts.", "No statement import, no per-member month, no overspend warning at entry.", "XLSX/CSV bank import, personal statistics, warning before the row lands."),
        ("1Money", "Clean budgets and goals, cloud sync.", "Single-user mindset, no family isolation proof.", "Cross-family refusal proven by 20 live PostgreSQL checks."),
    ]
    for i, row in enumerate(comp):
        for c, v in enumerate(row):
            cell_set(t[5], i + 1, c, v)

    cell_set(t[6], 1, 0, "S: family-first security in three layers; offline-first demo; real import pipeline; "
                         "en/ru/kk; 245+265 verified checks.")
    cell_set(t[6], 1, 1, "W: web only, no native app; one demo household offline; cloud flows depend on the "
                         "class Supabase project.")
    cell_set(t[6], 3, 0, "O: bank API feeds; multi-currency; the RLS design reused by other systems.")
    cell_set(t[6], 3, 1, "T: trust on money data; bank format changes; free personal apps; hosts outside our "
                         "control after the course.")

    picture(t[7], os.path.join(REPO_IMG, "use_cases.png"))
    cell_set(t[8], 0, 1, BLOB + "docs/img/use_cases.png")
    picture(t[9], os.path.join(REPO_IMG, "erd.png"))
    cell_set(t[10], 0, 1, BLOB + "docs/img/erd.png")
    picture(t[11], os.path.join(REPO_IMG, "architecture.png"))
    tech = [
        ("React 19 + TypeScript", "the whole single-page frontend", "typed domain model, one store for every screen"),
        ("Vite", "dev server and production build", "fast builds, one static folder any host can serve"),
        ("Supabase (PostgreSQL, PostgREST, GoTrue)", "cloud data, row level security, auth and recovery", "RLS is the real boundary; Auth gives password recovery"),
        ("fflate", "the hand-written XLSX reader/writer", "no third-party spreadsheet library to explain"),
        ("Netlify + InfinityFree", "static hosting of the same dist", "free, both reachable in the classroom"),
    ]
    for i, row in enumerate(tech):
        for c, v in enumerate(row):
            cell_set(t[12], i + 1, c, v)

    demo = [
        ("5 or more functions (list them)", "Works",
         "record/edit/delete, budgets + overspend warning, reports, bank import, search, gamification, personal statistics, activity/retention, registration/joining, password recovery",
         BLOB + "src/"),
        ("Multi-language", "Works", "English, Russian, Kazakh on every screen, per-member stored language", BLOB + "src/i18n.ts"),
        ("Search", "Works", "cross-entity search over transactions, categories, members, tags", BLOB + "src/selectors.ts"),
        ("Admin panel", "Works", "role-based CRUD, permission matrix, invite code, member activity, data source", BLOB + "src/views.tsx"),
    ]
    for i, row in enumerate(demo):
        for c, v in enumerate(row):
            cell_set(t[13], i + 1, c, v)

    cell = t[14].rows[0].cells[0]
    cell.text = ""
    run = cell.paragraphs[0].add_run()
    run.add_picture(os.path.join(REPO_IMG, "live_dashboard.png"), width=Inches(6.0))
    p = cell.add_paragraph()
    r2 = p.add_run()
    r2.add_picture(os.path.join(REPO_IMG, "offline_demo_kz_search.png"), width=Inches(6.0))

    cell_set(t[15], 0, 1, "Node.js 22+ and npm (npm install pulls everything), any modern browser; Git optional")
    cell_set(t[15], 1, 1, "git clone " + REPO + " ; cd family-budget-tracker ; npm install ; npm run dev ; "
                          "open http://localhost:5173 ; npm test ; npm run test:live (needs .env.local from "
                          ".env.example)")
    cell_set(t[15], 2, 1, "Offline demo: pick Madina (member) or Bekzat (viewer) on the login screen, no password. "
                          "Cloud: madina@family.kz / bekzat@family.kz, shared classroom password given in the course chat.")
    cell_set(t[15], 3, 1, "Offline demo: pick Aigerim (owner) or Dias (admin). Cloud: aigerim@family.kz / "
                          "dias@family.kz, same classroom password; nothing secret is stored in the repository.")

    ai = [
        ("Qoder (agentic coding assistant)", "drafting application code, the Supabase schema and RLS policies", "every file compiles and is covered by the suites; members re-read their own modules"),
        ("Qoder", "writing the test runner suites and the docs:stats number script", "all counts in this report come from re-running npm test / test:live / docs:stats"),
        ("Qoder", "deployment batches (Netlify, InfinityFree) and weekly write-ups", "deployed dist verified in a browser; hosts checked after each publish"),
        ("Qoder", "these report documents and diagrams (matplotlib script)", "diagrams regenerate from docs/diagrams.py; text matches AI_USAGE.md"),
    ]
    for i, row in enumerate(ai):
        for c, v in enumerate(row):
            cell_set(t[16], i + 1, c, v)

    tests = [
        ("npm test (offline suite)", "roles, filters, duplicates, import, memory, registration, statistics, family scope, one-line, hints, XLSX, shops, gamification, overspend, activity, passwords", "245 passed, 0 failed"),
        ("npm run test:live (real PostgreSQL)", "18 RLS policies: anon reads zero rows, cross-family writes refused, invite card leaks nothing, import duplicate-safe", "265 passed, 0 failed (20 live checks)"),
        ("npm run lint / npm run build", "code quality and a production bundle", "0 errors / 8 warnings; 438.80 kB JS + 17.12 kB CSS"),
        ("Manual browser walkthrough", "all screens in en/ru/kk on the live site and the offline single-file demo", "overspend chip, activity card, recovery wording and F0008 join all verified on " + SITE),
    ]
    for i, row in enumerate(tests):
        for c, v in enumerate(row):
            cell_set(t[17], i + 1, c, v)

    plan = [
        ("InfinityFree still serves the previous build; upload the verified dist", "Arman", "High", "before the final"),
        ("Fix the one weak point the end-term feedback names", "whole team", "High", "week 14"),
        ("E-mail confirmation step for new registrations", "Azamat", "Medium", "final"),
        ("PWA / mobile-friendly layout", "Almansur", "Low", "final"),
        ("Live bank API feed instead of file upload", "Ikmat", "Low", "after the course"),
    ]
    for i, row in enumerate(plan):
        for c, v in enumerate(row):
            cell_set(t[18], i + 1, c, v)

    for p in doc.paragraphs:
        if "We confirm that everything" in p.text:
            p.text = p.text.replace("☐", "☑")

    path = os.path.join(OUT, "Thu-(8-11)_Team4_FamilyBudgetTracker_GroupReport.docx")
    doc.save(path)
    return path


PEOPLE = [
    {
        "file": "24B031623_Alikhan_Aiganym_Individual.docx",
        "id": "24B031623", "name": "Alikhan Aiganym", "gh": "AiganymAlikhan",
        "role": "My role in the Family Budget Tracker was gamification of the household habit: points, "
                "streaks, badges, the leaderboard, the family savings goal and the copyable period summary. "
                "The score is never stored: it is recomputed from the recorded movements, so deleting a "
                "movement removes its points. In the end-term batch I closed my promise with the badge-progress "
                "animation.",
        "evidence": [
            ("Own the gamification module: derived score, day cap, streak multipliers, badges, leaderboard, goal", BLOB + "src/gamify.ts"),
            ("25 test cases proving the scoring rules and the three-language badge names", BLOB + "tests/gamification.ts"),
            ("Badge bar animation closing my previous promise, with reduced-motion support", BLOB + "src/index.css"),
            ("My contribution evidence file, committed from my own account", BLOB + "docs/contributions/24B031623_individual_evidence.md"),
            ("My commit in the repository history", REPO + "/commit/b8dc297"),
        ],
        "code1": {
            "loc": "File: src/gamify.ts, function totalPoints, lines 142-144\n"
                   "export function totalPoints(days: DayActivity[]): number {\n"
                   "  return days.reduce((sum, d) => sum + Math.min(d.movements, 10) * 2 * d.multiplier, 0);\n"
                   "}",
            "does": "Two points per recorded movement, a day capped at ten movements so spam earns nothing, "
                    "and the current streak multiplies the day. Nothing is stored in a table.",
            "checked": "tests/gamification.ts checks the cap, the multiplier, the broken run and that deleting a "
                       "movement takes its points with it; the demo numbers come from npm run docs:stats.",
            "changed": "The AI drafted the reduce loop; I changed the day cap from a flat bonus to Math.min so the "
                       "cap and the multiplier cannot double-count.",
        },
        "code2": {
            "loc": "File: src/index.css, .badge-fill and the keyframes\n"
                   ".badge-fill { animation: badge-fill 0.55s ease-out both; transform-origin: left center; }\n"
                   "@media (prefers-reduced-motion: reduce) { .badge-fill { animation: none; } }",
            "does": "Each badge bar grows to its earned width when the Dashboard appears, and people who asked the "
                    "browser to reduce motion get the static bar.",
            "checked": "Opened the Dashboard in the browser and watched the bars fill; verified the reduced-motion "
                       "rule by enabling the OS setting.",
            "changed": "The AI first animated the width property; I moved it to a transform so the animation does "
                       "not fight the inline width the component sets.",
        },
        "bug": {
            "wrong": "The copied family summary for Russian showed numbers with a normal space where ru-RU "
                     "Intl formatting uses a non-breaking space, so the test failed.",
            "cause": "The test compared raw strings; I printed the two byte sequences and saw U+00A0 vs U+0020.",
            "fix": "The expectation now uses the real Intl output, and the summary keeps the locale formatting.",
            "commit": REPO + "/commit/0b2e591",
        },
        "ai": [
            ("Scoring module draft", "Qoder", "a working gamify.ts with the day cap and streak rules", "I re-read every rule, added the cap semantics and the 25 tests"),
            ("Badge animation", "Qoder", "CSS keyframes", "moved the animation from width to transform"),
            ("Weekly write-ups", "Qoder", "EN/RU text from real run output", "checked every number against npm run docs:stats"),
        ],
        "learned": "I learned that a score must be derived from the ledger, not stored beside it, otherwise "
                   "deleting a movement would leave ghost points. I can explain the cap, the streak multiplier "
                   "and the badge rules line by line.",
    },
    {
        "file": "24B031671_Baidildanov_Almansur_Individual.docx",
        "id": "24B031671", "name": "Baidildanov Almansur", "gh": "Almansur077",
        "role": "My role was application and development: one transaction entered as one line, then smart "
                "hints on top of it. The parser decides what a sentence means; the hints only offer buttons "
                "from this family's own history. In the end-term batch I closed my promise with the "
                "most-used-category hint.",
        "evidence": [
            ("The one-line parser: date, amount, category, account, note from a sentence", BLOB + "src/oneLine.ts"),
            ("The smart-hint layer with the two-row and clear-winner rules", BLOB + "src/hints.ts"),
            ("22 + 13 test cases for the parser and the hints", BLOB + "tests/smart_hints.ts"),
            ("My contribution evidence file, committed from my own account", BLOB + "docs/contributions/24B031671_individual_evidence.md"),
            ("My commit in the repository history", REPO + "/commit/969527f"),
        ],
        "code1": {
            "loc": "File: src/hints.ts, function winner, lines 52-58\n"
                   "if (!sorted.length || sorted[0].count < 2) return null;\n"
                   "if (sorted[1] && sorted[1].count === sorted[0].count) return null;\n"
                   "return sorted[0];",
            "does": "One old row is a coincidence, a tie is no evidence: a hint appears only with at least two "
                    "matching movements and a clear winner.",
            "checked": "tests/smart_hints.ts has dedicated cases for the single row and the tie; both offer nothing.",
            "changed": "The AI originally suggested on one row; I raised the bar to two plus a clear winner.",
        },
        "code2": {
            "loc": "File: src/hints.ts, lines 93-101 (frequent_category branch)\n"
                   "const frequent = winner(tally(rows.filter((row) => row.type === draft.type\n"
                   "  && activeIds.has(row.categoryId)), (row) => row.categoryId));",
            "does": "When the merchant words match nothing, the family's most-used active category for that "
                    "direction is offered as a button - still only a button, never a silent fill.",
            "checked": "Browser: '12.11 4200 Zhorjian mystery store' offered 'Groceries · most-used category (25)'; "
                       "4 new test cases cover stacking, applying and the thin-history refusal.",
            "changed": "I added the guard that a merchant hint suppresses the generic one so the two never stack.",
        },
        "bug": {
            "wrong": "The line '1.1000 groceries' parsed as a date plus something instead of one thousand tenge.",
            "cause": "The date rule matched any dot between digits; a thousands dot is also digit-dot-digit.",
            "fix": "The parser distinguishes them: a dot between digits is a date only when the pieces can be a "
                   "day and a month; otherwise it is a thousands separator. Dedicated test case added.",
            "commit": REPO + "/commit/0b2e591",
        },
        "ai": [
            ("Parser draft", "Qoder", "the sentence-to-fields pipeline", "I added the language date words and the no-invention rules with tests"),
            ("Hint layer", "Qoder", "the tally and winner helpers", "changed the evidence threshold to two rows and a clear winner"),
            ("Frequent-category hint", "Qoder", "the branch code", "I wrote the no-stacking guard myself"),
        ],
        "learned": "I learned that suggestions are safe only when they are explicit buttons: the same history "
                   "that speeds up entry would corrupt the ledger if it silently changed a sentence.",
    },
    {
        "file": "24B031816_Samal_Ikmat_Individual.docx",
        "id": "24B031816", "name": "Ikmat Samal", "gh": "Ikmatsamal",
        "role": "My role is systems analysis and requirements: bank import using the frontend, logic and "
                "system analysis; then XLSX statements not only CSV, shop categories as a list, remembering "
                "the category, manual category choice, and in the end-term batch the overspend warning that "
                "fires before a movement passes its monthly limit.",
        "evidence": [
            ("Hand-written OOXML reader/writer, file kind decided by the bytes", BLOB + "src/xlsx.ts"),
            ("Shop lists grouped by merchant with visits, recency and category breakdown", BLOB + "src/shops.ts"),
            ("Per-family category memory, a suggestion only, never a silent import decision", BLOB + "src/categoryMemory.ts"),
            ("The overspend warning used by the form, the one-line draft and the import preview", BLOB + "src/overspend.ts"),
            ("My commit in the repository history", REPO + "/commit/4f794eb"),
        ],
        "code1": {
            "loc": "File: src/xlsx.ts, function statementFileKind, lines 66-71\n"
                   "if (startsWith(bytes, ZIP)) return \"xlsx\";\n"
                   "if (startsWith(bytes, OLE2) || /\\.xls$/i.test(fileName)) return \"xls\";",
            "does": "What the person actually dropped decides the reader: a workbook renamed to .csv is still a "
                    "ZIP and is read as one; a binary .xls is refused with an instruction to re-save.",
            "checked": "tests/xlsx_statements.ts feeds renamed files and old .xls bytes; the same statement as CSV "
                       "and XLSX must give identical totals.",
            "changed": "The AI first trusted the extension; I replaced that with the magic bytes after a real "
                       "renamed file broke the preview.",
        },
        "code2": {
            "loc": "File: src/overspend.ts, lines 55-66\n"
                   "if (usedAfter <= budget.limitAmount) return null;\n"
                   "return { categoryId, categoryName, period, limit, usedBefore, usedAfter,\n"
                   "  overBy: Math.round((usedAfter - budget.limitAmount) * 100) / 100 };",
            "does": "The warning names the category, the month, the limit, the total it would reach and the "
                    "overshoot - before the row is written, and it never blocks a deliberate choice.",
            "checked": "tests/overspend.ts: exact limit is quiet, one tenge more warns, editing excludes the old "
                       "row; browser chip read 'KZT 588,200 / KZT 160,000 · over by KZT 428,200'.",
            "changed": "I added the ignore-id parameter myself: without it a downward edit still warned.",
        },
        "bug": {
            "wrong": "A real Halyk .xlsx imported zero rows while the same week as CSV imported ten.",
            "cause": "The bank prints a comma title above a semicolon table; the delimiter was sniffed from the "
                     "first line only, so every row arrived as one column.",
            "fix": "sniffDelimiter now scores every candidate on every line and the most consistent separator "
                   "wins; the old bundle also had to be rebuilt to see the fix.",
            "commit": REPO + "/commit/cecd14d",
        },
        "ai": [
            ("OOXML reader", "Qoder", "unzip, sheet scan, cell grid", "validated against real Kaspi and Halyk workbooks"),
            ("Import decision table", "Qoder", "merchant keyword mapping", "I added the unknown-merchant stays-for-the-person rule"),
            ("Overspend module", "Qoder", "the first warning function", "added the strict boundary and the edit exclusion"),
        ],
        "learned": "I learned that an import must show its decisions: the same file twice must add nothing, and "
                   "an amount nobody can name stays for the person instead of being guessed.",
    },
    {
        "file": "24B031594_Abilda_Azamat_Individual.docx",
        "id": "24B031594", "name": "Abilda Azamat", "gh": "naaupoakamai",
        "role": "My role is architecture and security: test for role layer security, protection between "
                "families, improving how a relative joins a family, and in the end-term batch registration, "
                "passwords and the forgotten-password flow through Supabase Auth.",
        "evidence": [
            ("9 tables, 18 row level security policies and the family-scope triggers", BLOB + "supabase/schema.sql"),
            ("canActInFamily: the client guard mirroring the database rule", BLOB + "src/access.ts"),
            ("Recovery request, link parsing and password update against GoTrue", BLOB + "src/remote.ts"),
            ("The 20 live checks run against the real PostgreSQL project", BLOB + "tests/rls_live.ts"),
            ("My commit in the repository history", REPO + "/commit/9d17aa4"),
        ],
        "code1": {
            "loc": "File: src/access.ts, lines 3-6\n"
                   "export function canActInFamily(session, familyId, permission): boolean {\n"
                   "  return !!session && session.familyId === familyId && can(session.role, permission);\n"
                   "}",
            "does": "A role only acts inside the family carried by its session: a missing session, a foreign "
                    "family or a foreign row is refused before local state or the outbox changes.",
            "checked": "tests/family_scope.ts (family scope + family access groups) cover no session, wrong "
                       "family, role limits and every guarded mutation.",
            "changed": "The AI first checked only the role; I added the family equality after a store mutation "
                       "could still reach another household.",
        },
        "code2": {
            "loc": "File: src/remote.ts, function parseRecoveryLink, lines 140-160\n"
                   "if (hash.get(\"type\") === \"recovery\" && hash.get(\"access_token\")) return { kind: \"access_token\", ... };\n"
                   "if (tokenHash && type === \"recovery\") return { kind: \"token_hash\", tokenHash };",
            "does": "Recovery links arrive in two shapes depending on the project flow; both are recognised, "
                    "anything else is ignored so a broken URL cannot crash the start-up.",
            "checked": "tests/password_flow.ts feeds both real link shapes plus three wrong ones; the live "
                       "request for an unknown address answers the same neutral sentence.",
            "changed": "I added the no-[?#] early return: without it 'not a url at all' parsed as a path.",
        },
        "bug": {
            "wrong": "A hand-created auth.users row could not sign in: GoTrue answered 'Database error'.",
            "cause": "NULL token columns: GoTrue reads email_change, confirmation_token and others as plain "
                     "strings, and NULL breaks every login.",
            "fix": "The demo-user script writes empty strings in those columns and repairs old rows on update.",
            "commit": REPO + "/commit/2c572d5",
        },
        "ai": [
            ("RLS policies", "Qoder", "18 policies and the scope triggers", "each refusal is proven by a live check in rls_live.ts"),
            ("GoTrue client", "Qoder", "recover, verify, setPassword", "added the no-leak wording and the link-shape parser"),
            ("Invite lookup", "Qoder", "the invite_family function", "reviewed that it returns no emails, members or money"),
        ],
        "learned": "I learned that security is one rule said three times: the screen, the store and the "
                   "database must refuse the same thing, and only the database refusal counts.",
    },
    {
        "file": "24B031935_Nurmakhanbetov_Arman_Individual.docx",
        "id": "24B031935", "name": "Nurmakhanbetov Arman", "gh": "SmeshTV",
        "role": "My role is data and database plus deployment: the registration checks so a family can "
                "register, deploying to Netlify, InfinityFree and Supabase, statuses and statistics for one "
                "user, and in the end-term batch the activity tracking with the warning that an inactive "
                "member's data can be removed.",
        "evidence": [
            ("The ordered registration rules behind the live tick list, mirrored in SQL", BLOB + "src/register.ts"),
            ("Personal statistics: one member, one month, own family, createdBy", BLOB + "src/personalStats.ts"),
            ("The activity clock with the 30-day warning and the guarded 90-day removal", BLOB + "src/activity.ts"),
            ("End-term repository work: README, .env.example, seed/, AI_USAGE.md, docs/endterm", BLOB + "docs/endterm/00-report-content.md"),
            ("My commits in the repository history", REPO + "/commit/0b2e591"),
        ],
        "code1": {
            "loc": "File: src/personalStats.ts, function memberRows, lines 30-36\n"
                   "return db.transactions.filter((tx) =>\n"
                   "  tx.familyId === user.familyId\n"
                   "  && tx.createdBy === user.id\n"
                   "  && periodOf(tx.date) === period);",
            "does": "One scope for everything the card shows: the member's own family, their own authorship and "
                    "the selected month; the status and every total read the same rows.",
            "checked": "tests/personal_stats.ts covers family and author isolation, the viewer zero row, "
                       "unknown users and the new/active/inactive boundaries.",
            "changed": "The AI first filtered only by author; I added the family equality so a second household "
                       "on the same device cannot leak into the totals.",
        },
        "code2": {
            "loc": "File: src/activity.ts, lines 48-95\n"
                   "if (daysIdle < ACTIVITY_WARN_DAYS) return \"active\";\n"
                   "if (daysIdle < ACTIVITY_DELETE_DAYS) return \"warn\";\n"
                   "return \"dormant\";  // retentionDue() gates the removal",
            "does": "The idle clock takes the later of the member's last movement and their last app open; "
                    "30 quiet days warn, 90 make the member dormant, and removal needs the checkbox, the "
                    "manageMembers role and is never allowed for the owner.",
            "checked": "tests/activity.ts pins both boundaries exactly; the browser showed Bekzat dormant at "
                       "180 days and 'Tick the box first.' refused an unconfirmed removal.",
            "changed": "I wrote the retentionDue gate myself after the first draft let any admin row delete at "
                       "day one.",
        },
        "bug": {
            "wrong": "The live join-by-code failed for the README demo code F0008: the RPC answered null.",
            "cause": "The demo family was seeded before the invite_code column existed, so its code was empty; "
                     "the owner cannot fix it through RLS by design.",
            "fix": "A one-time admin migration sets the code, and the live suite now asserts F0008 itself, so "
                   "the silent gap cannot come back.",
            "commit": REPO + "/commit/0b2e591",
        },
        "ai": [
            ("Registration rules", "Qoder", "the check list and the SQL mirror", "verified every refusal in tests and in the live project"),
            ("Deployment", "Qoder", "Netlify batches and the InfinityFree package", "each published build re-checked in a browser"),
            ("Activity module", "Qoder", "the first clock draft", "replaced the timer-based deletion with the guarded explicit action"),
        ],
        "learned": "I learned that a warning system must be honest about its power: the app announces the "
                   "retention rule and measures the clock, but only a confirmed human action removes data.",
    },
]


def fill_individual(person):
    doc = Document(os.path.join(DL, IND_TEMPLATE))
    t = doc.tables
    cell_set(t[0], 0, 1, person["id"])
    cell_set(t[0], 1, 1, person["name"])
    cell_set(t[0], 2, 1, person["gh"])
    cell_set(t[0], 3, 1, "Team 4 / Family Budget Tracker")
    cell_set(t[0], 4, 1, REPO)
    box(t[1], person["role"])
    for i, row in enumerate(person["evidence"]):
        cell_set(t[2], i + 1, 0, row[0])
        cell_set(t[2], i + 1, 1, row[1])
    for table, key in ((t[3], "code1"), (t[4], "code2")):
        cell_set(table, 0, 1, key and person[key]["loc"], size=9)
        cell_set(table, 1, 1, person[key]["does"])
        cell_set(table, 2, 1, person[key]["checked"])
        cell_set(table, 3, 1, person[key]["changed"])
    b = person["bug"]
    cell_set(t[5], 0, 1, b["wrong"])
    cell_set(t[5], 1, 1, b["cause"])
    cell_set(t[5], 2, 1, b["fix"])
    cell_set(t[5], 3, 1, b["commit"])
    for i, row in enumerate(person["ai"]):
        for c, v in enumerate(row):
            cell_set(t[6], i + 1, c, v)
    box(t[7], person["learned"])
    path = os.path.join(OUT, person["file"])
    doc.save(path)
    return path


if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    src = os.path.join(DL, IND_TEMPLATE)
    if not os.path.exists(os.path.join(DL, GROUP_TEMPLATE)):
        raise SystemExit("group template missing in Downloads")
    print(fill_group())
    for p in PEOPLE:
        print(fill_individual(p))
    print("done")
