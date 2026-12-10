"""
Builds the file-by-file guide (Word) + the source zip of the whole project.

    python docs/file_guide.py

Writes: Desktop\\Защита_team4\\FamilyBudgetTracker_File_Guide.docx
        Desktop\\Защита_team4\\family-budget-tracker-site.zip
The zip excludes node_modules, .git, .build, dist, supabase/.temp, .netlify
and .env.local (secrets never leave the laptop).
"""
import os
import zipfile
from docx import Document
from docx.shared import Pt, Inches, RGBColor
from docx.oxml.ns import qn
from docx.oxml import OxmlElement

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUTDIR = r"C:\Users\Arman\Desktop\Защита_team4"
OUT_DOCX = os.path.join(OUTDIR, "FamilyBudgetTracker_File_Guide.docx")
OUT_ZIP = os.path.join(OUTDIR, "family-budget-tracker-site.zip")

INK = RGBColor(0x0F, 0x17, 0x2A)
HEAD = RGBColor(0x1D, 0x4E, 0xD8)
MUT = RGBColor(0x64, 0x74, 0x8B)

EXCLUDE_DIRS = {"node_modules", ".git", ".build", "dist", ".netlify", ".temp", "__pycache__"}
EXCLUDE_FILES = {".env.local"}


def lines_of(rel):
    try:
        with open(os.path.join(ROOT, rel), encoding="utf8", errors="replace") as f:
            return sum(1 for _ in f)
    except OSError:
        return 0


def collect():
    out = []
    for dirpath, dirnames, filenames in os.walk(ROOT):
        dirnames[:] = [d for d in dirnames if d not in EXCLUDE_DIRS]
        for fn in filenames:
            rel = os.path.relpath(os.path.join(dirpath, fn), ROOT).replace("\\", "/")
            if rel in EXCLUDE_FILES:
                continue
            if rel.startswith("docs/defence") and fn.endswith(".docx"):
                continue  # weekly defence docs live on GitHub, not in the handoff zip
            out.append(rel)
    return sorted(out)


def p(doc, text, size=11, bold=False, color=None, space_after=6, italic=False):
    par = doc.add_paragraph()
    run = par.add_run(text)
    run.font.size = Pt(size)
    run.bold = bold
    run.italic = italic
    if color:
        run.font.color.rgb = color
    par.paragraph_format.space_after = Pt(space_after)


def h(doc, level, text):
    head = doc.add_heading(text, level=level)
    for run in head.runs:
        run.font.color.rgb = HEAD


def table(doc, headers, rows, widths=None, font=9.5):
    t = doc.add_table(rows=1, cols=len(headers))
    t.style = "Light Grid Accent 1"
    for i, hd in enumerate(headers):
        cell = t.rows[0].cells[i]
        cell.text = ""
        run = cell.paragraphs[0].add_run(hd)
        run.bold = True
        run.font.size = Pt(font)
    for row in rows:
        cells = t.add_row().cells
        for i, val in enumerate(row):
            cells[i].text = ""
            run = cells[i].paragraphs[0].add_run(str(val))
            run.font.size = Pt(font)
    if widths:
        for i, w in enumerate(widths):
            for r in t.rows:
                r.cells[i].width = Inches(w)
    doc.add_paragraph().paragraph_format.space_after = Pt(2)


def insert_toc(doc):
    par = doc.add_paragraph()
    fld = OxmlElement("w:fldSimple")
    fld.set(qn("w:instr"), r'TOC \o "1-1" \h \z \u')
    run = OxmlElement("w:r")
    text = OxmlElement("w:t")
    text.text = "(в Word: правый клик → Update Field)"
    run.append(text)
    fld.append(run)
    par._p.append(fld)


doc = Document()
for section in doc.sections:
    section.top_margin = Inches(0.6)
    section.bottom_margin = Inches(0.6)
    section.left_margin = Inches(0.7)
    section.right_margin = Inches(0.7)
doc.styles["Normal"].font.name = "Calibri"
doc.styles["Normal"].font.size = Pt(10.5)

p(doc, "FAMILY BUDGET TRACKER — КАРТА ПРОЕКТА", 22, bold=True, color=HEAD)
p(doc, "Каждый файл: сколько строк, что внутри, чья это часть. Всё по факту из архива family-budget-tracker-site.zip (исходники, 13 700+ строк кода и тестов).", 11, color=MUT, space_after=12)
insert_toc(doc)

h(doc, 1, "Как устроен проект сверху вниз")
p(doc, "Читается как бутерброд: index.html запускает main.tsx → App.tsx рисует рамку (шапка, вкладки, подвал) → store.tsx держит все данные и все правила → views.tsx рисует экраны из этих данных → мелкие модули (overspend, activity, hints…) делают одну обещанную фичу каждый → remote.ts уносит изменения в Supabase, а без сети всё живёт в localStorage. Тесты (tests/) дёргают ровно эти же функции, поэтому «тест зелёный» означает «кнопка на сайте работает».")

# ---------------------------------------------------------------- src
h(doc, 1, "src/ — приложение (то, что пользователь видит и трогает)")
src_rows = [
    ("main.tsx", "Точка входа: монтирует React и стили. Первая строка, которая вообще исполняется."),
    ("App.tsx", "Каркас: шапка с ₸ и переключателем языков, вкладки Dashboard/Transactions/Budgets/Reports/Admin, подвал «Running on built-in data…», маршрутизация логин-или-приложение."),
    ("store.tsx", "Сердце, 1162 строки: контекст, все действия (добавить/править/удалить движение, категории, счета, бюджеты, теги, участников), регистрация и вход, облачный коннект, outbox-очередь, проверка прав canActInFamily, сообщения. Любая кнопка на любом экране приходит сюда."),
    ("views.tsx", "2351 строка, все экраны: Login + RegisterPanel (Азамат), форма движения и overspend-плашка (Икмат), одна строка и подсказки (Альмансур), бейджи и лидерборд (Аликхан), Admin с матрицей ролей и Member activity (Арман), поиск, импорт, отчёты."),
    ("ui.tsx", "Мелкие кирпичики интерфейса: Card, Badge, Button, Stat, Field. Экраны собраны из них."),
    ("types.ts", "Модель данных (интерфейсы DB, Transaction, Budget…), список ролей, матрица PERMISSIONS (9 действий × 4 роли) — источник правды и для экрана, и для тестов."),
    ("access.ts", "9 строк, но важные: canActInFamily (сессия + семья + разрешение) и countFamilyOwners (владелец в семье один)."),
    ("i18n.ts", "1143 строки: три словаря en/ru/kk, ~380 ключей каждый. Любая надпись на экране живёт здесь; переключение языка мгновенно перекрашивает весь интерфейс."),
    ("index.css", "1466 строк стилей: тёмная тема, карточки, warn-chip (янтарная плашка), badge-fill (анимация бейджей), полоски категорий, адаптив."),
    ("seed.ts", "Детерминированный демо-датасет: Serik family, 4 участника, 84 движения, 42 бюджета, 10 категорий, 4 счета, 6 тегов, код F0008. Тот самый «built-in data»."),
    ("selectors.ts", "Вычисляемые числа: балансы, позиция каждого бюджета (used/limit/процент), familyDb — «только моя семья» для любого запроса."),
    ("filters.ts", "Движок фильтра транзакций: даты, тип, категория, участник, тег, сумма, слова, состояние бюджета, пресеты («Over budget», «Big spendings»…)."),
    ("dedupe.ts", "Детектор дублей: «отпечаток» движения (дата+сумма+категория) и карточка Double entries."),
    ("shops.ts", "Список магазинов для отчётов: категории магазинов списком, вторая половина обещания Икмат."),
    ("import.ts", "535 строк: распознавание формата выписки (Kaspi/Halyk/generic), разбор построчно, предпросмотр с решениями, дедупликация при коммите, overspend по строкам файла."),
    ("xlsx.ts", "451 строка: читалка XLSX своими руками (сжатие fflate, разбор OOXML) — без единой библиотки для таблиц."),
    ("oneLine.ts", "Парсер строки «12.11 4200 Zhorjian mystery store»: дата (включая today/yesterday), сумма, магазин, категория, счёт; черновик с чипами и «Still missing»."),
    ("hints.ts", "Подсказки Альмансура: магазин→категория из истории, «самая частая категория» (правило двух записей и явного лидера), подстановка только по нажатию."),
    ("categoryMemory.ts", "Память категорий: запомнил, что Magnum — продукты, в следующий раз подставит само. Ключ fbt.category-memory.v1:<familyId>."),
    ("overspend.ts", "Фича Икмат: overspendWarning (строгое превышение, исключение правки своей строки), categoryBudgetState, importOverspendReport — накопление по порядку файла."),
    ("activity.ts", "Фича Арман: часы простоя (последнее движение vs последний вход, fbt.activity.v1), уровни active/long silence/dormant, пороги 30/90, retentionDue."),
    ("gamify.ts", "Фича Аликхан: очки (2 за запись, максимум 10/день, 1.5× за 3-й день серии, 2× за неделю, 25 за удержанный лимит), бейджи, лидерборд пишущих."),
    ("personalStats.ts", "Карточка Member statistics: один участник × один месяц — доходы, расходы, записи, топ категорий, активные дни."),
    ("register.ts", "Правила регистрации/входа: чек-лист из 8 проверок, генерация invite-кода, householdsFromDb/mergeHouseholds (список семей на устройстве с метками local/cloud), householdByCode."),
    ("remote.ts", "Клиент облака Азамат: чтение/запись через PostgREST, RPC register_family/join_family/invite_family/import_movements, GoTrue: логин, восстановление parseRecoveryLink/verifyRecoveryToken, setPassword, logout."),
    ("samples.ts", "Синтетические выписки для кнопки импорта (Kaspi с двойным чеком, Halyk, generic) — чтобы показывать импорт без чужих данных."),
    ("assets/", "hero.png, react.svg, vite.svg — картинки-наследия шаблона Vite, продукт на них не держится."),
]
table(doc, ["Файл", "Что внутри"], [(f"src/{n}", d) for n, d in src_rows], widths=[1.7, 5.3])

# ---------------------------------------------------------------- tests
h(doc, 1, "tests/ — 245 офлайн-проверок + 20 живых (это аргументы на защите)")
tests_rows = [
    ("harness.ts", "Самодельный минираннер: esbuild собирает все сюиты в один модуль, Node гоняет его и печатает таблицу, которую может прочитать преподаватель. Никакого Jest."),
    ("index.ts", "Реестр сюжетов: что куда подключено."),
    ("role_security.ts", "Матрица PERMISSIONS: каждая роль × каждое действие, сверяется с экраном."),
    ("filter_checklist.ts", "Фильтры и пресеты (Аликхан: регресс-чеклист)."),
    ("bank_import.ts", "Импорт Kaspi/Halyk/generic: формат, строки, решения."),
    ("xlsx_statements.ts", "423 строки: разбор настоящих XLSX-выписок по байтам."),
    ("duplicate_control.ts", "Дубликаты: двойной чек Magnum не проходит дважды (Альмансур)."),
    ("family_scope.ts", "familyDb: чужие строки не попадают в выборку."),
    ("registration_checks.ts", "Все 8 правил регистрации + join по коду."),
    ("one_line.ts", "Парсер одной строки: даты-слова, суммы с пробелами, категории."),
    ("smart_hints.ts", "Подсказки магазина и самой частой категории."),
    ("category_memory.ts", "Память категорий по магазину."),
    ("shops.ts", "Список магазинов в отчёте."),
    ("gamification.ts", "327 строк: очки, серии, лимит 10/день, бейджи, лидерборд."),
    ("overspend.ts", "8 кейсов Икмат: строгое >, доходы молчат, октябрь не давит ноябрь, накопление в импорте."),
    ("activity.ts", "8 кейсов Арман: 29/30/89/90 дней, guard-удаление, входы с устройства."),
    ("password_flow.ts", "7 кейсов Азамат: формы recovery-ссылок, смена пароля, assertions к store."),
    ("personal_stats.ts", "Личная статистика участника за месяц."),
    ("rls_live.ts", "20 ПРОВЕРОК НА ЖИВОЙ БАЗЕ: чужие токены получают пустоту/42501, RPC работают, демо-семья F0008 цела. Гоняется npm run test:live."),
    ("fixtures.ts", "Общие тестовые данные."),
]
table(doc, ["Файл", "Что доказывает"], [(f"tests/{n}", d) for n, d in tests_rows], widths=[1.9, 5.1])

# ---------------------------------------------------------------- supabase + seed
h(doc, 1, "supabase/ и seed/ — база данных")
table(doc, ["Файл", "Что внутри"],
      [("supabase/schema.sql (744 стр.)", "ВСЯ база одним скриптом: 9 таблиц, проверки (amount > 0, тип категории = тип движения), уникальности, триггер баланса, 4 RPC (register_family, join_family, invite_family, import_movements), 18 политик RLS, helper current_family_id()"),
       ("supabase/seed.sql (254 стр.)", "Демо-данные в public-схеме: семья Serik, участники, категории, счета, движения, бюджеты"),
       ("supabase/migrations/20261123_invite_family.sql", "RPC invite_family: карточка семьи по коду без утечки данных"),
       ("supabase/migrations/20261124_restore_demo_invite.sql", "Вернула демо-семье код F0008 (после сида колонка была NULL)"),
       ("supabase/auth_demo_users.sql", "Четыре аккаунта GoTrue для демо-семьи: как вставить их вручную, чтобы GoTrue не падал (instance_id + пустые строки токенов), пароль — заглушка REPLACE_WITH_CLASSROOM_PASSWORD"),
       ("supabase/auth_diagnose.sql", "Диагностика auth.users: что и почему не пускало логин"),
       ("seed/demo-data.json (1875 стр.)", "Тот же демо-датасет машиночитаемо: генерируется npm run export:seed, читается тестами и документацией")],
      widths=[2.3, 4.7])

# ---------------------------------------------------------------- scripts
h(doc, 1, "scripts/ — чем всё это считать и собирать")
table(doc, ["Файл", "Что делает"],
      [("scripts/stats.ts (261 стр.)", "npm run docs:stats — считает ВСЕ числа для документов из реального приложения: бюджеты, подсказки, активность. Ни одно число в отчётах не придумано"),
       ("scripts/export-sql.mjs + seed-bundle.ts", "npm run export:sql — дамп демо-данных в SQL"),
       ("scripts/export-seed.mjs", "npm run export:seed — демо-данные в JSON"),
       ("scripts/export-fixtures.ts", "выписки-примеры в docs/fixtures"),
       ("scripts/inline-demo.mjs", "собирает FamilyBudgetTracker_offline_demo.html — сайт одним файлом"),
       ("scripts/tour_driver.mjs (196 стр.)", "гоняет headless Chrome по всему продукту и снимает 22 кадра для книги-экскурсии"),
       ("scripts/kill-sql-server.ps1", "убивает локальный sql-процесс, если тест застрял")],
      widths=[2.3, 4.7])

# ---------------------------------------------------------------- docs + root
h(doc, 1, "docs/ — документы и картинки, и корневые конфиги")
table(doc, ["Файл", "Что это"],
      [("docs/diagrams.py", "рисует erd.png, use_cases.png, architecture.png — все три диаграммы из кода, обновляются одной командой"),
       ("docs/final_handbook.py", "генератор хендбука защиты (FamilyBudgetTracker_Defence_Handbook.docx)"),
       ("docs/final_tour_doc.py", "генератор книги-экскурсии (FamilyBudgetTracker_Product_Tour.docx)"),
       ("docs/file_guide.py", "эта самая карта проекта + сборка zip"),
       ("docs/endterm_fill_templates.py", "заполнял шаблоны препода для end-term (DOCX→PDF)"),
       ("docs/member_docs*.py, task09_doc.py, endterm_reports.py", "генераторы недельных отчётов по участникам"),
       ("docs/img/, docs/final_shots/, docs/tour_shots/", "диаграммы и живые скриншоты (7 кадров финальной сборки + 22 кадра экскурсии)"),
       ("docs/fixtures/", "примеры выписок: kaspi.csv/xlsx, halyk.csv/xlsx, freedom, generic — те же файлы читает импорт"),
       ("docs/endterm/, docs/contributions/, docs/*.md", "тексты: aim/objectives, конкуренты, SWOT, use-case, ER, доказательства RLS, разбор импорта, требования задач 9–11, вклад каждого"),
       ("README.md", "витрина репо: что, как запустить, таблица вклада, ссылки"),
       ("AI_USAGE.md", "честная запись курса: какой ассистент использовался, что проверяли люди"),
       (".env.example", "шаблон: VITE_SUPABASE_URL/ANON_KEY. Реальный .env.local НИКОГДА не попадает в репо и в zip"),
       ("package.json", "команды проекта: dev/build/lint/test/test:live/export:*/docs:*"),
       ("vite.config.ts, tsconfig*.json, netlify.toml, .oxlintrc.json", "сборка, типы, хостинг, линтер"),
       ("index.html, public/", "точка входа HTML и иконки"),
       ("FamilyBudgetTracker_offline_demo.html", "весь сайт в одном файле — показывать можно даже с флешки")],
      widths=[2.4, 4.6])

h(doc, 1, "Правила архива")
p(doc, "В zip нет: node_modules (ставится npm install), .git (история на GitHub), dist и .build (пересобираются), .env.local (секреты не живут в архивах — так требует преподаватель). Есть: весь код, тесты, база, скрипты, документы и картинки. Развернул → npm install → npm test → 245 passed.")

doc.save(OUT_DOCX)
print("guide saved", OUT_DOCX)

files = collect()
with zipfile.ZipFile(OUT_ZIP, "w", zipfile.ZIP_DEFLATED) as z:
    for rel in files:
        z.write(os.path.join(ROOT, rel), "family-budget-tracker/" + rel)
print("zip saved", OUT_ZIP, "files:", len(files))
bad = [n for n in zipfile.ZipFile(OUT_ZIP).namelist() if "env.local" in n or "node_modules" in n or "/.git/" in n]
print("leak check:", bad or "clean")
