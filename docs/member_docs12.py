"""Generate one Task 12 weekly-check document per Team 4 member.

The instructor's weekly check is five cells: my responsibility, what I
personally completed, evidence, what I will complete before the next lesson,
my deadline and the expected result. This file fills those five cells for this
week, in English and Russian, from numbers that `npm run docs:stats` prints.

    python docs/member_docs12.py
"""

import os

from docx import Document
from docx.shared import Pt

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "defence12")
os.makedirs(OUT, exist_ok=True)

COURSE = "INFT3107 Basics of Information Systems"
STREAM = "Thursday stream, 8:00-11:00"
INSTRUCTOR = "Smaiyl Assel Maralbaikyzy"
TOPIC = "Approved topic #8, Family Budget Tracker"
DEFENCE = "19.11.2026"

CELLS = [
    ("My responsibility", "Моя зона ответственности"),
    ("What I personally completed this week", "Что я лично выполнил на этой неделе"),
    ("Evidence", "Доказательство"),
    ("What I will complete before the next lesson", "Что выполню до следующего занятия"),
    ("My deadline and the expected result", "Мой срок и ожидаемый результат"),
]

COMMON_FACTS = [
    "npm test: 167 passed, 0 failed. npm run test:live: 186 passed, 0 failed, the same 167 plus 19 "
    "checks that run against the real Supabase PostgreSQL project.",
    "npm run lint: 7 warnings, 0 errors. npm run build: one JavaScript file of 390.39 kB, "
    "122.14 kB gzipped, one CSS file of 14.63 kB, 3.72 kB gzipped.",
    "Live on two hosts: https://kbtu-family-budget.netlify.app and "
    "https://family-budget.infinityfreeapp.com. Repo: https://github.com/SmeshTV/bis-family-budget, "
    "commit 0af02a7, plus cecd14d which teaches the reader to sniff the real column separator.",
    "The demo ledger is 84 movements, 68 expenses and 16 income, 25 distinct shops, "
    "7 budgets for 2026-11, all 7 inside their limit, KZT 561 000 saved in 2026-11.",
    "Every number quoted in these documents comes from `npm run docs:stats`, which prints it from "
    "the real dataset, so anyone can reprint the whole sheet.",
]

SPECS = [
    {
        "name": "Alikhan Aiganym",
        "id": "24B031623",
        "area": "Gamification",
        "cells": [
            ("Gamification of the household habit: points, streaks, badges, a leaderboard of who "
             "actually keeps the books, and one savings goal for the family.",
             "Геймификация привычки семьи: баллы, серии, бейджи, доска кто реально ведёт учёт, и одна "
             "цель накоплений на семью."),
            ("src/gamify.ts, 329 lines, written this week. 2 points per recorded movement, a day capped "
             "at 10 movements, the streak multiplier 1.0 below three days, 1.5 up to a week, 2.0 after it, "
             "25 points for a category kept inside its monthly limit and nothing for going over it. Nothing "
             "is stored: no points column, no table, no server call, the score is recomputed from the "
             "movements every time the screen draws. Badges and their units come from src/i18n.ts, so a "
             "Kazakh household gets «жиын» and not an English trophy. The score, the badge row, the goal "
             "card and the leaderboard are rendered on the Dashboard, so no role gained a tab for it.",
             "src/gamify.ts, 329 строк, написан на этой неделе. 2 балла за движение, в день не больше 10 "
             "учтённых движений, множитель серии 1.0 до трёх дней, 1.5 до недели, 2.0 дальше, 25 баллов за "
             "категорию, удержанную в лимите месяца, и ноль за выход за лимит. Ничего не хранится: ни "
             "колонки баллов, ни таблицы, ни запроса — счёт каждый раз пересчитывается по движениям. "
             "Названия и единицы бейджей берутся из src/i18n.ts, поэтому казахская семья видит «жиын». "
             "Счёт, бейджи, цель и доска рисуются на «Обзоре», то есть ни одна роль не получила новую вкладку."),
            ("tests/gamification.ts, 24 cases, all green, including «deleting a movement takes its points "
             "with it» and «a badge speaks the language of the person who earned it». On the demo ledger "
             "npm run docs:stats prints: Aigerim 246 points / 35 movements / 34 written days / best run 3 "
             "days / 4 badges of 7; Dias 235 / 30 / 29 / 2 / 4 of 7; Madina 214 / 19 / 19 / 3 / 3 of 7; the "
             "viewer is not on the board. 7 budgets kept times 25 is 175 discipline points, identical for "
             "all three. Section 1 of docs/Task12_each_member_did_EN_RU.md.",
             "tests/gamification.ts, 24 кейса, все зелёные, включая «удалённое движение уносит свои баллы» и "
             "«бейдж говорит на языке того, кто его заработал». npm run docs:stats на демо-базе печатает: "
             "Аигерим 246 баллов / 35 движений / 34 дня / лучшая серия 3 / 4 бейджа из 7; Диас 235 / 30 / 29 / "
             "2 / 4 из 7; Мадина 214 / 19 / 19 / 3 / 3 из 7; viewer на доске отсутствует. 7 удержанных лимитов "
             "умножить на 25 — 175 баллов дисциплины, одинаковые для всех троих. Раздел 1 в "
             "docs/Task12_each_member_did_EN_RU.md."),
            ("Rehearse the two live proofs on the deployed site rather than on localhost: switch the "
             "interface to Қазақша and read the badge names, then delete one of my own movements and show "
             "my points drop by 2 times that day's multiplier.",
             "Репетировать два живых доказательства на задеплоенном сайте, а не на localhost: переключить "
             "интерфейс на Қазақша и прочитать названия бейджей, затем удалить своё движение и показать, что "
             "баллы упадут на 2 умножить на множитель того дня."),
            (DEFENCE + ": the family opens the Dashboard and sees, in its own language, who is keeping the "
             "books, how far the next badge is, and that the number cannot be inflated because it is not "
             "stored anywhere.",
             DEFENCE + ": семья открывает «Обзор» и видит на своём языке, кто ведёт учёт, сколько осталось до "
             "следующего бейджа, и что счёт нельзя надуть, потому что он нигде не хранится."),
        ],
        "sentence": ("Our score is not stored anywhere: it is recomputed from the movements, so if I delete "
                     "a movement my points drop by exactly what that movement was worth.",
                     "Наш счёт нигде не хранится: он пересчитывается из движений, поэтому если я удалю "
                     "движение, мои баллы упадут ровно на то, сколько это движение стоило."),
        "show": [
            "Dashboard, bottom of the page: «Your score · 2026-11», seven badge bars, the goal card, "
            "«Who keeps the books» with three rows.",
            "Switch to Русский and Қазақша: the badge names and units change with the language.",
            "Delete one movement you recorded and watch your own points fall by 2 times the multiplier.",
        ],
        "dont": [
            "Do not say the points are saved in the database: they are not, and that is the design.",
            "Do not promise a rewards shop; badges are earned from recorded movements and nothing else.",
        ],
    },
    {
        "name": "Almansur Baidildanov",
        "id": "24B031671",
        "area": "Application and Development",
        "cells": [
            ("«Чтоб транзакция приходила единой строкой»: one line of ordinary language becomes one "
             "complete movement.",
             "«Чтоб транзакция приходила единой строкой»: одна строка обычного текста становится одним "
             "полным движением."),
            ("src/oneLine.ts plus the panel «One line per movement» on the Transactions screen. The parser "
             "resolves five facts from the household's own data: the date (12.11, 05/11, 2026-11-12, today, "
             "yesterday, monday, сегодня, кеше, and a dd.mm that has not arrived this year belongs to last "
             "year), the amount (a dot between digits is a date, a dot inside a number is a thousands "
             "separator, k and Cyrillic к mean thousands), the direction from the sign or, when there is no "
             "sign, from the category, the category from the family's real list in three languages and "
             "skipping categories the family switched off, and the account by its real name or one word of "
             "it. Two rules keep it honest: an amount is never invented and a category is never guessed, so "
             "an incomplete line stays a draft, the chip names what is missing, and Save refuses it. Saving "
             "goes through the same addTransaction as the manual form, so last week's duplicate control "
             "guards this door too.",
             "src/oneLine.ts и панель «Одна строка — одно движение» на экране «Операции». Парсер достаёт пять "
             "фактов из данных самой семьи: дату (12.11, 05/11, 2026-11-12, today, yesterday, monday, сегодня, "
             "кеше, причём dd.mm, которое в этом году ещё не наступило, относится к прошлому году), сумму "
             "(точка между цифрами — дата, точка внутри числа — разделитель тысяч, k и кириллическая к означают "
             "тысячи), направление по знаку, а если знака нет — по категории, категорию по реальному списку семьи "
             "на трёх языках, пропуская выключенные, и счёт по настоящему имени или одному его слову. Честность "
             "держат два правила: сумма не выдумывается, категория не угадывается — неполная строка остаётся "
             "черновиком, чип называет недостающее, а «Сохранить» её не пропускает. Запись идёт через тот же "
             "addTransaction, что и ручная форма, поэтому прошлодневный контроль дублей сторожит и эту дверь."),
            ("tests/one_line.ts, 22 cases, all green. npm run docs:stats parses five lines at once and "
             "prints four complete movements plus one draft missing amount and category: "
             "«12.11 4200 продукты каспи weekly shopping» becomes 2026-11-12, -4200, Groceries, Cash wallet; "
             "«monday 3500 аптека» becomes 2026-11-09, -3500, Health. On the running site two lines took the "
             "ledger from 84 to 86 records, and typing the first of them again answered "
             "«0 movements saved from one line · 1 already recorded». Section 2 of "
             "docs/Task12_each_member_did_EN_RU.md.",
             "tests/one_line.ts, 22 кейса, все зелёные. npm run docs:stats разбирает пять строк сразу и печатает "
             "четыре готовых движения плюс один черновик без суммы и категории: «12.11 4200 продукты каспи "
             "weekly shopping» превращается в 2026-11-12, -4200, Groceries, Cash wallet; «monday 3500 аптека» — в "
             "2026-11-09, -3500, Health. На запущенном сайте две строки подняли журнал с 84 до 86 записей, а "
             "повтор первой дал «0 сохранено · 1 уже записано». Раздел 2 в docs/Task12_each_member_did_EN_RU.md."),
            ("Record a real week of my own spending through the one-line box on the deployed site, so on "
             "Thursday the panel is showing my own history and not only the seeded demo.",
             "Записать через поле одной строки на задеплоенном сайте свою реальную неделю расходов, чтобы в "
             "четверг панель показывала мою историю, а не только демо-данные."),
            (DEFENCE + ": a person types one sentence about a purchase and the movement is in the ledger, "
             "with the duplicate door still closed.",
             DEFENCE + ": человек набирает одну фразу о покупке, и движение уже в журнале, при этом дверь "
             "дублей остаётся закрытой."),
        ],
        "sentence": ("One line writes one movement: the date, the amount, the category, the account and the "
                     "note are resolved from the family's own data, and if the amount or the category is "
                     "missing the line stays a draft instead of inventing one.",
                     "Одна строка пишет одно движение: дата, сумма, категория, счёт и примечание достаются из "
                     "данных самой семьи, и если суммы или категории нет, строка остаётся черновиком, вместо "
                     "того чтобы что-то выдумать."),
        "show": [
            "Transactions, the card «One line per movement»: type 12.11 4200 продукты каспи weekly shopping "
            "and read the chips.",
            "Add 05/11 1500 такси on the second line, save, and watch the counter go from 84 to 86.",
            "Type the first line again: the answer is 0 saved, 1 already recorded.",
            "Sign in as the viewer and show the card is not drawn at all.",
        ],
        "dont": [
            "Do not claim the parser understands any sentence: it understands a line that carries an amount "
            "and a category word, and it says so when it does not.",
            "Do not present it as a chatbot; it is a fast input path, not an assistant.",
        ],
    },
    {
        "name": "Ikmat Samal",
        "id": "24B031816",
        "area": "Systems Analysis and Requirements",
        "cells": [
            ("«Выписки формат xls, not only csv» and «категории магазинов чтоб выходили списком».",
             "«Выписки формат xls, not only csv» и «категории магазинов чтоб выходили списком»."),
            ("src/xlsx.ts reads and writes real OOXML with only fflate underneath: an .xlsx is a ZIP of XML "
             "parts, so the reader unzips, scans the cells, resolves shared and inline strings, unescapes "
             "entities and turns an Excel date serial back into an ISO date, with the 1900 leap-year bug "
             "handled explicitly. The bytes decide the file type, never the extension: a ZIP is a workbook, "
             "an OLE2 header is a legacy .xls and is refused with an instruction to re-save it as .xlsx "
             "instead of producing wrong numbers, and a renamed CSV is still a CSV. The workbook then becomes "
             "the text the CSV reader already understood, so bank parsing is not written twice: the same four "
             "formats, the same decision table, the same duplicate key, the same ON CONFLICT DO NOTHING. The "
             "same codec runs backwards for export, and amounts are written as numbers so Excel can sum the "
             "column. src/shops.ts is the shop list: the merchant name is normalised so one shop is one name "
             "however the bank spelled it, digits and single letters never become a name, a Russian or Kazakh "
             "name stays in its own alphabet, income never enters the list, and the whole thing is built on "
             "ledgerOf, the same ledger the reports use.",
             "src/xlsx.ts читает и пишет настоящий OOXML только поверх fflate: .xlsx — ZIP из XML-частей, "
             "поэтому читатель распаковывает, сканирует ячейки, разворачивает shared и inline строки, снимает "
             "экранирование и превращает serial даты Excel обратно в ISO, отдельно обрабатывая ошибку 1900 "
             "года. О типе файла решает содержимое, а не расширение: ZIP — книга, заголовок OLE2 — старый .xls, "
             "и он отказывается с инструкцией пересохранить как .xlsx, вместо того чтобы выдать неверные числа, "
             "а переименованный CSV остаётся CSV. Книга превращается в тот текст, который CSV-читатель уже "
             "понимал, поэтому разбор банков не написан дважды: те же четыре формата, та же таблица решений, "
             "тот же ключ дубля, тот же ON CONFLICT DO NOTHING. Тот же кодек работает в обратную сторону для "
             "экспорта, суммы пишутся числами, чтобы Excel складывал колонку. src/shops.ts — список магазинов: "
             "имя нормализуется, поэтому один магазин — одно имя, как бы его ни напечатал банк, цифры и "
             "одиночные буквы именем не становятся, русское или казахское название остаётся в своём алфавите, "
             "приход в список не попадает, и всё построено на ledgerOf — том же журнале, что и отчёты."),
            ("tests/xlsx_statements.ts, 19 cases, and tests/shops.ts, 16 cases, all green. npm run docs:stats: "
             "the Kaspi statement is 11 rows and KZT 185 930.00 as CSV, and the identical file as a real .xlsx "
             "is 2 412 bytes, 11 rows, KZT 185 930.00, identical=true, 0 problems. On the demo ledger: 84 "
             "movements, 25 distinct shops, shop total 1 598 300.00 equals the expense total of the ledger to "
             "the tenge, equal=true. Top five: Small Cart At 155 200 / 6 visits / 2026-11-04 / Groceries; "
             "Sadykhan 126 800 / 4 / 2026-10-09; Fruit And Vegetables 122 500 / 6 / 2026-11-01; Weekly "
             "Groceries 118 700 / 5 / 2026-10-17; Family Check-up 113 400 / 4 / 2026-09-18 / Health. Seven "
             "categories: Groceries 36.4 % = 581 600.00, Education 14.9 % = 237 500.00, Transport 13.6 % = "
             "216 900.00. In a real browser the file picked from disk printed «File: kaspi-november.xlsx», "
             "«new / duplicate / needs a category / unreadable: 3 / 0 / 0 / 0», then «3 movements saved», and "
             "the same upload a second time answered 0 new, 3 already recorded; the XLSX export button produced "
             "a 3 886 byte file with the spreadsheet MIME type. Sections 3 of docs/Task12_each_member_did_EN_RU.md.",
             "tests/xlsx_statements.ts, 19 кейсов, и tests/shops.ts, 16 кейсов, все зелёные. npm run docs:stats: "
             "выписка Kaspi — 11 строк и 185 930.00 KZT в CSV, тот же файл как настоящий .xlsx — 2 412 байта, 11 "
             "строк, 185 930.00 KZT, identical=true, 0 проблем. На демо-базе: 84 движения, 25 разных магазинов, "
             "сумма по магазинам 1 598 300.00 совпадает с суммой расходов до тиына, equal=true. Первые пятеро: "
             "Small Cart At 155 200 / 6 / 2026-11-04 / Groceries; Sadykhan 126 800 / 4 / 2026-10-09; Fruit And "
             "Vegetables 122 500 / 6 / 2026-11-01; Weekly Groceries 118 700 / 5 / 2026-10-17; Family Check-up "
             "113 400 / 4 / 2026-09-18 / Health. Категорий семь: Groceries 36.4 % = 581 600.00, Education 14.9 % "
             "= 237 500.00, Transport 13.6 % = 216 900.00. В настоящем браузере файл с диска напечатал «File: "
             "kaspi-november.xlsx», «новые / дубли / нужна категория / не читается: 3 / 0 / 0 / 0», затем «3 "
             "движения сохранено», а повторная загрузка того же файла — 0 новых, 3 уже записанных; кнопка "
             "экспорта XLSX отдала файл в 3 886 байт с правильным MIME. Раздел 3 в "
             "docs/Task12_each_member_did_EN_RU.md."),
            ("Bring one real bank export in .xlsx (or the sample file) and open it from disk in front of the "
             "class instead of only quoting the test names.",
             "Принести одну настоящую банковскую выписку в .xlsx (или образец) и открыть её с диска перед "
             "группой, а не только назвать тесты."),
            (DEFENCE + ": a spreadsheet goes in, the same numbers come back out, and the shop list is a list "
             "of shops with the categories behind each one.",
             DEFENCE + ": таблица входит, те же числа выходят обратно, а список магазинов — это список "
             "магазинов с категориями за каждым."),
        ],
        "sentence": ("A bank statement downloaded as .xlsx opens in our import screen and lands in the same "
                     "duplicate-proof pipeline as CSV, and the shop list is built from the same ledger as the "
                     "reports, so the two can never disagree.",
                     "Выписка, скачанная как .xlsx, открывается на нашем экране импорта и попадает в тот же "
                     "защищённый от дублей конвейер, что и CSV, а список магазинов строится по тому же журналу, "
                     "что и отчёты, поэтому они не могут разойтись."),
        "show": [
            "Reports: press Export as XLSX, open it in Excel, show the amounts are numbers and the column sums.",
            "Transactions, Import from bank: pick a real .xlsx from disk, read the detected format and the "
            "new / duplicate counters, then upload the same file again.",
            "Reports, the Shops card: 25 names with totals, visits, last visit and categories, and the four "
            "sorts.",
        ],
        "dont": [
            "Do not claim the legacy binary .xls is parsed: it is detected and refused with an instruction, "
            "which is the honest behaviour.",
            "Do not say the shop list knows the real chain: it groups by the name the bank printed.",
        ],
    },
    {
        "name": "Azamat Abilda",
        "id": "24B031594",
        "area": "Architecture and Security",
        "cells": [
            ("«Защита между семьями»: one device holding several households must never mix their money.",
             "«Защита между семьями»: одно устройство с несколькими семействами никогда не должно смешивать их деньги."),
            ("The rule is enforced at three levels, and the interface is the weakest of them. In SQL, 18 named "
             "policies over nine tables all depend on the JWT token, reading is limited to the household, "
             "inserting needs member or better, deleting needs admin, editing needs the author or an admin, and "
             "the database refuses a movement that borrows a category, an account or an author from another "
             "family. In the store and the selectors every aggregate now takes familyId: "
             "budgetOutcomes(db, period, familyId) skips another family's spending before it measures this "
             "family's limit, leaderboard(db, today, period, lang, familyId) lists only members who can record "
             "and belong to the household on the screen, ledgerOf(db, familyId) cannot return another family's "
             "movements, and familyGoal(db, period, target, familyId) measures the savings for the household "
             "that is asking.",
             "Правило держится на трёх уровнях, и интерфейс — самый слабый из них. В SQL 18 именованных политик "
             "на девяти таблицах зависят от JWT-токена, чтение ограничено семьёй, вставка требует member и выше, "
             "удаление — admin, правка — автора или admin, и база отказывает движению, одалживающему категорию, "
             "счёт или автора из другой семьи. В сторе и селекторах каждый агрегат принимает familyId: "
             "budgetOutcomes(db, period, familyId) сначала отбрасывает чужие расходы, прежде чем мерить лимит "
             "этой семьи, leaderboard(...) показывает только тех, кто может записывать и принадлежит семье на "
             "экране, ledgerOf(db, familyId) не может вернуть чужие движения, а familyGoal(...) мерит накопления "
             "для той семьи, которая спрашивает."),
            ("npm run test:live runs 19 checks against the real Supabase project and all pass: anon key reads 0 "
             "rows from all nine tables, no member e-mail is discoverable, a filter cannot peek at one row, the "
             "anon key cannot write a transaction, create a family, update a budget or delete anything, "
             "import_movements() and email_is_taken() give the anonymous caller nothing, "
             "family_by_invite_code() returns an id or null and not the family, two probe households sign in and "
             "get two different families, a member reads exactly one family row, a movement of one family is "
             "invisible to the other, a member writes no row into another family, cannot move their own account "
             "into it, cannot reach it through the tag bridge, and cannot file a movement under another family's "
             "ids. Offline the security suites are 6 + 2 + 14 = 22 cases, plus the three scoping cases added to "
             "gamification this week. Measurable on the demo data: this device shows a board of 3 members, a "
             "board asked for a family that is not here returns 0 rows, the shops of a second family are 0 rows, "
             "its budget limits are 0 rows. Section 4 of docs/Task12_each_member_did_EN_RU.md.",
             "npm run test:live — 19 проверок против реального проекта Supabase, все проходят: анонимный ключ "
             "читает 0 строк из девяти таблиц, e-mail участника не найти, фильтром нельзя подсмотреть одну "
             "строку, аноним не может ни вписать движение, ни создать семью, ни обновить лимит, ни удалить, "
             "import_movements() и email_is_taken() не дают анониму ничего, family_by_invite_code() возвращает id "
             "или null, а не семью, два пробных семейства входят и получают две разные семьи, участник читает "
             "ровно одну строку families, движение одной семьи невидимо другой, участник не пишет ни в одну "
             "чужую строку, не может перенести свой счёт в чужую семью, дотянуться через мост тегов или оставить "
             "движение под чужими id. Офлайн сюжет безопасности — 6 + 2 + 14 = 22 кейса плюс три кейса области "
             "видимости, добавленные на этой неделе в геймификацию. Измеримо на демо-данных: это устройство "
             "показывает доску из 3 человек, доска для отсутствующей семьи — 0 строк, магазины второй семьи — 0 "
             "строк, её лимиты — 0 строк. Раздел 4 в docs/Task12_each_member_did_EN_RU.md."),
            ("Run npm run test:live in front of the class from a clean clone, so the 19 green lines are produced "
             "on the spot and not quoted from a file.",
             "Прогнать npm run test:live перед группой с чистого клона, чтобы 19 зелёных строк появились там же, "
             "а не были процитированы из файла."),
            (DEFENCE + ": nobody can see, write or burn another household's money, and the proof runs against "
             "the real database in about a minute.",
             DEFENCE + ": никто не может увидеть, записать или сжечь деньги другого семейства, и доказательство "
             "прогоняется против живой базы примерно за минуту."),
        ],
        "sentence": ("Every number on every screen is asked which family it belongs to, and nineteen checks run "
                     "against the real database prove that one household cannot see, write or burn another "
                     "one's money.",
                     "У каждой цифры на каждом экране спрашивают, какой семьи, и девятнадцать проверок против "
                     "реальной базы доказывают, что одно семейство не может ни увидеть, ни записать, ни сжечь "
                     "деньги другого."),
        "show": [
            "Register a second household in the same browser, sign in there, and show the dashboard, shops, "
            "budgets and leaderboard all speak of the family whose badge is in the header.",
            "Show the demo family is still listed on the login screen but its money is not.",
            "Run npm run test:live and read lines 13, 14 and 19 out loud.",
        ],
        "dont": [
            "Do not say the protection is only in the interface: the interface is the weakest of the three "
            "levels and the database is the one that decides.",
            "Do not promise penetration testing beyond the 19 checks that actually run.",
        ],
    },
    {
        "name": "Arman Nurmakhanbetov",
        "id": "24B031935",
        "area": "Data and Database, deployment",
        "cells": [
            ("Deploy: the product must be reachable by a family that is not sitting at my laptop, and the door "
             "must actually open.",
             "Деплой: продуктом должна пользоваться семья не за моим ноутбуком, и дверь должна реально открываться."),
            ("Two public hosts from one repository. Netlify serves the production build at "
             "https://kbtu-family-budget.netlify.app (deploy 6afa09a97e6a68c6f4e01444, uploaded from the "
             "verified dist; netlify.toml keeps the SPA fallback so any path returns the app rather than a 404, "
             "plus X-Frame-Options: DENY, X-Content-Type-Options: nosniff and Referrer-Policy: same-origin). "
             "InfinityFree serves the same folder over plain Apache at "
             "https://family-budget.infinityfreeapp.com: account if0_43449038, htdocs filled with index.html, "
             "assets/, favicon.svg, icons.svg and a hand-written .htaccess doing the mod_rewrite fallback to "
             "/index.html. The login path finished with it: the household list keeps every family this device "
             "knows, newest first and once each, so the old family no longer disappears when a second one is "
             "created; joining needs only the invite code, resolved by the database function "
             "family_by_invite_code(), which returns an id or null and never the family row; and the account "
             "GoTrue can actually read is now written correctly, which was the reason a registered family could "
             "not sign in.",
             "Два публичных хоста из одного репозитория. Netlify отдаёт продакшн-сборку на "
             "https://kbtu-family-budget.netlify.app (деплой 6afa09a97e6a68c6f4e01444, загружена проверенная "
             "dist; netlify.toml держит SPA-фолбэк, чтобы любой путь возвращал приложение, а не 404, плюс "
             "X-Frame-Options: DENY, X-Content-Type-Options: nosniff и Referrer-Policy: same-origin). InfinityFree "
             "отдаёт ту же папку на обычном Apache: https://family-budget.infinityfreeapp.com — аккаунт "
             "if0_43449038, в htdocs лежат index.html, assets/, favicon.svg, icons.svg и написанный вручную "
             ".htaccess с mod_rewrite-фолбэком на /index.html. Вместе с этим доделана дверь: список семейств "
             "хранит все семьи, которые знает устройство, новые первыми и каждая один раз, поэтому старая семья "
             "больше не исчезает после создания второй; для входа нужен только код приглашения, который разбирает "
             "функция базы family_by_invite_code(), возвращающая id или null и никогда не отдающая строку семьи; и "
             "аккаунт, который GoTrue действительно умеет читать, теперь пишется правильно — именно из-за этого "
             "зарегистрированная семья не могла войти."),
            ("Both hosts opened in a real browser: the app renders, the gamification section renders, the "
             "console is empty. The cross-origin question for the second host was answered with evidence: a "
             "sign-in from family-budget.infinityfreeapp.com reached "
             "https://bczpcuwphnpxragwpgga.supabase.co/auth/v1/token?grant_type=password and came back HTTP 400 for "
             "a wrong password, so Supabase Auth answers this origin and there is no CORS wall. Tests: "
             "tests/registration_checks.ts, 21 cases; npm test 167 passed, 0 failed; npm run test:live 186 passed, "
             "0 failed; npm run lint 7 warnings, 0 errors; npm run build one JS file of 390.39 kB, 122.14 kB "
             "gzipped. The repository is pushed to main at commits 0af02a7 and cecd14d. Section 5 of "
             "docs/Task12_each_member_did_EN_RU.md.",
             "Оба хоста открыты в настоящем браузере: приложение рисуется, блок геймификации рисуется, консоль "
             "пустая. Вопрос про чужой источник для второго хоста закрыт доказательством: вход с "
             "family-budget.infinityfreeapp.com дошёл до "
             "https://bczpcuwphnpxragwpgga.supabase.co/auth/v1/token?grant_type=password и вернул HTTP 400 на "
             "неверный пароль, то есть Supabase Auth этому источнику отвечает и CORS-стены нет. Тесты: "
             "tests/registration_checks.ts, 21 кейс; npm test — 167 пройдено, 0 падений; npm run test:live — 186 "
             "пройдено, 0 падений; npm run lint — 7 предупреждений, 0 ошибок; npm run build — один JS-файл 390.39 "
             "kB, 122.14 kB в gzip. Репозиторий отправлен в main на коммитах 0af02a7 и cecd14d. Раздел 5 в "
             "docs/Task12_each_member_did_EN_RU.md."),
            ("Watch the DNS of the new InfinityFree domain and confirm the second link from a phone on mobile "
             "data before Thursday; the host itself warns that a brand-new domain can take up to 72 hours to be "
             "reachable everywhere.",
             "До четверга проверить DNS нового домена InfinityFree и открыть вторую ссылку с телефона через "
             "мобильный интернет; сам хост предупреждает, что свежий домен может быть доступен везде до 72 часов."),
            (DEFENCE + ": two public addresses, both serving the same verified build, and a registered family "
             "can open the door from either of them.",
             DEFENCE + ": два публичных адреса, оба отдают одну и ту же проверенную сборку, и зарегистрированная "
             "семья может войти с любого из них."),
        ],
        "sentence": ("The same build is live on two public hosts, and a sign-in from the second one really "
                     "reaches Supabase, so both links are the product and not a screenshot.",
                     "Одна и та же сборка живёт на двух публичных хостах, и вход со второго действительно "
                     "доходит до Supabase, поэтому обе ссылки — это продукт, а не скриншот."),
        "show": [
            "Open both addresses side by side: the same account, the same 84 movements, the same score.",
            "Reload the page on each host: the same screen, language and household come back, because the "
            "session lives on the device.",
            "Type a wrong password on the InfinityFree host and show the request leaving for Supabase in the "
            "Network tab.",
        ],
        "dont": [
            "Do not claim the free host is permanent: it is a free plan, and the Netlify link is the primary one.",
            "Do not say the offline demo and the cloud are the same data: the app is offline-first, and the "
            "cloud path is what a registered household uses.",
        ],
    },
]


def build(spec):
    doc = Document()
    doc.styles["Normal"].font.name = "Calibri"
    doc.styles["Normal"].font.size = Pt(11)

    doc.add_heading(f"Task 12 weekly check · {spec['name']}", level=0)
    p = doc.add_paragraph()
    p.add_run(
        f"{spec['id']} · {spec['area']} · Team 4 · {TOPIC}\n"
        f"{COURSE} · {STREAM} · instructor {INSTRUCTOR} · defence {DEFENCE}"
    ).italic = True

    doc.add_heading("The five cells, in the format the instructor asks for", level=1)
    table = doc.add_table(rows=0, cols=2)
    table.style = "Table Grid"
    for (label_en, label_ru), (en, ru) in zip(CELLS, spec["cells"]):
        row = table.add_row().cells
        row[0].text = f"{label_en}\n{label_ru}"
        row[1].text = f"{en}\n\n{ru}"

    doc.add_heading("Your one sentence, said out loud", level=1)
    doc.add_paragraph(spec["sentence"][0])
    doc.add_paragraph(spec["sentence"][1])

    doc.add_heading("Sixty seconds on the site", level=1)
    for step in spec["show"]:
        doc.add_paragraph(step, style="List Number")

    doc.add_heading("What not to claim", level=1)
    for line in spec["dont"]:
        doc.add_paragraph(line, style="List Bullet")

    doc.add_heading("Facts the whole team agrees on", level=1)
    for line in COMMON_FACTS:
        doc.add_paragraph(line, style="List Bullet")

    path = os.path.join(OUT, f"Task12_weekly_check_{spec['id']}.docx")
    doc.save(path)
    return path


if __name__ == "__main__":
    for spec in SPECS:
        print(build(spec))
