"""Generate one Task 13 weekly-check document per Team 4 member.

The instructor's weekly check is five cells: my responsibility, what I
personally completed, evidence, what I will complete before the next lesson,
my deadline and the expected result. This file fills those five cells in
English and Russian from numbers printed by `npm run docs:stats` and the
verified test runs.

    python docs/member_docs13.py
"""

import os

from docx import Document
from docx.shared import Pt

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "defence13")
os.makedirs(OUT, exist_ok=True)

COURSE = "INFT3107 Basics of Information Systems"
STREAM = "Thursday stream, 8:00-11:00"
INSTRUCTOR = "Smaiyl Assel Maralbaikyzy"
TOPIC = "Approved topic #8, Family Budget Tracker"
DEFENCE = "26.11.2026"

CELLS = [
    ("My responsibility", "Моя зона ответственности"),
    ("What I personally completed this week", "Что я лично выполнил на этой неделе"),
    ("Evidence", "Доказательство"),
    ("What I will complete before the next lesson", "Что выполню до следующего занятия"),
    ("My deadline and the expected result", "Мой срок и ожидаемый результат"),
]

COMMON_FACTS = [
    "npm test on 23.11.2026: 218 passed, 0 failed. The suites cover roles, SQL policies, "
    "filters, duplicates, imports, category memory, registration, personal statistics, "
    "family scope, family access, one-line entry, smart hints, XLSX, shops and gamification.",
    "npm run lint: 0 errors, 8 warnings. npm run build: one JavaScript file of 414.70 kB, "
    "128.48 kB gzipped, and one CSS file of 16.39 kB, 4.07 kB gzipped.",
    "npm run test:live on 24.11.2026: 238 passed, 0 failed, 238 registered. The "
    "invite_family() migration is applied and live check 20 passes. Netlify deploy "
    "6b048db6ef1f6dd21e905e58 is live. The same verified dist is packaged for "
    "InfinityFree, whose upload is waiting for the expired hosting login.",
    "The demo ledger remains 84 movements, 68 expenses and 16 income, 25 distinct shops, "
    "7 budgets for 2026-11, all 7 inside their limit, and KZT 561 000 saved in 2026-11.",
    "Every demo number in these documents can be reprinted with npm run docs:stats. "
    "The generated files are reproduced by docs/member_docs13.py, not edited by hand.",
]

SPECS = [
    {
        "name": "Alikhan Aiganym",
        "id": "24B031623",
        "area": "Gamification",
        "cells": [
            ("Gamification of the household habit: points, streaks, badges, a leaderboard "
             "and one family savings goal. Alikhan was absent, so the team completed this "
             "area on her behalf.",
             "Геймификация привычки семьи: баллы, серии, бейджи, доска и одна цель накоплений. "
             "Аликхан отсутствовала, поэтому команда выполнила эту часть за неё."),
            ("The score is recomputed from movements and is not stored in a points table. "
             "A day is capped at 10 movements. Streaks multiply daily points. A category kept "
             "inside its monthly limit gives every member the same 25-point bonus. Badges "
             "explain progress in English, Russian and Kazakh. This week's small follow-up is "
             "shareSummary in src/gamify.ts: it prepares one family-chat message from the same "
             "totals and leaderboard, but sends and copies nothing automatically.",
             "Счёт пересчитывается из движений и не хранится в таблице баллов. В день считается "
             "не больше 10 движений. Серия умножает баллы дня. Удержанный в лимите месяц даёт "
             "каждому одинаковые 25 баллов за семью. Бейджи объясняют прогресс на трёх языках. "
             "Небольшое улучшение этой недели - shareSummary в src/gamify.ts: он готовит одно "
             "сообщение для семейного чата из тех же итогов и доски, но сам ничего не отправляет "
             "и не копирует."),
            ("tests/gamification.ts: 25 passing cases. Demo for 2026-11: Aigerim 246 points, "
             "35 movements, 34 active days, 4 of 7 badges; Dias 235, 30, 29, 4 of 7; Madina 214, "
             "19, 19, 3 of 7. Seven kept budgets give 175 discipline points to each member. "
             "The viewer is absent from the board. Section 1 of docs/Task13_each_member_did_EN_RU.md.",
             "tests/gamification.ts: 25 зелёных кейсов. Демо за 2026-11: Аигерим 246 баллов, 35 "
             "движений, 34 дня, 4 бейджа из 7; Диас 235, 30, 29, 4 из 7; Мадина 214, 19, 19, 3 из 7. "
             "Семь удержанных лимитов дают по 175 баллов дисциплины. Viewer на доске нет. Раздел 1 "
             "в docs/Task13_each_member_did_EN_RU.md."),
            ("Add one small badge-progress animation and keep the scoring rules unchanged.",
             "Добавить одну небольшую анимацию прогресса бейджа, правила счёта не менять."),
            (DEFENCE + ": the family opens the Dashboard, reads its score and badges in its "
             "own language, and copies a summary only by an explicit action.",
             DEFENCE + ": семья открывает «Обзор», читает счёт и бейджи на своём языке и копирует "
             "сводку только явным действием."),
        ],
        "sentence": (
            "Our score is recomputed from movements, and the family summary is copied only when a person asks for it.",
            "Наш счёт пересчитывается из движений, а семейная сводка копируется только по явному действию человека.",
        ),
        "show": [
            "Dashboard: the score, seven badge bars, family goal and three leaderboard rows.",
            "Copy the family summary and show ordinary text, not an automatic message.",
            "Switch between Русский and Қазақша and read the badge names.",
        ],
        "dont": [
            "Do not say points are stored in the database: they are recomputed.",
            "Do not promise a rewards shop: badges are earned from recorded movements.",
        ],
    },
    {
        "name": "Almansur Baidildanov",
        "id": "24B031671",
        "area": "Application and Development",
        "cells": [
            ("Smart hints for the one-line transaction input.",
             "Умные подсказки для ввода одной строкой."),
            ("src/hints.ts reads only this family's history. A category or account needs at "
             "least two matching movements and a clear winner. A repeated exact description may "
             "suggest the usual amount. A tie offers nothing. Inactive categories, another "
             "family's rows and a wrong type are excluded. The parser still decides what the "
             "sentence means; a hint changes only the named field after an explicit press.",
             "src/hints.ts читает только историю этой семьи. Для категории или счёта нужно минимум "
             "два подходящих движения и явный лидер. Повторяющееся точное описание может подсказать "
             "обычную сумму. При равенстве подсказки нет. Выключенные категории, чужая семья и "
             "неверный тип исключаются. Значение фразы по-прежнему решает парсер; подсказка меняет "
             "только названное поле после явного нажатия."),
            ("tests/smart_hints.ts: 9 passing cases. The demo parses '12.11 4200 продукты каспи "
             "weekly shopping' as 2026-11-12, expense 4 200, Groceries and Cash wallet. History "
             "offers Kaspi Gold as the usual account with 3 supporting rows. Pressing it changes "
             "only the account and saves no movement. Section 2 of docs/Task13_each_member_did_EN_RU.md.",
             "tests/smart_hints.ts: 9 зелёных кейсов. Демо разбирает '12.11 4200 продукты каспи weekly "
             "shopping' как 2026-11-12, расход 4 200, Groceries и Cash wallet. История предлагает "
             "Kaspi Gold на основании 3 строк. Нажатие меняет только счёт и ничего не сохраняет. "
             "Раздел 2 в docs/Task13_each_member_did_EN_RU.md."),
            ("Add one hint for the most-used category and keep the same two-row evidence rule.",
             "Добавить одну подсказку для самой частой категории, правило двух строк сохранить."),
            (DEFENCE + ": one sentence becomes a draft, history offers a button, and only the "
             "person's press changes the draft.",
             DEFENCE + ": одна фраза становится черновиком, история предлагает кнопку, и только "
             "нажатие человека меняет черновик."),
        ],
        "sentence": (
            "Smart hints use this family's history, need a clear winner and change the draft only after an explicit press.",
            "Умные подсказки используют историю этой семьи, требуют явного лидера и меняют черновик только после нажатия.",
        ),
        "show": [
            "Transactions, One line per movement: type 12.11 4200 продукты каспи weekly shopping.",
            "Read the date, amount, category, account and note chips.",
            "Press the Kaspi Gold suggestion and show that only the account changes.",
        ],
        "dont": [
            "Do not call it a chatbot: it is a suggestion layer over the parser.",
            "Do not say one old row is enough: the rule requires two and a clear winner.",
        ],
    },
    {
        "name": "Ikmat Samal",
        "id": "24B031816",
        "area": "Systems Analysis and Requirements",
        "cells": [
            ("Remembered categories, manual category choice and visual statistics on the main page.",
             "Запоминание категории, ручной выбор категории и визуальная статистика на главной."),
            ("src/categoryMemory.ts stores the last explicit merchant category per family. A "
             "recalled category must still exist, be active and match the movement type. It fills "
             "a suggestion, never a silent import decision. Every held row can still be changed, "
             "and applyImportChoices rechecks family, activity, type, duplicates and row status "
             "before saving. The Dashboard now shows member and month selectors, role, status, "
             "income, expense, net, movements, active days, last activity, imported rows, top "
             "expense category and a compact income/expense bar.",
             "src/categoryMemory.ts хранит последнюю явно выбранную категорию продавца для семьи. "
             "Категория должна существовать, быть включённой и совпадать по типу. Память ставит "
             "предложение, но не принимает решение за импорт. Каждую отложенную строку можно "
             "изменить, а applyImportChoices перед сохранением повторно проверяет семью, активность, "
             "тип, дубли и состояние строки. На «Обзоре» есть выбор участника и месяца, роль, статус, "
             "приход, расход, итог, движения, активные дни, последняя дата, импорт, главная категория "
             "расходов и компактная полоса прихода и расхода."),
            ("tests/category_memory.ts: 8 passing cases. tests/personal_stats.ts: 8. Browser: "
             "Halyk .xlsx gives 10 new, 0 duplicate, 2 needing a category and 0 unreadable. Utilities "
             "was chosen manually and recalled after closing and reopening the same file. No import "
             "was committed, so the demo stays at 84 movements. Aigerim for 2026-11: active, income "
             "367 200, expense 53 300, net 313 900, 5 movements, 4 days, 87% income share. Section 3 "
             "of docs/Task13_each_member_did_EN_RU.md.",
             "tests/category_memory.ts: 8 зелёных кейсов. tests/personal_stats.ts: 8. Браузер: Halyk "
             ".xlsx даёт 10 новых, 0 дублей, 2 без категории и 0 нечитаемых. Utilities выбрали вручную "
             "и вспомнили после закрытия и повторного открытия файла. Импорт не сохраняли, поэтому "
             "демо остаётся на 84 движениях. Аигерим за 2026-11: активна, приход 367 200, расход 53 300, "
             "итог 313 900, 5 движений, 4 дня, доля прихода 87%. Раздел 3 в "
             "docs/Task13_each_member_did_EN_RU.md."),
            ("Add one small monthly category bar to the existing personal statistics card.",
             "Добавить одну небольшую полосу категорий за месяц в существующую карточку статистики."),
            (DEFENCE + ": a repeated merchant gets a remembered suggestion, the person can change "
             "it, and the main page shows the selected member's real month.",
             DEFENCE + ": повторный продавец получает предложение из памяти, человек может его "
             "изменить, а главная показывает реальный месяц выбранного участника."),
        ],
        "sentence": (
            "The chosen category is remembered per family, every import row can still be changed, and the main page shows the member's real monthly result.",
            "Выбранная категория запоминается для семьи, каждую строку импорта можно изменить, а главная показывает реальный месяц участника.",
        ),
        "show": [
            "Dashboard: change member and month, read status, totals and the income/expense bar.",
            "Import the Halyk sample and choose Utilities for a held row.",
            "Close and reopen the same file, show Utilities recalled, then close without saving.",
        ],
        "dont": [
            "Do not say memory classifies an import silently: it only fills a suggestion.",
            "Do not say memory is shared across families: the storage key contains family id.",
        ],
    },
    {
        "name": "Azamat Abilda",
        "id": "24B031594",
        "area": "Architecture and Security",
        "cells": [
            ("Protection between families and a safe joining flow by invite code.",
             "Защита между семьями и безопасное добавление по коду приглашения."),
            ("familyDb narrows every table before screens and search read it. TxRow checks the "
             "movement's own family. canActInFamily guards category, account, member, role, budget "
             "and tag mutations before local state or outbox changes. Updates preserve category "
             "identity, the store keeps one owner per family, and import preview, commit and "
             "duplicates require the current session. Joining has a dedicated lookup, safe family "
             "card, real member count, owner check and clear server error. invite_family returns "
             "only a small card and never members, email addresses or money.",
             "familyDb сужает каждую таблицу до чтения экранами и поиском. TxRow проверяет семью "
             "самого движения. canActInFamily защищает категории, счета, участников, роли, бюджеты "
             "и теги до изменения состояния и outbox. Обновление сохраняет id категории, в store "
             "остаётся один owner на семью, а предпросмотр импорта, сохранение и дубли требуют текущую "
             "сессию. Вход получил отдельный поиск, безопасную карточку, реальное число участников, "
             "проверку owner и понятную ошибку сервера. invite_family отдаёт только небольшую "
             "карточку и никогда не отдаёт участников, email или деньги."),
            ("tests/family_scope.ts: 15 passing cases across family scope and family access. Demo: "
             "3 board members for the selected family and 0 for an unknown family. All 20 live checks "
             "pass against real PostgreSQL, including the anonymous invite lookup. Local browser: "
             "F0008 finds Serik family; F9999 returns no card and creates no account. Section 4 of "
             "docs/Task13_each_member_did_EN_RU.md.",
             "tests/family_scope.ts: 15 зелёных кейсов по области семьи и правам. Демо: 3 участника "
             "доски для выбранной семьи и 0 для неизвестной. Все 20 живых проверок проходят против "
             "реального PostgreSQL, включая анонимный поиск приглашения. Локальный браузер: F0008 "
             "находит Serik family; F9999 не показывает карточку и не создаёт аккаунт. Раздел 4 в "
             "docs/Task13_each_member_did_EN_RU.md."),
            ("Add a copy-invite-code button on the family card.",
             "Добавить кнопку копирования кода приглашения на карточке семьи."),
            (DEFENCE + ": one household cannot read, write or alter another household's rows, and "
             "a code lookup returns only the safe joining card.",
             DEFENCE + ": одно семейство не может читать, записывать или менять строки другого, а "
             "поиск по коду возвращает только безопасную карточку входа."),
        ],
        "sentence": (
            "Every screen and every store mutation asks which family and which role, and joining by code returns a safe card instead of private family data.",
            "Каждый экран и каждая операция store спрашивают, какая семья и какая роль, а вход по коду возвращает безопасную карточку вместо личных данных семьи.",
        ),
        "show": [
            "Run npm test and read the family scope and family access groups.",
            "Open Join with a code and show the safe family card for F0008.",
            "Show an unknown code gives an honest error and creates no account.",
        ],
        "dont": [
            "Do not claim browser visual verification when only DOM structure was checked.",
            "Do not say the interface is the only protection: PostgreSQL RLS remains decisive.",
        ],
    },
    {
        "name": "Arman Nurmakhanbetov",
        "id": "24B031935",
        "area": "Data and Database, deployment",
        "cells": [
            ("Personal status/statistics for one user and one verified publication batch.",
             "Личный статус и статистика одного пользователя и одна проверенная публикация."),
            ("src/personalStats.ts counts only the selected member, selected month, member's "
             "family and createdBy. Active means at least one movement in the month. New means "
             "joined in that month with no movements. Everyone else is inactive. A viewer gets a "
             "zero row. The Dashboard shows income, expense, net, movements, imported rows, active "
             "days, last activity, top expense category and a visual income/expense split in all "
             "three interface languages. Publication started only after all 238 live checks passed. "
             "Netlify deploy 6b048db6ef1f6dd21e905e58 is live; the same dist is ready for InfinityFree.",
             "src/personalStats.ts считает только выбранного участника, выбранный месяц, его семью "
             "и createdBy. Активный - есть хотя бы одно движение за месяц. Новый - присоединился в "
             "этом месяце и ещё не записал. Остальные неактивны. Viewer получает нулевую строку. "
             "На «Обзоре» видны приход, расход, итог, движения, импорт, активные дни, последняя дата, "
             "главная категория расходов и визуальное соотношение прихода и расхода на трёх языках. "
             "Публикация началась только после 238 зелёных живых проверок. Netlify-деплой "
             "6b048db6ef1f6dd21e905e58 живой, та же dist готова для InfinityFree."),
            ("tests/personal_stats.ts: 8 passing cases, including family and author isolation, "
             "viewer totals, unknown users, statuses, imported rows and top-category sums. Complete "
             "offline suite: 218 passed, 0 failed. Lint: 0 errors, 8 warnings. Build: 414.70 kB "
             "JavaScript, 128.48 kB gzipped; 16.39 kB CSS, 4.07 kB gzipped. Live: 238 passed, "
             "0 failed. The public Netlify page loads the new card and asset filenames. Section 5 of "
             "docs/Task13_each_member_did_EN_RU.md.",
             "tests/personal_stats.ts: 8 зелёных кейсов, включая изоляцию по семье и автору, суммы "
             "viewer, неизвестного участника, статусы, импорт и сумму главной категории. Полная "
             "офлайн-сюита: 218 пройдено, 0 падений. Линтер: 0 ошибок, 8 предупреждений. Сборка: "
             "414.70 kB JavaScript, 128.48 kB в gzip; 16.39 kB CSS, 4.07 kB. Живая сюита: "
             "238 пройдено, 0 падений. Публичная страница Netlify загружает новую карточку и новые "
             "имена файлов. Раздел 5 в docs/Task13_each_member_did_EN_RU.md."),
            ("Check both public links from a phone after the verified batch is published and keep "
             "the same build on both hosts.",
             "После публикации проверенной партии открыть обе ссылки с телефона и держать на обоих "
             "хостах одну сборку."),
            (DEFENCE + ": the selected member's month is visible and correct, and both public hosts "
             "serve the same build only after the live database check is green.",
             DEFENCE + ": месяц выбранного участника виден и считается верно, а оба публичных хоста "
             "отдают одну сборку только после зелёной живой проверки базы."),
        ],
        "sentence": (
            "Personal statistics count only the selected member and month, and the verified build reached Netlify only after all 238 live checks passed.",
            "Личная статистика считает только выбранного участника и месяц, а проверенная сборка вышла на Netlify только после 238 зелёных живых проверок.",
        ),
        "show": [
            "Dashboard: choose a member and month, show status and totals, then select the viewer.",
            "Run npm test and read the final 218 passed, 0 failed line.",
            "Open the public Netlify address and confirm the new card and asset filenames.",
            "After the InfinityFree login, upload the same dist and check its public address.",
        ],
        "dont": [
            "Do not claim InfinityFree serves the new batch before its upload is verified.",
            "Do not say offline demo data and cloud data are the same ledger.",
        ],
    },
]


def build(spec):
    doc = Document()
    doc.styles["Normal"].font.name = "Calibri"
    doc.styles["Normal"].font.size = Pt(11)

    doc.add_heading(f"Task 13 weekly check · {spec['name']}", level=0)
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

    path = os.path.join(OUT, f"Task13_weekly_check_{spec['id']}.docx")
    doc.save(path)
    return path


if __name__ == "__main__":
    for spec in SPECS:
        print(build(spec))
