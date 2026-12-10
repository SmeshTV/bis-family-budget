"""Generate the end-term submission documents for Team 4.

Produces, into the Desktop folder Endterm_submit:
  Thu-(8-11)_Team4_FamilyBudgetTracker_GroupReport.docx
  24B0316xx_<Surname>_<Name>_Individual.docx  (five files)

All numbers are the verified 02.12.2026 runs (245 offline, 265 live,
0 lint errors / 8 warnings, 438.80 kB JS + 17.12 kB CSS).

    python docs/endterm_reports.py
"""

import os

from docx import Document
from docx.shared import Pt, Inches

DESKTOP = os.path.join(os.path.expanduser("~"), "Desktop", "Endterm_submit")
os.makedirs(DESKTOP, exist_ok=True)
IMG = os.path.join(os.path.dirname(os.path.abspath(__file__)), "img")

COURSE = "INFT3107 Basics of Information Systems"
LECTURE = "Thursday, 8:00-11:00"
TEAM = "Team 4 - Family Budget Tracker (approved topic 8: Track household income and expenses)"
REPO = "https://github.com/SmeshTV/bis-family-budget"
SITE = "https://kbtu-family-budget.netlify.app"
DATE = "02.12.2026"


def new_doc():
    doc = Document()
    doc.styles["Normal"].font.name = "Calibri"
    doc.styles["Normal"].font.size = Pt(11)
    return doc


def head(doc, text, level=1):
    doc.add_heading(text, level=level)


def para(doc, text):
    doc.add_paragraph(text)


def code(doc, text):
    p = doc.add_paragraph()
    run = p.add_run(text)
    run.font.name = "Consolas"
    run.font.size = Pt(9)


def bullets(doc, lines):
    for line in lines:
        doc.add_paragraph(line, style="List Bullet")


RUNS = [
    "npm test: 245 passed, 0 failed",
    "npm run test:live: 265 passed, 0 failed against the real Supabase PostgreSQL",
    "npm run lint: 0 errors, 8 warnings",
    "npm run build: 438.80 kB JavaScript (134.42 kB gzipped), 17.12 kB CSS (4.28 kB gzipped)",
]

AI_TEXT = (
    "The team used one AI tool: Qoder, an agentic coding assistant. It drafted "
    "application code, the Supabase schema and the test suites, and prepared the "
    "documents from real run output. Every number quoted here comes from an actual "
    "run of npm test, npm run test:live, npm run lint, npm run build or npm run "
    "docs:stats, re-checked by the team. Each member reviewed the code attributed "
    "to them and can explain it. Secrets (database password, service_role key, "
    "dashboard session) never entered the chat or the repository; every commit was "
    "made from a human GitHub account, not by the AI. Details: AI_USAGE.md."
)

MEMBERS = [
    {
        "file": "24B031623_Alikhan_Aiganym_Individual.docx",
        "id": "24B031623",
        "name": "Aiganym Alikhan",
        "gh": "AiganymAlikhan",
        "role": "Gamification of the household habit: points, streaks, badges, leaderboard, family goal.",
        "evidence": [
            "src/gamify.ts recomputes the score from movements; nothing is stored, so deleting a movement removes its points.",
            "tests/gamification.ts: 25 passing cases.",
            "Demo 2026-11: Aigerim 246 points (4 of 7 badges), Dias 235, Madina 214; viewer not on the board; seven kept budgets give 175 discipline points each.",
            "End-term batch: the badge-progress animation (.badge-fill) closing the promise from the previous defence.",
            "Commit b8dc297 in the repository; docs/contributions/24B031623_individual_evidence.md.",
        ],
        "code_intro": "Piece 1: the score is derived, never stored (src/gamify.ts). Piece 2: the badge bar animation respects reduced motion (src/index.css).",
        "code1": ("export function totalPoints(days: DayActivity[]): number {\n"
                  "  return days.reduce((sum, d) => sum + Math.min(d.movements, 10) * 2 * d.multiplier, 0);\n"
                  "}"),
        "code1_note": "Each movement is worth two points, a day is capped at ten movements and the streak multiplies the day; deleting a movement takes its points with it.",
        "code2": (".badge-fill {\n  animation: badge-fill 0.55s ease-out both;\n  transform-origin: left center;\n}\n"
                  "@media (prefers-reduced-motion: reduce) { .badge-fill { animation: none; } }"),
        "code2_note": "The bar fills to its earned width on mount; people who asked the browser to reduce motion get the static bar.",
    },
    {
        "file": "24B031671_Baidildanov_Almansur_Individual.docx",
        "id": "24B031671",
        "name": "Almansur Baidildanov",
        "gh": "Almansur077",
        "role": "Application and development: one transaction as one line, then smart hints.",
        "evidence": [
            "src/oneLine.ts parses a sentence into date, amount, category, account and note; nothing is invented, unfinished lines are reported as unfinished.",
            "src/hints.ts suggests only from this family's history, needs two matching rows and a clear winner, and changes the draft only after an explicit press.",
            "tests/one_line.ts: 22 cases; tests/smart_hints.ts: 13 cases.",
            "End-term batch: the most-used-category hint closing the promise from the previous defence (browser: 'Groceries · most-used category (25)').",
            "Commit 969527f in the repository; docs/contributions/24B031671_individual_evidence.md.",
        ],
        "code_intro": "Piece 1: the winner rule behind every hint (src/hints.ts). Piece 2: the frequent-category suggestion added this batch.",
        "code1": ("function winner(values: Array<{ key: string; count: number; latest: string }>) {\n"
                  "  const sorted = [...values].sort((a, b) => b.count - a.count || b.latest.localeCompare(a.latest));\n"
                  "  if (!sorted.length || sorted[0].count < 2) return null;\n"
                  "  if (sorted[1] && sorted[1].count === sorted[0].count) return null;\n"
                  "  return sorted[0];\n}"),
        "code1_note": "One old row is a coincidence, a tie is no evidence; only a clear winner becomes a button.",
        "code2": ("const frequent = winner(tally(rows.filter((row) => row.type === draft.type\n  && activeIds.has(row.categoryId)), (row) => row.categoryId));\n"
                  "if (frequent && frequentRow) hints.push({ kind: \"frequent_category\", value: frequentRow.id,\n  label: frequentRow.name, reason: \"hint_frequent_category\", count: frequent.count });"),
        "code2_note": "When the merchant words match nothing, the family's most-used active category is offered - same two-row rule, still only a button.",
    },
    {
        "file": "24B031816_Samal_Ikmat_Individual.docx",
        "id": "24B031816",
        "name": "Ikmat Samal",
        "gh": "Ikmatsamal",
        "role": "Systems analysis and requirements: bank statements (CSV/XLSX), shop lists, category memory, overspend warning.",
        "evidence": [
            "src/xlsx.ts: hand-written OOXML reader/writer over fflate, the file kind decided by the bytes, old .xls refused with an honest instruction.",
            "src/overspend.ts (end-term task): the form, the one-line draft and the import preview all warn before a row passes the monthly limit.",
            "tests/overspend.ts: 8 cases; tests/category_memory.ts: 8; the xlsx and shops suites pass.",
            "Real run: filling the Groceries limit of 160,000 exactly warns nothing, one tenge more warns with over_by=1; browser chip 'KZT 588,200 / KZT 160,000 · over by KZT 428,200'.",
            "Commit 4f794eb in the repository; docs/contributions/24B031816_individual_evidence.md.",
        ],
        "code_intro": "Piece 1: the bytes decide the file kind, not the extension (src/xlsx.ts). Piece 2: the overspend rule, strict boundary, edited row excluded (src/overspend.ts).",
        "code1": ("export function statementFileKind(fileName: string, bytes: Uint8Array): \"xlsx\" | \"csv\" | \"xls\" | \"unknown\" {\n"
                  "  if (startsWith(bytes, ZIP)) return \"xlsx\";\n"
                  "  if (startsWith(bytes, OLE2) || /\\.xls$/i.test(fileName)) return \"xls\";\n"
                  "  if (/\\.csv$|\\.txt$/i.test(fileName)) return \"csv\";\n  return \"unknown\";\n}"),
        "code1_note": "A workbook renamed to .csv is still a ZIP and is read as one; a binary .xls is detected and the screen asks to re-save instead of guessing numbers.",
        "code2": ("const usedAfter = usedBefore + draft.amount;\nif (usedAfter <= budget.limitAmount) return null;\n"
                  "return { categoryId: draft.categoryId, categoryName, period, limit: budget.limitAmount,\n  usedBefore, usedAfter, overBy: Math.round((usedAfter - budget.limitAmount) * 100) / 100 };"),
        "code2_note": "Reaching the limit exactly is not overspending; one tenge more names the category, the totals and the overshoot, and the warning never blocks the write.",
    },
    {
        "file": "24B031594_Abilda_Azamat_Individual.docx",
        "id": "24B031594",
        "name": "Azamat Abilda",
        "gh": "naaupoakamai",
        "role": "Architecture and security: protection between families, joining by code, registration, passwords, forgotten password.",
        "evidence": [
            "supabase/schema.sql: 9 tables, 18 row level security policies, family-scope triggers, one owner per family as a database rule.",
            "src/access.ts: canActInFamily guards every store mutation before local state or the outbox change.",
            "End-term task: forgotten password and password change through Supabase Auth (src/remote.ts); the wording never reveals whether an address exists.",
            "tests/password_flow.ts: 7 cases; the 20 live checks in tests/rls_live.ts pass against real PostgreSQL (265 passed, 0 failed).",
            "Commit 9d17aa4 in the repository; docs/contributions/24B031594_individual_evidence.md.",
        ],
        "code_intro": "Piece 1: the client guard that mirrors the database rule (src/access.ts). Piece 2: the recovery link parser accepting both GoTrue link shapes (src/remote.ts).",
        "code1": ("export function canActInFamily(session: Session | null, familyId: string, permission: PermissionKey): boolean {\n"
                  "  return !!session && session.familyId === familyId && can(session.role, permission);\n}"),
        "code1_note": "A role only acts inside the family carried by its session; a missing session, a foreign family or a foreign row is refused before anything is written.",
        "code2": ("if (hash.get(\"type\") === \"recovery\" && hash.get(\"access_token\")) {\n"
                  "  return { kind: \"access_token\", accessToken: hash.get(\"access_token\") ?? \"\", type: \"recovery\" };\n}\n"
                  "const tokenHash = query.get(\"token_hash\") ?? hash.get(\"token_hash\");\n"
                  "if (tokenHash && (query.get(\"type\") ?? hash.get(\"type\")) === \"recovery\") return { kind: \"token_hash\", tokenHash };"),
        "code2_note": "Recovery links arrive in two shapes depending on the project flow; anything that is not a recovery link is ignored, so a broken URL cannot crash the start-up.",
    },
    {
        "file": "24B031935_Nurmakhanbetov_Arman_Individual.docx",
        "id": "24B031935",
        "name": "Arman Nurmakhanbetov",
        "gh": "SmeshTV",
        "role": "Data and database, deployment; registration checks; personal statistics; activity tracking and the retention warning.",
        "evidence": [
            "src/register.ts: the ordered registration rules behind the live tick list, mirrored by register_family()/join_family() in SQL.",
            "src/personalStats.ts + src/activity.ts (end-term task): per-member month statistics and the idle clock with the 30-day warning and guarded 90-day removal.",
            "tests/personal_stats.ts: 8 cases; tests/activity.ts: 8; browser: Bekzat dormant at 180 days, removal without the checkbox answered 'Tick the box first.' and deleted nothing.",
            "Deployment: Netlify deploy 6b0fe6c98b52c2d4f47edba9 live; Supabase project with schema, seed and migrations applied; the repository made public for the end-term.",
            "Commits 0b2e591, c480c0b; docs/contributions/24B031935_individual_evidence.md.",
        ],
        "code_intro": "Piece 1: one member's month is scoped by family, author and period (src/personalStats.ts). Piece 2: the retention clock and its guard (src/activity.ts).",
        "code1": ("return db.transactions.filter((tx) =>\n  tx.familyId === user.familyId\n  && tx.createdBy === user.id\n  && periodOf(tx.date) === period);"),
        "code1_note": "The same three conditions decide the status and every total, so another family's money or another member's rows can never enter the card.",
        "code2": ("function levelFor(daysIdle: number): ActivityLevel {\n  if (daysIdle < ACTIVITY_WARN_DAYS) return \"active\";\n"
                  "  if (daysIdle < ACTIVITY_DELETE_DAYS) return \"warn\";\n  return \"dormant\";\n}\n"
                  "export function retentionDue(activity: MemberActivity | null): boolean {\n"
                  "  return activity !== null && activity.level === \"dormant\";\n}"),
        "code2_note": "30 quiet days warn, 90 make the member dormant; the store refuses the removal until retentionDue is true, the box is ticked, and never for the owner.",
    },
]


def individual(m):
    doc = new_doc()
    doc.add_heading(f"Individual report - {m['name']} ({m['id']})", level=0)
    para(doc, f"{COURSE} · {LECTURE} · {TEAM}")
    para(doc, f"GitHub: {m['gh']} · repository: {REPO}")

    head(doc, "1. My role and evidence")
    para(doc, m["role"])
    bullets(doc, m["evidence"])

    head(doc, "2. Two code pieces from my area, explained")
    para(doc, m["code_intro"])
    head(doc, "Piece 1", 2)
    code(doc, m["code1"])
    para(doc, m["code1_note"])
    head(doc, "Piece 2", 2)
    code(doc, m["code2"])
    para(doc, m["code2_note"])

    head(doc, "3. AI: what it did and what I checked")
    para(doc, AI_TEXT)
    para(doc, f"Verified runs on {DATE}: " + "; ".join(RUNS) + ".")

    path = os.path.join(DESKTOP, m["file"])
    doc.save(path)
    return path


def group():
    doc = new_doc()
    doc.add_heading("Family Budget Tracker - Group Report", level=0)
    para(doc, f"{COURSE} · {LECTURE} · Team 4 · approved topic 8")
    para(doc, f"Repository (public): {REPO}")
    para(doc, f"Live system: {SITE} · Supabase PostgreSQL project · verified {DATE}")

    head(doc, "1. Aim")
    para(doc, (
        "One information system where a family records every money movement in tenge and instantly "
        "sees the consequence: the account balance, the position of each monthly budget, the category "
        "picture and each member's own month - in English, Russian and Kazakh, protected so that no "
        "other household can read or change a single row."))

    head(doc, "2. Objectives")
    bullets(doc, [
        "Model the domain as nine related tables with foreign keys that cannot cross a family boundary.",
        "Record, edit and delete income and expense with validation and duplicate control.",
        "Monthly budget limits with an overspend warning before the row is written.",
        "Reports: category share, trend, shop list, personal statistics, activity and retention.",
        "Three languages and cross-entity search.",
        "Four roles enforced in the UI, in the client store and in PostgreSQL row level security.",
        "Onboarding: registration with live checks, joining by invite code, forgotten password.",
        "Offline-first: the whole defence works without a network.",
        "Bank statement import (CSV/XLSX) with per-row decisions and category memory.",
        "Operate it: public GitHub, Netlify and InfinityFree hosts, live test suite.",
    ])

    head(doc, "3. Competitors")
    bullets(doc, [
        "CoinKeeper - fast entry, personal-first, weak multi-member roles; we answer with four roles and offline data.",
        "Family Wall - shared household but limited reporting and no statement import; we add per-member months and XLSX import.",
        "1Money - clean personal budgets, no family isolation; we prove cross-family refusal with 20 live checks.",
        "Finogram/Zamma - market-aware but personal; we add invite-code onboarding, recovery and retention warnings.",
    ])

    head(doc, "4. SWOT")
    bullets(doc, [
        "Strengths: family-first security model in three layers; offline-first; real import pipeline; three languages; 245+265 verified checks.",
        "Weaknesses: web only, no native app; one demo household offline; cloud flows depend on the class Supabase project.",
        "Opportunities: bank API feeds, multi-currency, the RLS design reused by other systems.",
        "Threats: trust on money data, bank format changes, free personal apps, academic timebox for the hosts.",
    ])

    head(doc, "5. Use-case diagram")
    doc.add_picture(os.path.join(IMG, "use_cases.png"), width=Inches(6.3))
    para(doc, "Four nested role actors (Viewer < Member < Admin < Owner), thirteen use cases, PostgreSQL and Supabase Auth as external systems.")

    head(doc, "6. ER diagram")
    doc.add_picture(os.path.join(IMG, "erd.png"), width=Inches(6.3))
    para(doc, "Nine entities; families 1:M every scoped table; users 1:1 preferences; transactions M:N tags through the bridge; amount, type and family-consistency rules enforced by the database itself.")

    head(doc, "7. Status of the 4 demo components")
    bullets(doc, [
        "5+ functions: works and is shown (record/edit, budgets+warning, reports, import, search, gamification, statistics, activity, registration, recovery).",
        "Multi-language: works and is shown (en/ru/kk on every screen).",
        "Search: works and is shown (transactions, categories, members, tags).",
        "Admin panel: works and is shown (role-based CRUD, matrix, invite code, activity, data source).",
    ])

    head(doc, "8. Engineering quality")
    bullets(doc, [
        "README: lecture, group, team, project, member table with GitHub usernames and contributions, run steps, component status.",
        "Clean structure: src/, seed/ (demo-data.json), supabase/ (schema, seed, migrations), tests/, docs/ with diagrams; .env.example present; .env.local git-ignored; no passwords or keys in the repository.",
        "AI_USAGE.md: Qoder drafted code, SQL, tests and documents; every number from a real run; commits made by the five human accounts.",
    ])

    head(doc, "9. Verified runs")
    bullets(doc, RUNS)

    path = os.path.join(DESKTOP, "Thu-(8-11)_Team4_FamilyBudgetTracker_GroupReport.docx")
    doc.save(path)
    return path


if __name__ == "__main__":
    print(group())
    for m in MEMBERS:
        print(individual(m))
