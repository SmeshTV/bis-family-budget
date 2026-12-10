"""
Builds the product-tour story document (Word) for the Family Budget Tracker:
a brand-new family, the Nurtashevs, walking every screen in order.

    python docs/final_tour_doc.py

Reads: docs/tour_shots/*.png (22 frames captured by scripts/tour_driver.mjs
on the dev build), docs/img/*.png for diagrams.
Writes: Desktop\\FamilyBudgetTracker_Product_Tour.docx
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
SHOTS = os.path.join(HERE, "tour_shots")
OUT = r"C:\Users\Arman\Desktop\FamilyBudgetTracker_Product_Tour.docx"

INK = RGBColor(0x0F, 0x17, 0x2A)
HEAD = RGBColor(0x1D, 0x4E, 0xD8)
MUT = RGBColor(0x64, 0x74, 0x8B)


def png_size(path):
    with open(path, "rb") as f:
        head = f.read(24)
    w, h = struct.unpack(">II", head[16:24])
    return w, h


def add_image(doc, name, width_in=6.2, max_h_in=8.4, folder=SHOTS, wide=False):
    if wide:
        width_in = 6.5
    path = os.path.join(folder, name)
    if not os.path.exists(path):
        p(doc, "[кадр не снят: " + name + "]", color=MUT)
        return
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


def step(doc, title, body, shot=None, wide=False):
    h(doc, 2, title)
    for para in body:
        p(doc, para)
    if shot:
        add_image(doc, shot, width_in=6.4 if wide else 6.0, max_h_in=8.2)


def table(doc, headers, rows, widths=None, font=10):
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
p(doc, "Экскурсия по продукту: история одной семьи, с нуля, до последнего экрана", 14, color=INK, space_after=2)
p(doc, "Team 4 · INFT3107 Basics of Information Systems · декабрь 2026", 11, color=MUT, space_after=16)
p(doc, "Все кадры ниже сняты одним скриптом (scripts/tour_driver.mjs) с реального приложения: семья Нурташевых регистрируется с нуля, настраивает бюджет, тратит, превышает лимит, импортирует выписку, приглашает второго супруга по коду, меняет язык, выходит и заходит в облако. Ни одна картинка не нарисована и не подставлена.", 11, italic=True, space_after=18)

h(doc, 1, "Карта экскурсии")
table(doc,
      ["Глава", "Что происходит с семьёй", "Кадры"],
      [
       ["0. Первый запуск", "Никто ничего не знает; что видит человек на входе", "T00"],
       ["1. Регистрация", "Аскар создаёт семью, система проверяет каждую строчку", "T01, T02"],
       ["2. Настройка", "категории, счета, месячный лимит на продукты", "T03, T04"],
       ["3. Как записывают деньги", "форма, одна строка, предупреждение о превышении, импорт выписки Kaspi", "T05–T08"],
       ["4. Что система показывает", "отчёты, дашборд, личная статистика, счёт и бейджи", "T09, T10"],
       ["5. Семья растёт", "код приглашения FC434, Сауле входит по коду, её роль — Member", "T11–T11c"],
       ["6. Админ-панель", "активность участников, свой пароль, матрица прав", "T12, T13"],
       ["7. Поиск и языки", "один запрос по четырём типам данных, RU и KK целиком", "T14–T16"],
       ["8. Возврат на сайт", "список семей с метками local/cloud, вход в облако, забытый пароль", "T17–T19"],
       ["9. Кто что может", "полная матрица ролей человеческим языком", "—"],
       ["10. Каждый текст на экране", "глоссар: каждая надпись, вкладка и кнопка — зачем она", "—"],
       ["Эпилог", "жизненные ситуации: бабушка, превышение, потеря пароля, нет интернета", "—"],
      ], widths=[1.5, 4.1, 1.2])
insert_toc(doc)

# ------------------------------------------------------------------ ch0
h(doc, 1, "Глава 0. Первый запуск: что видит человек, который ничего не знает")
p(doc, "Аскар открыл ссылку от одногруппника. Что на экране, сверху вниз:")
table(doc, ["Элемент", "Что это и зачем"],
      [["₸ Family Budget Tracker / «One household. Every tenge accounted for.»", "название и слоган: одна семья, каждая тенге на учёте"],
       ["English / Русский / Қазақша", "переключатель языка, работает с первого экрана — продукт для казахстанской семьи"],
       ["SIGN IN WITH YOUR E-MAIL AND PASSWORD", "для тех, у кого уже есть аккаунт: почта + пароль и кнопка «Sign in and read the cloud» — вход в облачную базу"],
       ["I forgot my password", "забыл пароль → письмо со ссылкой от Supabase Auth (глава 8)"],
       ["I ALREADY HAVE A FAMILY CODE", "вбил код семьи (например F0008) → система показывает карточку: название, сколько участников, есть ли владелец — без всякого входа, только публичные факты"],
       ["HOUSEHOLD ON THIS DEVICE", "память браузера: семьи, в которые этот компьютер уже заходил, с метками «local copy» (данные в браузере) и «cloud» (данные на сервере) и кнопкой «forget» — убрать строку из списка, ничего не удаляя"],
       ["Or register your own household", "создать свою семью с нуля — наш Аскар жмёт сюда"],
       ["«Demo data is preloaded so the system can be shown without a network»", "честное предупреждение: внутри уже лежит демо-семья Serik family, чтобы продукт можно было показать где угодно, даже без интернета"]])
add_image(doc, "T00_login.png", wide=True)

# ------------------------------------------------------------------ ch1
h(doc, 1, "Глава 1. Регистрация: система проверяет всё, пока ты печатаешь")
p(doc, "Аскар жмёт «Or register your own household» → «New family» и заполняет шесть полей: Family name (Nurtashev family), Name (Askar Nurtashev), Email, Password, Repeat the password, Currency (KZT). Пока он печатает, под формой живой чек-лист из восьми пунктов, каждый гаснет/загорается по правилу:")
table(doc, ["Проверка", "Правило", "Зачем это семье"],
      [["Family name: at least two characters", "≥ 2 символа", "пустое имя семьи никому не нужно"],
       ["Name: at least three characters", "≥ 3 символа", "как в паспорте, а не «ас»"],
       ["Email looks like an address", "формат a@b.c", "на почту придёт восстановление пароля — адрес обязан быть рабочим"],
       ["Email is not taken by another member", "уникальность", "один ящик — один человек, иначе вход бы запутался"],
       ["Password: at least eight characters", "≥ 8 символов", "короткий пароль для денег — не пароль"],
       ["Both password boxes agree", "совпадение", "не дать оставить себя без доступа опечаткой"],
       ["Currency", "выбор KZT/USD/EUR/RUB", "вся семья считает в одной валюте с первого дня"],
       ["The system still has room for a family", "сервер отвечает", "защита от переполнения демо-проекта"]])
p(doc, "Кнопка «Register family» активна только когда все восемь зелёные. После нажатия сервер создаёт семью, владельца и его аккаунт одной транзакцией — полусемьи не бывает.")
add_image(doc, "T01_register.png", wide=True)
p(doc, "Первый экран молодой семьи — пустой. Дашборд уже работает: нули по всем счётчикам, пустые графики, подсказка внизу «Running on built-in data...». Пустота — это тоже состояние, продукт не ломается до первой записи.")
add_image(doc, "T02_new_dashboard.png", wide=True)

# ------------------------------------------------------------------ ch2
h(doc, 1, "Глава 2. Настройка: категории, счета, первый лимит")
p(doc, "Админ-панель → карточки Categories и Accounts. Аскар добавляет: доход Salary; расходы Groceries, Utilities, Transport; счета Cash wallet (cash) и Kaspi Gold (card). У категории поле типа (income/expense) обязательно — из него потом растёт главное правило базы: категория дохода не может получить расход и наоборот.")
add_image(doc, "T03_admin_setup.png", wide=True)
p(doc, "Вкладка Budgets: таблица «категория — потрачено — лимит — использование — остаток». Лимит вписывается прямо в строку: для Groceries на декабрь — 40 000. Это месячный обещанный потолок семьи: «на продукты в декабре — сорок».")
add_image(doc, "T04_budget_set.png")

# ------------------------------------------------------------------ ch3
h(doc, 1, "Глава 3. Как в семью заходят деньги и как она их тратит")
h(doc, 2, "3.1 Зарплата через форму")
p(doc, "Transactions → «Add transaction»: переключатель Income/Expense, сумма, категория, счёт, дата, периодичность (One time/Weekly/Monthly/Yearly), описание, теги. Аскар заносит Monthly salary +350 000 на Kaspi Gold от 1 декабря. Баланс, доход месяца и все отчёты пересчитываются в ту же секунду — ничего нигде не «обновляется кнопкой».")
add_image(doc, "T05_income_form.png")
h(doc, 2, "3.2 Покупка, которая пробивает лимит — предупреждение ДО сохранения")
p(doc, "5 декабря Аскар заносит Groceries 45 000. Пока он НЕ нажал Save, система уже считает: 45 000 потраченного против лимита 40 000 — и показывает янтарную плашку «This expense passes the monthly limit: Groceries · 2026-12 · KZT 45,000 / KZT 40,000 · over by KZT 5,000». Это обещание Икмата с прошлой защиты: предупредить юзера, если расходы превысят лимит, — до строки в базе. При этом Save всё равно работает: семья взрослая, запрет не ставим.")
add_image(doc, "T06_overspend.png")
h(doc, 2, "3.3 Одна строка вместо формы")
p(doc, "То же самое для ленивых: поле «One line per movement» понимает «09.12 12500 Magnum groceries cash» — дата, сумма, магазин, категория, счёт. Магазин Magnum уже встречался в истории, поэтому категория подставилась подсказкой (обещание Альмансура); для незнакомца вроде «Zhorjian mystery store» сработала бы подсказка «самая частая категория семьи». Черновик показывается строкой с чипами и жёлтым «Still missing: Category», пока не хватало категории.")
add_image(doc, "T07_oneline_hint.png")
h(doc, 2, "3.4 Выписка из Kaspi: импорт пачкой")
p(doc, "«Import from bank» принимает Kaspi/Halyk-экспорт и любой CSV/XLSX. Аскар загружает выписку: предпросмотр показывает каждую строку с датой, суммой, магазином и категорией; найденный формат подписан («Kaspi CSV»). Двойная запись одного чека помечена как duplicate — не заносится дважды. Если строки пачки пробивают лимит, сверху встанет то же предупреждение, посчитанное по порядку строк. Жмём «Accept and save» — движения ложатся в базу.")
add_image(doc, "T08_import_preview.png")

# ------------------------------------------------------------------ ch4
h(doc, 1, "Глава 4. Что система показывает семье взамен")
p(doc, "Reports: доля категорий (Groceries — половина расходов), тренд шести месяцев, список магазинов. Дашборд: четыре карточки сверху (доход, расход, итог, баланс), пончик категорий, столбики месяцев, счета, последние операции, карточка «Member statistics» (личный месяц одного участника: доходы/расходы/итог/записи, полоса категорий, активные дни, главная категория), «Your score» с анимированными бейджами и лидерборд «Who keeps the books» — очки пересчитаны из движений, накрутить нельзя.")
add_image(doc, "T09_reports.png", wide=True)
add_image(doc, "T10_dashboard_filled.png", wide=True)

# ------------------------------------------------------------------ ch5
h(doc, 1, "Глава 5. Семья растёт: код приглашения и вход Сауле")
p(doc, "Admin → Family members: карточка с кодом семьи (у Нурташевых вышел FC434) и кнопкой копирования. Подпись объясняет правило: «Send this code to a relative. They register with it and arrive as a member, never as an owner» — приглашённый никогда не станет владельцем, владелец в семье один.")
add_image(doc, "T11_members.png")
p(doc, "Сауле получает код на своём телефоне. Экран входа → «Or register your own household» → «Join with a code» → FC434, её имя, почта, пароль. Тот же чек-лист, плюс проверка кода: система отвечает карточкой «Nurtashev family, 2 участника» — и Сауле внутри, роль Member: свои движения пишет, чужие не трогает, админку не видит.")
add_image(doc, "T11b_join_form.png", wide=True)
add_image(doc, "T11c_after_join.png")

# ------------------------------------------------------------------ ch6
h(doc, 1, "Глава 6. Админ-панель: порядок в семье")
p(doc, "Карточка Member activity (обещание Армана): для каждого участника — последний день активности и уровень: Active, Long silence после 30 дней, Dormant после 90. Если человек замолчал надолго, приложение предупреждает, но ничего не удаляет само: кнопку удаления данных спящего видит только управляющий, и она работает лишь после явной галочки «Tick the box first», и никогда для владельца.")
add_image(doc, "T12_activity.png")
p(doc, "Карточка My password (обещание Азамата): смена пароля из активной сессии — старый пароль не спрашивается лишнего, новый уходит в GoTrue, в репозитории паролей нет и не будет.")
add_image(doc, "T13_password.png")

# ------------------------------------------------------------------ ch7
h(doc, 1, "Глава 7. Поиск и языки")
p(doc, "Строка в шапке ищет по четырём типам сразу: движения, категории, участники, теги — с вкладками и счётчиком результатов. Аскар печатает «Groceries» и видит все покупки, саму категорию, тег weekly shopping.")
add_image(doc, "T14_search.png")
p(doc, "Русский и казахский — не перевод половины экрана: словарь один на весь интерфейс, включая сообщения валидации, предупреждения и подписи графиков. Кадры ниже — тот же дашборд на двух других языках.")
add_image(doc, "T15_ru.png", wide=True)
add_image(doc, "T16_kk.png", wide=True)

# ------------------------------------------------------------------ ch8
h(doc, 1, "Глава 8. Возврат на сайт: список семей, облако, забытый пароль")
p(doc, "Любой участник вышел и вернулся — экран входа помнит семьи этого устройства и честно помечает источник: «local copy» (данные в браузере) или «cloud» (с сервера). Кнопка «forget» убирает строку из памяти устройства, с данными ничего не происходит.")
add_image(doc, "T17_households.png")
p(doc, "«Sign in and read the cloud» почтой и паролем: приложение получает токен, тянет таблицы семьи через PostgREST под RLS и показывает: «Live on Supabase. 84 transactions, 42 budget rows and 4 members read through PostgreSQL under row level security». Кнопка «Read from Supabase» без входа отвечает «Supabase not reachable» — это не поломка: сервер жив (все запросы 200), но анонимному ключу политиками положено показать ноль строк. Хочешь данные — войди участником.")
add_image(doc, "T18_cloud_live.png")
p(doc, "Забыли пароль: поле почты → всегда один и тот же нейтральный ответ («если адрес существует, письмо отправлено»), ссылка из письма открывает экран нового пароля, токен стирается из адресной строки. Ни одна формулировка не выдаёт, есть такой аккаунт или нет.")
add_image(doc, "T19_forgot.png")

# ------------------------------------------------------------------ ch9
h(doc, 1, "Глава 9. Кто что может: матрица человеческим языком")
table(doc, ["Действие", "Owner", "Admin", "Member", "Viewer"],
      [["Управлять участниками", "да", "да", "нет", "нет"],
       ["Категории и счета", "да", "да", "нет", "нет"],
       ["Ставить лимиты", "да", "да", "нет", "нет"],
       ["Записывать движения", "да", "да", "да", "нет"],
       ["Править СВОЁ движение", "да", "да", "да", "нет"],
       ["Править ЛЮБОЕ движение", "да", "да", "нет", "нет"],
       ["Открывать отчёты", "да", "да", "да", "да"],
       ["Экспорт всех данных", "да", "да", "нет", "нет"],
       ["Импорт выписки", "да", "да", "да", "нет"]],
      widths=[2.6, 1.0, 1.0, 1.0, 1.0])
p(doc, "Правило исполняется трижды и одинаково: экран прячет лишние кнопки, стор отказывает функции canActInFamily, PostgreSQL режет строки политиками RLS. Поэтому украденный токен чужой семьи не читает ничего — это проверено 20 живыми тестами.")

# ------------------------------------------------------------------ ch10
h(doc, 1, "Глава 10. Глоссарий: каждая надпись на экране")
p(doc, "Чтобы на защите любой вопрос «а что означает эта строка» не ставил в тупик.")
table(doc, ["Надпись (EN)", "Где", "Что значит"],
      [["One household. Every tenge accounted for.", "шапка", "слоган: одна семья, все деньги учтены"],
       ["Running on built-in data, no network needed.", "подвал", "сейчас работает локальная копия, интернет не нужен"],
       ["Spending by category · 2026-12", "дашборд", "пончик и полосы: на что ушли деньги месяца"],
       ["Last six months", "дашборд", "зелёный доход / красный расход по месяцам"],
       ["Accounts", "дашборд", "счета и их балансы (пересчитаны из движений и триггера)"],
       ["Recent activity", "дашборд", "последние записи: кто, что, когда, каким счётом"],
       ["Member statistics", "дашборд", "один участник × один месяц: его цифры и его категории"],
       ["Your score / Best run / Badges", "дашборд", "геймификация: 2 очка за запись (макс 10/день), 1.5× за 3-й день серии, 2× за неделю, 25 за удержанный лимит"],
       ["Who keeps the books", "дашборд", "лидерборд пишущих участников; очки из движений, накрутка невозможна"],
       ["Family goal for the month / Set the goal", "дашборд", "общая цель семьи по накоплениям"],
       ["Copy period summary", "дашборд", "сводка периода в буфер — только по явному нажатию"],
       ["Budget state / Over the limit / Close to the limit", "фильтры транзакций", "фишка Икмат: увидеть дырявые категории до конца месяца"],
       ["Presets: Over budget, Big spendings, Groceries, Money in, Tagged weekly", "фильтры", "готовые фильтры, посчитанные из данных"],
       ["One line per movement", "транзакции", "быстрый ввод строкой «дата сумма магазин категория счёт»"],
       ["Double entries", "транзакции", "подозрительные повторы (одинаковые дата+сумма+категория)"],
       ["Import from bank → detected format, per-row decisions, duplicates", "импорт", "выписка пачкой с решениями по строке"],
       ["Spent / Limit / Usage / Remaining", "budgets", "позиция лимита: сколько, потолок, процент, остаток"],
       ["What each role can do", "админ", "матрица прав из PERMISSIONS, та же, что в тестах"],
       ["Send this code to a relative... never as an owner", "админ", "правило приглашения"],
       ["Last activity · Dormant · Remove dormant data · Tick the box first", "админ", "часы активности и guarded-удаление (30/90 дней)"],
       ["Sign in and read the cloud / Read from Supabase", "админ", "первый — вход участником в облако; второй — анонимная проверка связи (данных анониму не положено)"],
       ["Demo accounts: Aigerim · Owner, Dias · Admin, Madina · Member, Bekzat · Viewer", "админ", "четыре роли на одной демо-семье для показа"],
       ["The server did not finish registration. Nothing was saved locally", "регистрация", "облако отказало — локально ничего не притворено (честный отказ вместо фантомного аккаунта)"]],
      widths=[2.4, 1.2, 3.0], font=9.5)

# ------------------------------------------------------------------ epilogue
h(doc, 1, "Эпилог. Жизненные ситуации, которые продукт закрывает")
table(doc, ["Ситуация", "Что делает семья в приложении"],
      [["«Бабушка хочет только смотреть»", "Owner даёт код, бабушка входит по нему и получает роль Viewer: отчёты да, записи нет"],
       ["«Пробили продукты в декабре»", "плашка о превышении появляется до сохранения; вкладка Budgets красит строку; на лидерборде дисциплина (7/7) падает — видно честно"],
       ["«Жена потеряла пароль»", "I forgot my password → письмо → новый пароль; никто из семьи не узнает, что аккаунт существует, из ответа формы"],
       ["«Сын полгода не заходил»", "Member activity покажет Dormant; данные удалит только управляющий, только после галочки, и не тронет владельца"],
       ["«Интернет лёг на защите»", "всё то же самое работает на builtin data — из браузера, включая импорт и предупреждения"],
       ["«Выписка Kaspi за месяц»", "один файл → предпросмотр с дедупликацией → Accept and save → 84-я запись не превращается в 168"]])
p(doc, "Конец экскурсии. Аскар и Сауле теперь видят одни и те же цифры с двух устройств, потому что живут не в браузере, а в PostgreSQL под своими токенами — и ровно это и называется семейная информационная система.", bold=True)

doc.save(OUT)
print("saved", OUT)
