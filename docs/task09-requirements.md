# Task 09 - Database Check

Source: the Week 9 assignment file read from the course SharePoint on 2026-11-04.
Recovered verbatim because the team's copy of the submitted Task 09 file is not
available to us. Task 10 asks the data model to be shown again, so this is the
requirement the restored `Team4_FamilyBudgetTracker_Task09.docx` is written against.

## Purpose

Show how the database supports one main action in the team information system. The
team may show finished work, unfinished work, and one real problem with a practical
next step.

## What the team must prepare

1. One main action, such as placing an order, booking a service, registering for a
   course, or reporting a problem.
2. At least three connected database tables with at least four fields in each table.
3. A primary key for every table and at least one foreign key.
4. An ERD that labels 1:1, 1:M, or M:N relationships. Use a bridge table for every
   many-to-many relationship.
5. Data types and at least two useful rules, such as required, unique, valid range, or
   valid foreign key.
6. One simple SELECT query and a clear explanation of the information it returns.
7. One example of data becoming information and supporting a business decision.
8. One database risk or design problem and a realistic plan to improve it.

Then the shared database plan table: Table | Purpose | Important fields | Primary key |
Foreign key | Rules and data types. Insert the ERD below this table; the diagram must
match the tables and keys above.

## What each student explains orally

- Student 1, main action and tables: the main action, the data collected, why each
  table exists, what was difficult when the team divided data into tables.
- Student 2, primary keys and data rules: the primary key in every table, why each key
  is unique and stable, one rule that prevents wrong or missing data.
- Student 3, foreign keys and relationships: how the tables connect, each relationship
  type by name, how the system prevents an orphan record.
- Student 4, ERD and repeated data: explain the ERD, identify repeated data, show how
  the design stores one fact in one correct place.
- Student 5, SQL and business use: one SELECT query, the information it returns, and one
  decision a manager or user can make from it.

Team with five students: Student 5 also explains access to sensitive data and one
transaction.

Every student must also say: my personal contribution was ...; one database decision I
helped make was ... because ...; one part that is still unfinished or unclear is ...;
our next action is ... and ... is responsible for it.

Then the problem table: Current problem | Why it matters | Proposed solution |
Responsible student | Deadline.

## Submission and speaking rules

Submit one file per team named `TeamName_ProjectName_Task09.docx`. Include all names
and student IDs, the table plan, ERD, query, problem table, and assigned roles. Each
student speaks for about two minutes and the teacher may ask one extra question. Do not
read a prepared paragraph; point to your own diagram, tables, fields, and query while
explaining. It is acceptable to say that a part is unfinished if you can explain the
problem and a reasonable next step.

## Marking policy, 3 points

| Category | Points |
| --- | --- |
| TEAM - Tables, fields, data types, and validation rules | 0.40 |
| TEAM - Primary keys and foreign keys | 0.35 |
| TEAM - ERD and relationships match the business rules | 0.35 |
| TEAM - SQL query, correct result, and business decision | 0.40 |
| INDIVIDUAL - Oral explanation and follow-up answers | 0.60 |
| INDIVIDUAL - Personal contribution | 0.40 |
| INDIVIDUAL - Problem, solution, responsible person, and next action | 0.50 |
| Total | 3.00 |

Strong evidence means students show their own project objects and explain why the
design works. Definitions alone are not enough.

## Teacher checking guide

| Check | Strong answer | Warning sign |
| --- | --- | --- |
| Tables | Each table represents one clear thing or event | One giant table, unclear purpose, repeated groups |
| Primary keys | Unique, never empty, stable | Name, phone or changeable e-mail used as a key |
| Foreign keys | Points to an existing PK, same meaning, compatible type | No parent table, or orphan records |
| Relationships | 1:1, 1:M, M:N labels agree with the business rules | Direct M:N link without a bridge table |
| Normalization | One fact has one main home, updates happen once | Details copied into many rows |
| Data quality | Required fields, types, uniqueness, ranges, valid references | Any field accepts any value, important data can be empty |
| SQL and decision | The query answers a useful project question and supports an action | Query does not match the tables, returns data with no purpose |
| Security | Roles receive only the data they need | Every user can see or change every table |
| Transaction | A multi-step action completes fully or rolls back | Changes can remain half-finished |

## Fast teacher questions

Show me one record that connects two of your tables. What stops two rows from using the
same primary key? What happens if this foreign key does not exist in the parent table?
Which fact is repeated now, and where should it live? What exact question does your
SELECT query answer? Which user should not see this field? If step two fails, which
earlier change must the transaction undo? What did you personally change in this
database design?
