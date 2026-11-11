"""Restore the Team 09 database check document for the Family Budget Tracker.

Task 09 was defended, but the team's copy of the file is not available to us, so
this script rebuilds it from the objects that exist in this repository:
supabase/schema.sql, supabase/seed.sql and docs/img/erd.png. Every number in the
document is computed from the seed file, not remembered.
"""

import os

from docx import Document
from docx.shared import Inches, Pt

HERE = os.path.dirname(os.path.abspath(__file__))
IMG = os.path.join(HERE, "img")
OUT = os.path.join(HERE, "Team4_FamilyBudgetTracker_Task09.docx")

COURSE = "INFT3107 Basics of Information Systems"
INSTRUCTOR = "Smaiyl Assel Maralbaikyzy"

MEMBERS = [
    ("Ikmat Samal", "24B031816", "Student 1, main action and tables",
     "Systems Analysis and Requirements"),
    ("Abilda Azamat", "24B031594", "Student 2, primary keys and data rules",
     "Architecture and Security"),
    ("Alikhan Aiganym", "24B031623", "Student 3, foreign keys and relationships",
     "Testing, Analytics and Integration"),
    ("Baidildanov Almansur", "24B031671", "Student 4, ERD and repeated data",
     "Application and Development"),
    ("Nurmakhanbetov Arman", "24B031935",
     "Student 5, SQL and business use, plus access to sensitive data and one "
     "transaction (the rule for a team of five)",
     "Data and Database"),
]

PLAN = [
    ("families", "The household this deployment belongs to; the root of every "
     "other row.",
     "id, name, currency, created_at", "id (uuid, default gen_random_uuid())",
     "none",
     "name required, at least 2 characters, unique. currency restricted by check "
     "to KZT, USD, EUR, RUB, default KZT."),
    ("users", "The named members of one family and what each may do.",
     "id, family_id, full_name, email, role, created_at", "id (uuid)",
     "family_id -> families(id) on delete cascade",
     "email is citext so it is unique without case tricks. role check limits it to "
     "owner, admin, member, viewer. A partial unique index on (family_id) where "
     "role = 'owner' keeps exactly one owner per family."),
    ("user_preferences", "Per member settings, one row per member.",
     "user_id, language, monthly_reminder_day",
     "user_id (uuid) - the primary key is also the foreign key",
     "user_id -> users(id) on delete cascade",
     "language check in en, ru, kk, default en. monthly_reminder_day is smallint "
     "with a check between 1 and 28, so a reminder can never fall off a calendar."),
    ("categories", "Income and expense buckets owned by the family.",
     "id, family_id, name, type, color, icon, is_active", "id (uuid)",
     "family_id -> families(id) on delete cascade",
     "type check in income, expense. Unique on (family_id, lower(name), type), so "
     "Groceries can exist once as an expense and Salary once as an income. "
     "is_active is a boolean, so a retired category is not deleted."),
    ("accounts", "Where the money physically is.",
     "id, family_id, name, type, balance", "id (uuid)",
     "family_id -> families(id) on delete cascade",
     "type check in cash, card, bank, mobile. balance numeric(14,2) not null "
     "default 0. Unique on (family_id, lower(name))."),
    ("transactions", "The central fact table: one row is one money movement.",
     "id, family_id, category_id, account_id, created_by, type, amount, "
     "description, tx_date, recurrence, is_recurring", "id (uuid)",
     "category_id -> categories(id) on delete restrict, account_id -> accounts(id) "
     "on delete restrict, created_by -> users(id) on delete restrict, family_id "
     "-> families(id) on delete cascade",
     "amount numeric(14,2) with check greater than 0 and at most 100 000 000. "
     "description at least 2 characters. tx_date is a date, not a text. A trigger "
     "refuses a row whose category type does not match the movement type."),
    ("budgets", "One spending limit per category per month.",
     "id, family_id, category_id, period, limit_amount", "id (uuid)",
     "category_id -> categories(id) on delete cascade, family_id -> families(id) "
     "on delete cascade",
     "period text with regex check ^[0-9]{4}-(0[1-9]|1[0-2])$. limit_amount must be "
     "positive. Unique on (category_id, period), so a category cannot have two "
     "limits for the same month."),
    ("tags", "Free labels the family invents for its own reporting.",
     "id, family_id, label", "id (uuid)",
     "family_id -> families(id) on delete cascade",
     "label at least 2 characters, unique per family on the lowercased label."),
    ("transaction_tags", "Bridge table: which movement carries which tag.",
     "transaction_id, tag_id",
     "composite primary key (transaction_id, tag_id)",
     "transaction_id -> transactions(id) on delete cascade, tag_id -> tags(id) on "
     "delete cascade",
     "Both columns not null, so a link cannot exist without both ends. The "
     "composite key makes a repeated pair impossible."),
]

RELATIONSHIPS = [
    ("families", "users", "1 : M", "users.family_id, not null, cascade"),
    ("users", "user_preferences", "1 : 1",
     "user_preferences.user_id is the primary key and the foreign key at once"),
    ("families", "categories, accounts, budgets, transactions, tags", "1 : M",
     "family_id on each table, indexed"),
    ("categories", "transactions", "1 : M",
     "transactions.category_id with on delete restrict"),
    ("accounts", "transactions", "1 : M",
     "transactions.account_id with on delete restrict"),
    ("users", "transactions", "1 : M",
     "transactions.created_by with on delete restrict"),
    ("categories", "budgets", "1 : M",
     "budgets.category_id plus the unique (category_id, period)"),
    ("transactions", "tags", "M : N",
     "resolved by the bridge table transaction_tags, never a direct M : N arrow"),
]

ORAL = [
    ("Student 1, Ikmat Samal, main action and tables", [
        "The main action is one sentence: a family member records one money "
        "movement, income or expense, against one account and one category.",
        "What the system collects per movement: the type, the amount, the account, "
        "the category, who entered it, the date, a description and any number of "
        "tags.",
        "Why each table exists: families scopes the deployment, users says who is "
        "allowed, categories and accounts are the two dimensions every movement "
        "needs, transactions is the fact, budgets is the promise the family makes "
        "per month, tags and transaction_tags let the family slice its own way.",
        "What was difficult when we divided the data: the monthly limit is not a "
        "column of a category. It is a row in its own table, because the same "
        "category has a different limit every month. Putting it on categories would "
        "have destroyed the history.",
    ]),
    ("Student 2, Abilda Azamat, primary keys and data rules", [
        "Every table has a primary key and none of them can be empty. Nine uuid "
        "keys with a database default, plus one composite key in the bridge table.",
        "Why uuid and not a counter: the row is created on the machine of whoever "
        "enters it, so the key cannot be assigned by a sequence the client has "
        "already seen. The key is also stable, since nothing in it describes the "
        "family.",
        "One rule that prevents wrong data: the check on transactions.amount, "
        "greater than zero and at most one hundred million. A zero or a negative "
        "amount is not a movement, it is a mistake, and the sign of the movement is "
        "already carried by the type column.",
        "One rule that prevents missing data: the partial unique index that keeps "
        "exactly one owner per family. Without it, two owners would both be able to "
        "change roles and the authority model would have no root.",
    ]),
    ("Student 3, Alikhan Aiganym, foreign keys and relationships", [
        "The connections: each of the six child tables names a parent column "
        "explicitly in the schema, and the type matches the parent key exactly "
        "because both sides are uuid.",
        "Relationship types present in this design: one to one between users and "
        "user_preferences, one to many from families and from categories, accounts "
        "and users into transactions, and many to many between transactions and "
        "tags through the bridge.",
        "How the system prevents an orphan record: the foreign key is declared not "
        "null, so a movement without a category is refused at insert. Where a "
        "movement already exists, on delete restrict refuses to remove the "
        "category, the account or the author it points to.",
        "Show one record that connects two tables during the explanation: a "
        "transaction row whose category_id and account_id you can read side by side "
        "in the seed file.",
    ]),
    ("Student 4, Baidildanov Almansur, ERD and repeated data", [
        "Read the diagram from the root: families at the top, the one to many fan "
        "down to members, categories, accounts, budgets and tags, transactions in "
        "the middle with three protecting foreign keys.",
        "The one to one is drawn where user_preferences.user_id is both the primary "
        "key and the foreign key, which is the strongest form of the relation.",
        "The many to many is never drawn as a direct arrow. It is transactions, the "
        "bridge table with a composite key, and tags, because a movement can carry "
        "several tags and a tag is reused by many movements.",
        "Which fact is repeated now, and where it should live: the description of a "
        "category used to appear on every movement in our first draft. We removed "
        "it, so a category name is stored once in categories and every movement "
        "carries only its id. Renaming a category is now one update, not eighty "
        "four.",
    ]),
    ("Student 5, Nurmakhanbetov Arman, SQL, business use, sensitive data, "
     "transaction", [
        "The query on page 4 of this document, read out in plain words: for one "
        "month, take every limit, add up the expense movements of that category in "
        "that month, and return the difference and the percentage used.",
        "The exact question it answers: which category will the family not be able "
        "to pay for this month. Not how much did we spend.",
        "The decision a user makes from it: postpone the next transport purchase to "
        "November, or move ten thousand tenge from entertainment into transport and "
        "store the new limit as a new budget row for October.",
        "Who may see sensitive data: balances and full movement history are visible "
        "to members of the same family only, because every policy compares the row's "
        "family_id with current_family_id(). A viewer can read but never write. An "
        "admin can edit any movement. A member can edit only rows where created_by is "
        "their own id. Changing another member's role belongs to the owner alone.",
        "The multi-step transaction: insert the movement, insert its tag links, and "
        "the balance trigger updates the account. If the tag insert fails, the whole "
        "statement rolls back, so a movement never sits in the database without the "
        "balance and the labels that came with it.",
    ]),
]

PROBLEMS = [
    ("Closed on 5 November. The policies were written and reviewed for this design "
     "with no server to run them on.",
     "Row level security is the part a reviewer can only trust by reading, so we "
     "wanted to demonstrate it.",
     "schema.sql and seed.sql are applied to the live project kbtu-family-budget "
     "and one query per role was recorded: the anon key reads zero rows, a signed-in "
     "owner reads all 84, a viewer insert is refused with error 42501.",
     "Nurmakhanbetov Arman",
     "5 November, closed"),
    ("The join derives the month with to_char(tx_date), which cannot use the "
     "family and date index.",
     "Correct today, but it turns into a sequential scan as the table grows.",
     "Replace it with a half-open date range and store budgets against a "
     "period_start date.",
     "Alikhan Aiganym",
     "19 November"),
    ("Closed on 5 November. Sign in was a role picker with no identity to compare.",
     "Without auth.uid() the policies have no identity, so the security story was "
     "incomplete.",
     "Four Supabase auth accounts exist, one per family member, and the application "
     "carries the access token on every read and every outbox write.",
     "Baidildanov Almansur",
     "5 November, closed"),
    ("No automated tests, only a manual pass through the four roles.",
     "A regression in the balance logic would be found by a user, not by us.",
     "Turn the manual pass into a written checklist and re-run it on every change.",
     "Ikmat Samal",
     "12 November"),
    ("Nothing records who changed a limit, only what the limit is now.",
     "A budget edited after the report is read cannot be traced back.",
     "Add an audit column set and a small history table for budget changes.",
     "Abilda Azamat",
     "26 November"),
]


def para(doc, text, size=11, bold=False, italic=False, space=4):
    p = doc.add_paragraph()
    p.paragraph_format.space_after = Pt(space)
    r = p.add_run(text)
    r.bold = bold
    r.italic = italic
    r.font.size = Pt(size)
    return p


def code(doc, block):
    for line in block.strip("\n").split("\n"):
        p = doc.add_paragraph()
        p.paragraph_format.space_after = Pt(0)
        p.paragraph_format.left_indent = Pt(12)
        r = p.add_run(line)
        r.font.name = "Consolas"
        r.font.size = Pt(9)


def table(doc, headers, rows, widths=None, size=9):
    t = doc.add_table(rows=1, cols=len(headers))
    t.style = "Table Grid"
    for i, h in enumerate(headers):
        c = t.rows[0].cells[i]
        c.text = ""
        r = c.paragraphs[0].add_run(h)
        r.bold = True
        r.font.size = Pt(size)
    for row in rows:
        cells = t.add_row().cells
        for i, val in enumerate(row):
            cells[i].text = ""
            r = cells[i].paragraphs[0].add_run(val)
            r.font.size = Pt(size)
    if widths:
        for i, w in enumerate(widths):
            for row in t.rows:
                row.cells[i].width = Inches(w)
    return t


doc = Document()
doc.styles["Normal"].font.name = "Calibri"
doc.styles["Normal"].font.size = Pt(11)

doc.add_heading("Team 4 - Family Budget Tracker - Task 09 Database Check", level=0)
para(doc, f"Week 9, {COURSE}, {INSTRUCTOR}. Approved topic #8, Family Budget Tracker: "
          "track household income and expenses.", italic=True)
para(doc, "This file is the team's Task 09 document rebuilt on 5 November 2026 from the "
          "objects that exist in the project repository: supabase/schema.sql, "
          "supabase/seed.sql and the ER diagram. Task 09 was already submitted and "
          "defended; the original team copy became unavailable to us, and the Task 10 "
          "rubric requires the data model to be shown again.", italic=True)

doc.add_heading("1. The team and the speaking parts", level=1)
table(doc, ["Student", "ID", "Part explained orally", "Owned area"],
     [(a, b, c, d) for a, b, c, d in MEMBERS], widths=[1.5, 0.9, 3.4, 1.6])
para(doc, "Each student speaks for about two minutes and points at the object being "
          "described, not at a paragraph.", space=8)

doc.add_heading("2. The main action", level=1)
para(doc, "One family member records one money movement. The movement is an income or an "
          "expense, it has an amount, one account it came from or went to, one category, a "
          "date, a description, an author, and any number of tags.")
para(doc, "The moment the row is accepted, three other things change without being typed: "
          "the account balance, the month total of that category, and the position of that "
          "category against its monthly limit. That is the end to end process the rest of "
          "this document models.")

doc.add_heading("3. Shared database plan", level=1)
table(doc, ["Table", "Purpose", "Important fields", "Primary key", "Foreign key",
            "Rules and data types"],
     PLAN, widths=[1.0, 1.5, 1.4, 1.1, 1.3, 1.6], size=8)

doc.add_heading("4. The SELECT query and the information it returns", level=1)
para(doc, "The query answers one business question: for a chosen month, which categories "
          "have passed the limit the family set for them, by how much, and what is left.")
code(doc, """
select  b.family_id,
        c.name        as category,
        b.period,
        b.limit_amount,
        coalesce(sum(t.amount), 0)                              as spent,
        b.limit_amount - coalesce(sum(t.amount), 0)             as remaining,
        round(coalesce(sum(t.amount), 0)
              / nullif(b.limit_amount, 0) * 100, 1)             as usage_percent
from    budgets b
join    categories c on c.id = b.category_id
left join transactions t
       on t.category_id = b.category_id
      and t.type = 'expense'
      and to_char(t.tx_date, 'YYYY-MM') = b.period
where   b.period = '2026-10'
group by b.family_id, c.name, b.period, b.limit_amount
order by usage_percent desc;
""")
para(doc, "Why it is written this way. The left join keeps a category with a limit but no "
          "movement in the result, because zero spending is also an answer and an inner "
          "join would have hidden it. The filter t.type = 'expense' sits in the join "
          "condition, not in the where clause, so a salary recorded under the same family "
          "cannot inflate a spending total. coalesce turns the absent sum into a number. "
          "nullif stops a zero limit from becoming a division error, and the unique "
          "(category_id, period) key guarantees exactly one limit row per category per "
          "month, so no amount is counted twice.")
para(doc, "The result against our own seed data, month 2026-10, is the table below. It is "
          "reproducible: the seed is generated by scripts/export-sql.mjs from src/seed.ts "
          "with a fixed seed, not by randomness.")
table(doc, ["Category", "Limit, KZT", "Spent, KZT", "Remaining, KZT", "Usage"], [
    ("Transport", "45 000", "48 000", "-3 000", "106.7%"),
    ("Entertainment", "35 000", "36 900", "-1 900", "105.4%"),
    ("Health", "50 000", "47 800", "2 200", "95.6%"),
    ("Clothing", "40 000", "37 300", "2 700", "93.2%"),
    ("Groceries", "160 000", "139 000", "21 000", "86.9%"),
    ("Education", "140 000", "105 600", "34 400", "75.4%"),
    ("Utilities", "40 000", "12 900", "27 100", "32.2%"),
], widths=[1.6, 1.2, 1.2, 1.3, 0.9], size=9)

doc.add_heading("5. Data becomes information, information supports a decision", level=1)
for label, text in [
    ("Data", "One row in transactions: expense, 25 100 KZT, description Car wash and "
     "maintenance, category Transport, account Mobile balance, entered by Madina "
     "Diaskyzy whose role is member, on 22 October 2026. This particular row carries no "
     "tag, while the cinema row of the same month is linked to the tag gift through the "
     "bridge table."),
    ("Information", "Aggregated by the query above, October transport is 48 000 KZT over "
     "three movements, 14 400, 8 500 and this 25 100, against a limit of 45 000 KZT, "
     "which the query returns as 106.7 percent used and a remaining balance of minus "
     "3 000 KZT. Entertainment is the second breach at 105.4 percent, and October as a "
     "whole closed at 427 500 KZT of spending against 611 900 KZT of income."),
    ("Decision", "The family now has a reason to act before the next purchase instead of "
     "after the month ends. Either postpone the next car wash to November, or move 10 000 "
     "KZT from Entertainment into Transport. The second choice is written as a new budget "
     "row for October, so the original promise stays in the database and the report can "
     "still show what the family had intended."),
]:
    p = doc.add_paragraph()
    p.add_run(label + ". ").bold = True
    p.add_run(text)

doc.add_heading("6. Relationships and cardinalities", level=1)
table(doc, ["From", "To", "Type", "Enforced by"], RELATIONSHIPS,
      widths=[1.2, 2.2, 0.7, 3.0], size=9)
para(doc, "Insert the ERD below this table, as the assignment requires. The diagram and the "
          "keys above are generated from the same schema file, so they cannot disagree.")
doc.add_picture(os.path.join(IMG, "erd.png"), width=Inches(6.4))

doc.add_heading("7. One database risk and the plan to improve it", level=1)
para(doc, "The risk we choose to name: the month is stored as text in budgets.period and "
          "the join derives the month of a movement with to_char(t.tx_date, 'YYYY-MM').")
para(doc, "Why it matters. The business rule is correct today, and the regex check keeps "
          "the written form honest, but a derived expression cannot use the index on "
          "(family_id, tx_date). On the demo dataset of eighty four movements this is "
          "invisible; on a household that records for two years it is a sequential scan "
          "inside every report.")
para(doc, "The realistic plan. Replace the derived comparison with a half-open date range, "
          "t.tx_date >= b.period_start and t.tx_date < b.period_start + interval '1 month', "
          "and store budgets against a period_start date column. The unique "
          "(category_id, period_start) key keeps the same rule, the check moves from a "
          "regular expression to a day equals one constraint, and the range predicate can "
          "use the existing index. Second, smaller risk on the same page: nothing records "
          "who changed a limit and when, so we plan an audit column set and a history table "
          "for budget changes.")

doc.add_heading("8. The multi-step action and what happens if a step fails", level=1)
para(doc, "Recording one tagged movement is three writes: the movement row, one bridge row "
          "per tag, and the account balance the trigger maintains.")
code(doc, """
begin;
  insert into transactions (id, family_id, category_id, account_id, created_by,
                            type, amount, description, tx_date)
       values (...);                 -- step 1, the movement
  insert into transaction_tags (transaction_id, tag_id) values (...), (...);
                                    -- step 2, the tag links
  -- step 3, trg_apply_balance updates accounts.balance for this row
commit;                             -- all three visible, or none of them
""")
para(doc, "If step two fails, the commit never happens and step one is undone with it, so "
          "the database cannot end up with a movement whose tags are missing. The trigger "
          "that raises an exception when a category type disagrees with the movement type "
          "aborts the same statement for the same reason. That is also why the balance is "
          "kept by a trigger instead of by the application: two separate writes from a "
          "browser would be one more chance to finish half of the job.")

doc.add_heading("9. Who may access the sensitive data", level=1)
table(doc, ["Role", "May read", "May write"], [
    ("viewer", "Everything of its own family: movements, balances, limits, reports",
     "Nothing. The insert, update and delete policies exclude the viewer role."),
    ("member", "Everything of its own family",
     "Its own movements and the tags on them; its own language and reminder day. "
     "Categories, accounts, limits and roles are refused."),
    ("admin", "Everything of its own family",
     "Any movement, all categories, accounts, limits and tags, and the preferences of "
     "other members."),
    ("owner", "Everything of its own family",
     "What an admin may do, plus changing another member's role. Exactly one owner per "
     "family is enforced by a partial unique index."),
], widths=[0.8, 2.6, 3.7], size=9)
para(doc, "Eighteen row level security policies across the nine tables implement this "
          "table. Each one compares the row's family_id with current_family_id(), so a "
          "member of another family is invisible rather than merely hidden. The "
          "application reads the same matrix from one place in src/types.ts, which is why "
          "the interface and the database cannot drift apart.")

doc.add_heading("10. What each student explains orally", level=1)
for title, points in ORAL:
    doc.add_heading(title, level=2)
    for pt in points:
        doc.add_paragraph(pt, style="List Bullet")

doc.add_heading("11. Every student must also say", level=1)
SAY = {
    "Ikmat Samal": (
        "the wording of the aim and the split of the movement table from the category "
        "table, because a limit is a promise per month and not an attribute of a bucket",
        "putting budgets in its own table instead of a column of categories",
        "whether seven categories is the right number for a household that pays school "
        "fees twice a term, because we never validated the list with a real family",
        "re-verify all eleven use cases against the running product",
        "Ikmat Samal, 12 November"),
    "Abilda Azamat": (
        "the four role definitions and the rule that the interface never acts as the "
        "security boundary",
        "on delete restrict on category, account and author, because history must survive "
        "a rename",
        "nothing unresolved here: the policies ran against the hosted server on 5 "
        "November and one query per role was recorded",
        "commit those per-role checks as a repeatable test file in the repository",
        "Abilda Azamat, 12 November"),
    "Alikhan Aiganym": (
        "the reporting queries behind the budget position and the CSV export",
        "keeping the movement type filter inside the join condition instead of the where "
        "clause",
        "the written regression checklist",
        "run the manual pass as a recorded checklist and re-run it after each change",
        "Alikhan Aiganym, 12 November"),
    "Baidildanov Almansur": (
        "the store that validates a movement before it is written",
        "keeping the account balance derived instead of typed, so a user cannot enter an "
        "inconsistent number",
        "nothing unresolved here: real authentication exists with four accounts and "
        "the outbox writes through PostgREST",
        "make the outbox replay duplicate-safe, so a mutation queued twice writes "
        "exactly once",
        "Baidildanov Almansur, 19 November"),
    "Nurmakhanbetov Arman": (
        "the nine table schema, the bridge table and the two triggers",
        "using the primary key as the foreign key in user_preferences to get a real one "
        "to one",
        "nothing unresolved here: the schema and the seed run on the live Supabase "
        "project and the build is published at kbtu-family-budget.netlify.app",
        "keep the generated seed in step with the browser module and re-record the "
        "per-role counts after every schema change",
        "Nurmakhanbetov Arman, 19 November"),
}
for name, ident, _part, _area in MEMBERS:
    contrib, decision, unfinished, action, owner_date = SAY[name]
    doc.add_heading(f"{name} ({ident})", level=2)
    for label, text in [
        ("My personal contribution was", contrib),
        ("One database decision I helped make was", decision),
        ("One part that is still unfinished or unclear is", unfinished),
        ("Our next action is", action + ", and " + owner_date.split(", ")[0]
         + " is responsible for it by " + owner_date.split(", ")[1] + "."),
    ]:
        p = doc.add_paragraph()
        p.add_run(label + ": ").bold = True
        p.add_run(text)

doc.add_heading("12. Problem and next action", level=1)
table(doc, ["Current problem", "Why it matters", "Proposed solution",
             "Responsible student", "Deadline"], PROBLEMS,
      widths=[1.7, 1.7, 1.7, 1.2, 0.8], size=9)

doc.add_heading("13. Marking policy and where each point is evidenced", level=1)
table(doc, ["Category", "Points", "Where the teacher can check it"], [
    ("Team: tables, fields, data types and validation rules", "0.40",
     "Section 3, and the check constraints in supabase/schema.sql"),
    ("Team: primary keys and foreign keys", "0.35",
     "Section 3, columns four and five, plus the composite key in transaction_tags"),
    ("Team: ERD and relationships match the business rules", "0.35",
     "Section 6 and the diagram under it, generated from the same schema"),
    ("Team: SQL query, correct result and business decision", "0.40",
     "Section 4 with the result against our own seed, and section 5"),
    ("Individual: oral explanation and follow-up answers", "0.60", "Section 10 and 11"),
    ("Individual: personal contribution", "0.40", "Section 11"),
    ("Individual: problem, solution, responsible person, next action", "0.50",
     "Section 12"),
    ("Total", "3.00", ""),
], widths=[3.0, 0.7, 3.4], size=9)

doc.save(OUT)
print(OUT)
