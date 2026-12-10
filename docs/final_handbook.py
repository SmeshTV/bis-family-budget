"""
Builds the Team 4 defence handbook (Word) for the Family Budget Tracker final.

    python docs/final_handbook.py

Reads: docs/img/*.png (diagrams), docs/final_shots/*.png (live screenshots).
Writes: Desktop\\FamilyBudgetTracker_Defence_Handbook.docx
"""
import os
import struct
from docx import Document
from docx.shared import Pt, Inches, RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml.ns import qn
from docx.oxml import OxmlElement

HERE = os.path.dirname(os.path.abspath(__file__))
IMG = os.path.join(HERE, "img")
SHOTS = os.path.join(HERE, "final_shots")
OUT = r"C:\Users\Arman\Desktop\FamilyBudgetTracker_Defence_Handbook.docx"

INK = RGBColor(0x0F, 0x17, 0x2A)
HEAD = RGBColor(0x1D, 0x4E, 0xD8)
MUT = RGBColor(0x64, 0x74, 0x8B)


def png_size(path):
    with open(path, "rb") as f:
        head = f.read(24)
    w, h = struct.unpack(">II", head[16:24])
    return w, h


def add_image(doc, path, width_in=6.0, max_h_in=8.6):
    w_px, h_px = png_size(path)
    ratio = h_px / w_px
    w = width_in
    if w * ratio > max_h_in:
        w = max_h_in / ratio
    doc.add_picture(path, width=Inches(w))
    doc.paragraphs[-1].alignment = WD_ALIGN_PARAGRAPH.CENTER


def p(doc, text, size=11, bold=False, color=None, space_after=6, italic=False):
    par = doc.add_paragraph()
    run = par.add_run(text)
    run.font.size = Pt(size)
    run.bold = bold
    run.italic = italic
    if color:
        run.font.color.rgb = color
    par.paragraph_format.space_after = Pt(space_after)
    return par


def quote(doc, ru, en):
    par = doc.add_paragraph()
    r1 = par.add_run("Сказать по-русски: ")
    r1.bold = True
    r1.font.size = Pt(10.5)
    r2 = par.add_run("«" + ru + "»")
    r2.font.size = Pt(10.5)
    par.paragraph_format.space_after = Pt(2)
    par = doc.add_paragraph()
    r1 = par.add_run("Сказать по-английски: ")
    r1.bold = True
    r1.font.size = Pt(10.5)
    r2 = par.add_run('"' + en + '"')
    r2.font.size = Pt(10.5)
    r2.italic = True
    par.paragraph_format.space_after = Pt(10)


def table(doc, headers, rows, widths=None):
    t = doc.add_table(rows=1, cols=len(headers))
    t.style = "Light Grid Accent 1"
    for i, h in enumerate(headers):
        cell = t.rows[0].cells[i]
        cell.text = ""
        run = cell.paragraphs[0].add_run(h)
        run.bold = True
        run.font.size = Pt(10)
    for row in rows:
        cells = t.add_row().cells
        for i, val in enumerate(row):
            cells[i].text = ""
            run = cells[i].paragraphs[0].add_run(str(val))
            run.font.size = Pt(10)
    if widths:
        for i, w in enumerate(widths):
            for row in t.rows:
                row.cells[i].width = Inches(w)
    doc.add_paragraph().paragraph_format.space_after = Pt(2)


def insert_toc(doc):
    par = doc.add_paragraph()
    fld = OxmlElement("w:fldSimple")
    fld.set(qn("w:instr"), r'TOC \o "1-2" \h \z \u')
    run = OxmlElement("w:r")
    text = OxmlElement("w:t")
    text.text = "(в Word: правый клик по оглавлению → Update Field)"
    run.append(text)
    fld.append(run)
    par._p.append(fld)


def h(doc, level, text):
    head = doc.add_heading(text, level=level)
    for run in head.runs:
        run.font.color.rgb = HEAD
    return head


doc = Document()
for section in doc.sections:
    section.top_margin = Inches(0.7)
    section.bottom_margin = Inches(0.7)
    section.left_margin = Inches(0.8)
    section.right_margin = Inches(0.8)
style = doc.styles["Normal"]
style.font.name = "Calibri"
style.font.size = Pt(11)

# ------------------------------------------------------------------ title
p(doc, "FAMILY BUDGET TRACKER", 26, bold=True, color=HEAD, space_after=2)
p(doc, "Хендбук защиты · Team 4 · INFT3107 Basics of Information Systems", 14, color=INK, space_after=2)
p(doc, "Лекция 15-й недели, четверг 8:00–11:00 · сдача файлов 20 декабря онлайн", 11, color=MUT, space_after=2)
p(doc, "Сайт: https://kbtu-family-budget.netlify.app · репо: github.com/SmeshTV/bis-family-budget · демо-код семьи: F0008", 11, color=MUT, space_after=18)
p(doc, "Это единственный документ, который нужно прочитать всей команде один раз. После него каждый знает весь проект, а не только свою часть, и готов к любому вопросу.", 11, italic=True, space_after=24)

h(doc, 1, "Оглавление: что в какой главе")
table(doc,
      ["Глава", "Что там", "Кому обязательно"],
      [
       ["1. Проект в одной странице", "зачем, что умеет, проверенные числа", "всем"],
       ["2. Команда и роли", "кто сделал, чей коммит, кто что обязан знать", "всем, особенно своя строка"],
       ["3. Как строился проект", "этапы, стек, архитектура, путь данных", "всем"],
       ["4. База данных", "9 таблиц по полям, ключи, RLS, RPC, миграции", "всем; Арману глубоко"],
       ["5. Функции со скриншотами", "каждая фича: как показать, где код, что сказать", "каждому свою + пробег по чужим"],
       ["6. Презентация по слайдам", "13 слайдов, кто говорит, английские фразы", "каждому свой слайд"],
       ["7. Демо по минутам", "сценарий 10 минут, фразы RU/EN", "всем"],
       ["8. Backup-видео", "как снять за один дубль", "всем"],
       ["9. Q&A: 14 вопросов", "готовые ответы по нашей системе", "всем наизусть"],
       ["10. Чек-лист дня защиты", "что открыть, что проверить, план при сбое", "Арману вести"],
      ], widths=[1.6, 3.6, 1.6])
insert_toc(doc)

# ------------------------------------------------------------------ ch1
h(doc, 1, "Глава 1. Проект в одной странице")
p(doc, "Family Budget Tracker — информационная система для одной семьи: все участники ведут общий бюджет в тенге. Один человек записывает движение (расход или приход), и система мгновенно пересчитывает балансы счетов, положение месячных лимитов по категориям, отчёты и личную статистику каждого. Интерфейс полностью переведён на английский, русский и казахский. Данные изолированы по семьям на уровне PostgreSQL: чужая семья не прочитает и не изменит ни одной строки, даже имея валидный токен.")
p(doc, "Что важно для оценки (всё проверено реальными запусками, а не на глаз):", bold=True)
table(doc, ["Что", "Число", "Откуда"],
      [["Офлайн-тесты", "245 passed, 0 failed", "npm test"],
       ["Живые тесты против реальной базы", "265 passed, 0 failed", "npm run test:live"],
       ["Линт", "0 errors, 8 warnings", "npm run lint"],
       ["Размер сборки", "438.80 kB JS", "npm run build"],
       ["RLS-политик в базе", "18", "supabase/migrations"],
       ["Таблиц", "9", "ER-диаграмма"],
       ["Языков интерфейса", "3 (EN/RU/KK)", "src/i18n.ts"],
       ["Ролей", "4 (owner/admin/member/viewer)", "матрица PERMISSIONS"]])
p(doc, "Три вещи, которые отличают нас от обычных бюджет-приложений: семья, а не человек (роли и изоляция); система работает вообще без сети (офлайн-режим с очередью синхронизации); предупреждение о превышении лимита срабатывает до записи строки, а не после.")

# ------------------------------------------------------------------ ch2
h(doc, 1, "Глава 2. Команда и роли")
table(doc, ["Участник", "ID", "GitHub", "Что сделал", "Коммит"],
      [["Alikhan Aiganym", "24B031623", "@AiganymAlikhan", "геймификация: очки, серии, бейджи с анимацией, лидерборд, цель семьи, копирование сводки", "b8dc297"],
       ["Almansur Baidildanov", "24B031671", "@Almansur077", "умный ввод: парсер одной строки, подсказки категорий по магазину, подсказка «самая частая категория», карточка личной статистики", "969527f"],
       ["Ikmat Samal", "24B031816", "@Ikmatsamal", "предупреждение о превышении месячного лимита: в форме, в черновике одной строки и в предпросмотре импорта", "4f794eb"],
       ["Azamat Abilda", "24B031594", "@naaupoakamai", "аккаунты: регистрация с живыми проверками, вход по invite-коду, забытый и сменённый пароль через Supabase Auth", "9d17aa4"],
       ["Arman Nurmakhanbetov", "24B031935", "@SmeshTV", "часы активности участников с предупреждением на 30 дней и guarded-удалением данных на 90; интеграция, живые RLS-тесты, хостинг", "0b2e591, c480c0b"]],
      widths=[1.35, 0.85, 1.25, 2.6, 0.85])
p(doc, "Правило оценки: вопросы случайные и могут быть про ЛЮБУЮ часть системы. Минимум для каждого: своя фича в деталях (показать код), чужие фичи на уровне «что делает, как показать, где лежит», база и архитектура на уровне глав 3–4.", bold=True)

# ------------------------------------------------------------------ ch3
h(doc, 1, "Глава 3. Как строился проект")
p(doc, "Этапы, в которых реально жил проект:")
table(doc, ["Этап", "Что случилось"],
      [["Каркас", "React 19 + Vite + TypeScript, детерминированный демо-датасет в localStorage, кастомный тест-раннер на esbuild (без Jest)"],
       ["Доменная модель", "9 таблиц с family_id в каждой, RPC register_family/join_family/invite_family, 18 RLS-политик"],
       ["Облако", "Supabase PostgreSQL (проект kbtu-family-budget), GoTrue для авторизации, PostgREST для данных, outbox-очередь для офлайн-записей"],
       ["Фичи по обещаниям", "см. глава 5 — каждая с собственным набором тестов"],
       ["Финальный батч", "overspend + пароли + активность + закрытые старые обещания: 245/265 тестов, залито на Netlify"],
       ["Документы", "ERD/use-case/архитектура (docs/diagrams.py), отчёты по шаблонам препода, README с таблицей вклада"]])
h(doc, 2, "3.1 Архитектура")
p(doc, "Пять слоёв, данные идут слева направо, изменения — направо налево через outbox:")
add_image(doc, os.path.join(IMG, "architecture.png"), 6.4)
p(doc, "Браузер (React SPA) → экраны (views.tsx) → стор (store.tsx: валидация, матрица прав, пересчёты) → офлайн-слой (localStorage fbt.db.v1 + очередь fbt.outbox.v1) → Supabase (PostgreSQL + PostgREST + RLS). Авторизация живёт отдельно в GoTrue (src/remote.ts).", space_after=10)
h(doc, 2, "3.2 Путь одного движения (отвечать уметь все)")
p(doc, "Пользователь заполняет форму → стор валидирует сумму, дату, тип и проверяет месячный лимит (при пересечении — жёлтое предупреждение, но не блокировка) → запись ложится в стор и localStorage → строка уходит в outbox → при наличии сети PostgREST вставляет её в PostgreSQL, RLS пропускает только свою семью → балансы, бюджеты и отчёты пересчитаны. Офлайн-режим: всё то же самое, только без последнего шага, до reconnect.")

# ------------------------------------------------------------------ ch4
h(doc, 1, "Глава 4. База данных")
add_image(doc, os.path.join(IMG, "erd.png"), 6.4)
h(doc, 2, "4.1 Таблицы")
table(doc, ["Таблица", "Поля", "Ключи"],
      [["families", "id, name, currency, created_at, invite_code", "PK id"],
       ["users", "id, family_id, full_name, email, role", "PK id, FK family_id, unique email, один owner на семью"],
       ["user_preferences", "user_id, language, monthly_reminder_day", "PK/FK user_id (1:1 с users)"],
       ["categories", "id, family_id, name, type, color, is_active", "PK id, FK family_id, unique (family, name, type)"],
       ["accounts", "id, family_id, name, type, balance", "PK id, FK family_id, баланс ведёт trigger"],
       ["budgets", "id, family_id, category_id, period, limit_amount", "PK id, FK family_id + category_id"],
       ["tags", "id, family_id, label", "PK id, FK family_id"],
       ["transactions", "id, family_id, category_id, account_id, created_by, type, amount, tx_date, recurrence", "PK id, FK ×4, amount > 0 и ≤ 100 000 000, category.type = type, ON DELETE RESTRICT"],
       ["transaction_tags", "transaction_id, tag_id", "PK из двух FK (bridge для M:N)"]],
      widths=[1.2, 2.9, 2.7])
h(doc, 2, "4.2 Кардинальности (вопрос 5 из Q&A)")
p(doc, "families 1:M всем семейным таблицам. users 1:1 user_preferences — один id работает и PK, и FK. transactions M:N tags — разрешаем bridge-таблицей transaction_tags. categories 1:M transactions и 1:M budgets, accounts 1:M transactions, users 1:M transactions через created_by.")
h(doc, 2, "4.3 RLS и RPC")
p(doc, "18 политик row level security: каждая проверка опирается на helper current_family_id() из JWT-токена, поэтому запрос чужой семьи возвращает пустой результат или отказ 42501 — это проверено 20 живыми тестами под чужими токенами. Функции-хранилки: register_family (создаёт семью, owner и демо-данные одной транзакцией), join_family (вход по invite-коду), invite_family (карточка семьи по коду без утечки данных), import_movements (пакетный импорт с дедупликацией).")
p(doc, "Миграции лежат в supabase/migrations, сид — в supabase/seed.sql, JSON-дамп демо-данных — в seed/demo-data.json (1 семья, 4 участника, 10 категорий, 4 счёта, 84 движения, 42 бюджета, 6 тегов, код F0008).")

# ------------------------------------------------------------------ ch5
h(doc, 1, "Глава 5. Функции со скриншотами")
p(doc, "Каждая секция: что делает, как показать за 30 секунд, где код, что сказать. Скриншоты сняты с живого Netlify-сайта 9 декабря.", italic=True)

h(doc, 2, "5.1 Вход, регистрация, забытый пароль — Азамат")
p(doc, "Экран входа принимает три способа: e-mail+пароль, код семьи (F0008 → карточка «Serik family, 4 участника» с кнопкой копирования), и ссылка «I forgot my password». На вопрос о восстановлении система всегда отвечает одной нейтральной фразой — существование аккаунта не выдаётся никогда. Ссылка из письма несёт токен (#access_token&type=recovery или token_hash), приложение перехватывает его, показывает экран нового пароля и меняет пароль через GoTrue. В админке есть карточка «My password» для смены пароля из сессии.")
p(doc, "Код: src/remote.ts (requestPasswordRecovery, parseRecoveryLink, verifyRecoveryToken, setPassword), src/store.tsx (recoverPassword, completeRecovery, changeOwnPassword), src/views.tsx (Login, Admin). Тесты: tests/password_flow.ts — 7 кейсов.", size=10.5, color=MUT)
quote(doc,
      "Забытый пароль восстанавливается через Supabase Auth, страница входа ничего не сообщает о существовании аккаунта, а код отдаёт только безопасную карточку семьи.",
      "A forgotten password is recovered through Supabase Auth, the login page never reveals whether an address exists, and joining by code returns only a safe family card.")

h(doc, 2, "5.2 Предупреждение о превышении лимита — Икмат")
p(doc, "Пока пользователь НЕ сохранил строку, система считает: сколько уже потрачено по категории в месяце и сколько будет после этой записи. Если сумма строго больше лимита — жёлтая плашка прямо под формой. На скриншоте: Groceries, 15.11.2026, 165 000 → «KZT 236,600 / KZT 160,000 · over by KZT 76,600». Тот же механизм работает в черновике одной строки (Almansur-поле) и в предпросмотре импорта, где строки накапливаются по порядку файла. Предупреждение не блокирует: осознанный выбор пользователя священен.")
p(doc, "Код: src/overspend.ts (overspendWarning, categoryBudgetState, importOverspendReport), врезки в src/views.tsx. Тесты: tests/overspend.ts — 8 кейсов, включая «доход не предупреждает никогда» и «октябрьский расход не давит ноябрьский лимит».", size=10.5, color=MUT)
add_image(doc, os.path.join(SHOTS, "03_overspend.png"), 5.6)
quote(doc,
      "Система предупреждает о превышении лимита до записи строки, в форме, в одной строке и в импорте, но не блокирует осознанный выбор.",
      "The system warns before a movement passes its monthly limit, in the form, in the one-line draft and in the import, but never blocks a deliberate choice.")

h(doc, 2, "5.3 Геймификация — Аликхан")
p(doc, "Dashboard, низ: «Your score» (2 очка за движение, максимум 10 в день, 1.5× за третий день серии, 2× за неделю месяца, 25 за удержанный бюджет), «Best run», полоски бейджей — при открытии они анимируются от нуля до своего прогресса (prefers-reduced-motion отключает). «Who keeps the books» — лидерборд только из записывающих участников, счёт пересчитан из движений, накрутить нельзя. «Family goal» + «Copy period summary» копирует сводку по явному нажатию.")
p(doc, "Код: вычисления в src/store.tsx (score, streaks, badges, leaderboard), анимация .badge-fill в src/index.css, экран в src/views.tsx (Dashboard). Тесты: suite gamification.", size=10.5, color=MUT)
add_image(doc, os.path.join(SHOTS, "01_dashboard.png"), 4.6)
quote(doc,
      "Наш счёт пересчитывается из движений, бейджи анимируют прогресс, сводка копируется только явным действием.",
      "Our score is recomputed from movements, the badges animate their progress, and the family summary is copied only by an explicit action.")

h(doc, 2, "5.4 Одна строка, подсказки, личная статистика — Альмансур")
p(doc, "Поле «One line per movement» разбирает строку вида «12.11 4200 Zhorjian mystery store»: дата, сумма, магазин. Если магазин незнаком из истории семьи — появляется подсказка «Groceries · most-used category (23)»: самая частая активная категория-расход, правило двух записей и явного лидера, подстановка только по нажатию. Карточка Member statistics на Dashboard: доходы/расходы/итог/записи одного участника за выбранный месяц, полоса категорий, активные дни, главная категория.")
p(doc, "Код: src/hints.ts (frequent_category), src/views.tsx (DraftLine, PersonalStatsCard), src/store.tsx. Тесты: tests/smart_hints.ts (включая 4 кейса частой категории), suite one line.", size=10.5, color=MUT)
add_image(doc, os.path.join(SHOTS, "04_hint.png"), 5.6)
quote(doc,
      "Если продавец незнакомый, подсказка предлагает самую частую категорию семьи, по правилу двух записей и только по нажатию.",
      "If the merchant matches nothing, the hint offers the family's most-used category, still needing two rows and a clear winner, only on press.")

h(doc, 2, "5.5 Активность участников и 90-дневное удаление — Арман")
p(doc, "Admin → Member activity: для каждого участника считается день простоя — максимум из его последнего движения и последнего входа в это приложение (входы пишутся в fbt.activity.v1). Уровни: active, long silence после 30 дней, dormant после 90. На скриншоте Bekzat — Dormant, 187 дней, кнопка «Remove dormant data». Нажатие без галочки подтверждения даёт «Tick the box first.» и не удаляет ничего; удаление доступно только управляющему семьёй, никогда себе и никогда владельцу; откаты балансов считаются. Само приложение не удаляет ничего.")
p(doc, "Код: src/activity.ts (daysIdleSince, memberActivities, retentionDue, recordLogin), src/store.tsx (removeDormantMember), src/views.tsx (Admin). Тесты: tests/activity.ts — 8 кейсов.", size=10.5, color=MUT)
quote(doc,
      "Приложение считает дни простоя, предупреждает после 30, а удалить данные замолчавшего может только владелец после 90 дней и только с явным подтверждением; само ничего не удаляет.",
      "The app tracks each member's idle days, warns after 30, and only the owner can remove a dormant account's data after 90 days with an explicit confirmation; nothing deletes by itself.")

h(doc, 2, "5.6 Поиск по 4 типам данных (3 балла рубрики)")
p(doc, "Строка в шапке ищет одновременно по движениям (комментарий, сумма, дата), категориям, участникам и тегам; результат — вкладки с типами и счётчиком («24 results»). Офлайн фильтрует модель в памяти, в облаке те же условия уходят как ilike-запросы PostgREST; SQL из браузера не составляется никогда.")
add_image(doc, os.path.join(SHOTS, "05_search.png"), 5.6)

h(doc, 2, "5.7 Мультиязык EN/RU/KK (3 балла рубрики)")
p(doc, "Один словарь src/i18n.ts: каждая строка интерфейса — ключ с тремя переводами, включая сообщения валидации и предупреждений. Выбор языка — кнопки в шапке, хранится в fbt.lang.v1, меняет весь экран мгновенно. Скриншот — тот же Dashboard на русском, включая карточки статистики и геймификации.")
add_image(doc, os.path.join(SHOTS, "07_lang_ru.png"), 4.6)

h(doc, 2, "5.8 Админ-панель: CRUD + роли (3 балла рубрики)")
p(doc, "Вкладка Admin panel: карточка источника данных (офлайн/облако, вход демо-аккаунтов), матрица «What each role can do» (9 действий × 4 роли), Family members (роли, удаление, invite-код), Member activity, My password, Categories/Accounts/Tags — полный Create/Read/Update/Delete. Права исполняются трижды: UI прячет кнопки, стор проверяет canActInFamily, PostgreSQL отрезает через RLS.")
add_image(doc, os.path.join(SHOTS, "06_admin.png"), 4.6)

h(doc, 2, "5.9 Импорт банковских выписок")
p(doc, "Import from bank принимает Kaspi/Halyk-форматы и произвольные CSV/XLSX (OOXML-ридер написан руками, без библиотек). Предпросмотр показывает каждую строку с решением (занести/пропустить/категория), дубликаты по «отпечатку» (дата+сумма+категория) помечаются, превышения лимитов считаются по порядку строк ещё до подтверждения. Category memory запоминает выбор категории для магазина (fbt.category-memory.v1).")

h(doc, 2, "5.10 Отчёты")
p(doc, "Reports: доля категорий, тренд шести месяцев, список магазинов, личный статус участника за месяц. Все числа считаются из движений, ничего не хранится в виде кэша-правды.")

# ------------------------------------------------------------------ ch6
h(doc, 1, "Глава 6. Презентация по слайдам")
p(doc, "Файл: Team4_FamilyBudgetTracker_Final.pptx (13 слайдов, английский). Фразы на слайдах — готовые, читать их, а не пересказывать. Диаграммы в слайдах 7–9 — те же, что в этой книге:")
add_image(doc, os.path.join(IMG, "use_cases.png"), 5.6)
table(doc, ["Слайд", "Кто", "О чём и что важно сказать"],
      [["1 Обложка", "Аликхан", "название, команда, курс"],
       ["2 Topic", "Аликхан", "approved topic 8; пользователи; проблема"],
       ["3 Aim", "Аликхан", "одно предложение с обложки цели; чипы 3/4/9/18"],
       ["4 Objectives", "Аликхан", "5 шагов, не тараторить — по строке на пункт"],
       ["5 Competitors", "Альмансур", "4 карточки + вывод «all four budget a person»"],
       ["6 SWOT", "Икмат", "4 квадрата + decision-полоса (это ответ на вопрос 3 Q&A)"],
       ["7 Use-case", "Азамат", "4 актёра, 13 кейсов, 2 внешних актёра; показать вложенность ролей"],
       ["8 ER", "Арман", "9 таблиц; показать bridge transaction_tags и 1:1 preferences"],
       ["9 Architecture", "Арман", "5 слоёв + строка data flow внизу"],
       ["10 Demo map", "все", "порядок демо и время — переключить на сайт"],
       ["11 Verified", "Азамат", "245/20/18/3/10/5 — числа из реальных прогонов"],
       ["12 Team", "Аликхан", "вклад и коммиты"],
       ["13 Thank you", "все", "ссылки: Netlify, GitHub, код F0008"]],
      widths=[1.1, 1.0, 4.7])

# ------------------------------------------------------------------ ch7
h(doc, 1, "Глава 7. Демо по минутам (вкладка сайта открыта заранее)")
table(doc, ["Время", "Кто", "Действие на сайте", "Фраза"],
      [["5:45", "Азамат", "экран входа → «I forgot my password» → нейтральный ответ → код F0008 → карточка Serik family", "см. 5.1"],
       ["6:25", "Икмат", "Add transaction → Groceries, 15.11.2026, 165000 → жёлтая плашка over by → Cancel", "см. 5.2"],
       ["7:05", "Аликхан", "Dashboard вниз: бейджи анимируются, счёт, лидерборд, Copy period summary", "см. 5.3"],
       ["7:45", "Альмансур", "одна строка «12.11 4200 Zhorjian mystery store» → подсказка категории → поиск «Groceries» → Русский/Қазақша", "см. 5.4"],
       ["8:30", "Арман", "Admin panel: матрица ролей, Member activity (Bekzat Dormant), «Tick the box first.», My password", "см. 5.5"]],
      widths=[0.6, 1.0, 3.6, 1.6])
p(doc, "Тайминг: слайды 0:00–5:45, демо 5:45–9:00, 60 секунд запаса. Если что-то зависло — не ждём, идём дальше, видео прикроет.")

# ------------------------------------------------------------------ ch8
h(doc, 1, "Глава 8. Backup-видео (2–3 минуты, обязательно до четверга)")
p(doc, "Снимается одним дублем тем же прогоном главы 7 (Win+G / OBS, звук не нужен, можно подписи). Порядок: вход и F0008 → overspend-плашка → бейджи → одна строка + подсказка → поиск → переключение RU/KK → админка с activity. Имя файла: Team4_demo.mp4, кладём в общую папку и грузим 20 декабря вместе с презентацией. Это же видео спасает при мёртвом ноутбуке или упавшем интернете на защите.")

# ------------------------------------------------------------------ ch9
h(doc, 1, "Глава 9. Q&A: 14 вопросов — ответы по нашей системе")
p(doc, "На защите — случайные 2 вопроса каждому, спрашивать могут по любой части. Формат ответа: 2–4 предложения, по делу, с числом или названием файла, если уместно.", italic=True)
qa = [
 ("1. Какую проблему решаем и для кого?",
  "Семейные траты теряются в личных приложениях: никто не видит общий итог, лимиты превышаются молча, выписки лежат в файлах. Мы даём одну систему для всей семьи на тенге: owner приглашает по коду, каждый пишет и видит одни и те же цифры. Пользователи — казахская семья, платит наличными и Kaspi."),
 ("2. Чем лучше конкурентов?",
  "CoinKeeper, Family Wall, 1Money и Zamma считают одного человека. У нас семья: 4 роли в трёх слоях, три языка, импорт Kaspi/Halyk, предупреждение о превышении до записи строки и полностью офлайн-режим."),
 ("3. Главный риск по SWOT и как держим?",
  "Недоверие к финансовым данным и чужой бесплатный хостинг. Чужая семья не прочитает ни строки даже с валидным токеном — 18 RLS-политик, проверенных 20 живыми тестами; офлайн-копия всей книги снимает зависимость от сети."),
 ("4. Почему именно эти фичи?",
  "Две оси: обязательные компоненты курса (5+ функций, мультиязык, поиск, админка) и семейный угол, которого нет у конкурентов (роли, invite-код, восстановление пароля, активность)."),
 ("5. Связи 1:1, 1:N, M:N в ER?",
  "families 1:M всем семейным таблицам; users 1:1 user_preferences (один id — PK и FK); transactions M:N tags через bridge transaction_tags; categories и accounts 1:M transactions."),
 ("6. PK vs FK, пример?",
  "PK уникально идентифицирует строку своей таблицы — transactions.id. FK ссылается на чужой PK — transactions.category_id → categories.id. FK вместе с family_id физически не может указать на другую семью."),
 ("7. Как избежали дубликатов?",
  "Уникальный email, уникальная пара (семья, имя, тип) у категорий, теги вынесены через bridge вместо списка в строке, при импорте сверка по отпечатку дата+сумма+категория."),
 ("8. Сценарий из use-case по шагам?",
  "«Записать движение»: форма → валидация суммы/даты/типа → проверка лимита, предупреждение до сохранения → стор и localStorage → outbox → PostgREST вставка под RLS → пересчёт балансов и отчётов."),
 ("9. Как работают роли, почему юзер не откроет админку?",
  "Три уровня: UI прячет кнопки, стор отказывает через canActInFamily, база отказывает через RLS даже с чужим токеном. Проверено живыми тестами, а не на словах."),
 ("10. Как работает поиск под капотом?",
  "Один запрос ищет по движениям, категориям, участникам и тегам. Офлайн — фильтр по модели в памяти, онлайн — те же условия уходят как ilike-запросы PostgREST. SQL из браузера не составляется."),
 ("11. Как сделан мультиязык, где тексты?",
  "Словарь src/i18n.ts: каждая строка — ключ с переводами EN/RU/KK, все экраны читают через функцию перевода, язык в localStorage, переключение мгновенное, включая сообщения валидации."),
 ("12. Как защищены пароли и данные?",
  "Паролей нет нигде: bcrypt-хеш ведёт GoTrue, в клиенте только публичный anon-ключ, восстановление — одноразовая ссылка, экран входа не выдаёт существование аккаунта, семьи разрезаны RLS."),
 ("13. Как общаются фронт, бэк, база? Поток логина?",
  "React по HTTPS в Supabase: GoTrue для авторизации, PostgREST для данных. POST /auth/v1/token → JWT → запрос таблиц семьи с токеном → RLS отсекает чужое → стор → localStorage. Правки офлайн копятся в outbox и уходят при reconnect."),
 ("14. Самый сложный баг?",
  "Аккаунты демо-семьи вставили напрямую в auth.users — вход падал с «Database error», потому что GoTrue читает колонки instance_id и токенов как строки, а NULL ломал обработчик. Починили полным набором полей как у сервисных строк плюс миграция вернула invite-код F0008. Урок: смотреть контракт внешнего сервиса, а не только свою логику."),
]
for title, body in qa:
    h(doc, 2, title)
    p(doc, body)
p(doc, "Если вопроса нет в списке и ответа не знаешь: честно «this part was built by teammate X, I can show where it lives in the code» — и зови автора. Врать про систему нельзя, это видно по коду.", bold=True)

# ------------------------------------------------------------------ ch10
h(doc, 1, "Глава 10. Чек-лист дня защиты")
table(doc, ["Когда", "Что", "Кто"],
      [["Накануне", "видео снято и лежит на Desktop; pptx открыт и листан; сайты не трогаем", "все"],
       ["8:00", "вкладка Netlify открыта, демо-семья залогинена (Aigerim), вторая вкладка с презентацией", "Арман"],
       ["8:05", "проверка офлайн-режима: выключить сеть, сайт открывается на builtin data", "Арман"],
       ["Прогон", "слайды 0–5:45 → демо 5:45–9:00 → запас 60 сек", "все"],
       ["Сбой сети", "не суетимся: офлайн-режим показывает всё то же самое, кроме облачного логина; если упало железо — включаем видео", "Арман решает"],
       ["20 декабря", "загрузить pptx + Team4_demo.mp4 на онлайн-сессию, отметиться", "Арман"]],
      widths=[0.9, 4.6, 1.3])
p(doc, "Последнее. Максимум баллов = презентация (каждый уверенно читает свой слайд по-английски) + демо/видео (оно есть и работает) + Q&A (глава 9 выучена, а не прочитана один раз). Технически проект уже на максимуме: 245/265/0 ошибок — это реальные прогоны, а не обещания.", bold=True)

doc.save(OUT)
print("saved", OUT)
