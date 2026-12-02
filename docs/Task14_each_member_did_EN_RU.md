# End-term batch - what each of us did / что сделал каждый

Family Budget Tracker · KBTU INFT3107 · Team 4 · end-term (15 points)

Repo: https://github.com/SmeshTV/bis-family-budget
Live: https://kbtu-family-budget.netlify.app (deploy `6b0fe6c98b52c2d4f47edba9`)

Verified batch on 02.12.2026: `npm test` gives **245 passed, 0 failed**.
`npm run test:live` gives **265 passed, 0 failed** against the real Supabase
PostgreSQL. `npm run lint` gives **0 errors, 8 warnings**. `npm run build`
gives one JavaScript file of **438.80 kB, 134.42 kB gzipped** and one CSS file
of **17.12 kB, 4.28 kB gzipped**. `npm run docs:stats` prints every demo number
below from the real dataset. The demo invite code `F0008` now resolves live to
Serik family with 4 members and an owner.

The five areas this batch: overspend warning (Ikmat), registration / passwords
/ forgotten password (Azamat), activity tracking and the retention warning
(Arman), plus the two promises closed for Alikhan (badge animation) and
Almansur (most-used-category hint).

---

## 1 · Ikmat Samal (24B031816) - overspend warning before the money lands

**EN.** The budgets screen already showed a category that had passed its limit
after the fact. The new `src/overspend.ts` warns *before* a row is written:
the transaction form, the one-line draft and the bank import preview all ask
the same question - would this expense push its category past the monthly
limit? It names the category, the period, the limit, the total it would reach
and how far over. It is a warning, never a block: a family may choose to
exceed a limit. Income, a category with no limit, and a different month never
warn. Editing a row excludes the old value, so lowering an amount clears the
warning instead of counting it twice.

Evidence: `tests/overspend.ts` has **8 passing cases**. On the real demo,
filling Groceries' 2026-11 limit of 160,000 exactly warns nothing; one tenge
more warns and reports `over_by=1`; income never warns. In the browser the
form chip reads `This expense passes the monthly limit: Groceries · 2026-11 ·
KZT 588,200 / KZT 160,000 · over by KZT 428,200`.

**RU.** Экран бюджетов показывал перевыделенную категорию постфактум. Новый
`src/overspend.ts` предупреждает до записи строки: форма транзакции, черновик
одной строки и предпросмотр импорта задают один вопрос - выбьет ли этот расход
категорию за месячный лимит? Называют категорию, период, лимит, итог и перебор.
Это предупреждение, а не блокировка: семья может превысить лимит осознанно.
Доход, категория без лимита и другой месяц не предупреждают. При редактировании
старое значение исключается, поэтому уменьшение суммы снимает предупреждение.

Доказательство: `tests/overspend.ts` - **8 зелёных кейсов**. В реальном демо
точное заполнение лимита Groceries 160 000 не предупреждает; один тенге сверху
предупреждает с `over_by=1`; доход не предупреждает.

**Show / Показать.** Transactions -> Add transaction: pick Groceries, type a
November date and an amount that passes 160,000, and read the amber line before
saving. Then open Import and show the same warning counting rows in file order.

**Next week / Следующая неделя.** Add one small monthly category bar to the
personal statistics card. Добавить одну небольшую полосу категорий за месяц в
карточку статистики. *(Already shipped in this batch.)*

---

## 2 · Abilda Azamat (24B031594) - registration, passwords, forgotten password

**EN.** Registration and invite-code joining were already in place; this batch
adds the missing door: a forgotten password. `src/remote.ts` talks to Supabase
Auth (GoTrue): `requestPasswordRecovery` posts to `/auth/v1/recover`, and the
answer is deliberately the same sentence whether or not the address exists, so
the login page cannot be used to discover who has a household. The recovery
link can arrive as a hash access token or a query token hash; `parseRecoveryLink`
recognises both, and the app then sets the new password with one PUT and keeps
the session, exactly like a sign-in. A signed-in member can also change their
own password from the Admin panel. The offline demo stores no passwords and says
so instead of pretending to reset. Azamat's earlier promise - a copy-invite-code
button on the family card - is now on the join screen.

Evidence: `tests/password_flow.ts` has **7 passing cases** (link shapes, the
shared eight-character rule, the no-existence wording, and the refusal to finish
a recovery with no token). In the browser, requesting a reset for
`nobody@example.kz` returns the same "if that address belongs to a member..."
sentence as any other.

**RU.** Регистрация и вход по коду уже были; эта партия добавляет забытый
пароль. `src/remote.ts` обращается к Supabase Auth: `requestPasswordRecovery`
отправляет запрос на `/auth/v1/recover`, и ответ намеренно один и тот же,
существует адрес или нет, - так страница входа не может служить списком участников.
Ссылка может прийти как access-токен в хэше или как token_hash в query; `parseRecoveryLink`
узнаёт обе, приложение ставит новый пароль одним PUT и сохраняет сессию. Вошедший
участник может сменить пароль в «Админе». Офлайн-демо пароли не хранит и честно
об этом говорит. Обещанная ранее кнопка копирования кода теперь на экране входа.

Доказательство: `tests/password_flow.ts` - **7 зелёных кейсов**. В браузере запрос
для `nobody@example.kz` даёт ту же фразу, что и любой другой адрес.

**Show / Показать.** Sign out, press "I forgot my password", type an address and
show the neutral answer. Then open a recovery link and set a new password.

**Next week / Следующая неделя.** Add an e-mail confirmation step to registration.
Добавить шаг подтверждения почты при регистрации.

---

## 3 · Nurmakhanbetov Arman (24B031935) - activity tracking and the retention warning

**EN.** A family that stops using the system still holds everyone's history.
`src/activity.ts` tracks when each member last did anything - the later of their
newest recorded movement and the last day they opened the app on this device -
and classifies them active, long-silent (warn) or dormant. The Dashboard shows a
silent member their own idle count; the Admin panel lists every member's activity
and lets the owner retire a dormant account's data, but only after the announced
90 quiet days and only with an explicit confirmation. Nothing is ever deleted on
a timer: the removal is a guarded human action, and the owner of the household
can never be swept away.

Evidence: `tests/activity.ts` has **8 passing cases** (the 30-day and 90-day
lines are exact, a login resets the clock, another family's money never resets
it, the owner is never removed). On the real demo measured to 2027-06-01 all
four members are dormant; on the demo day itself Bekzat is dormant and the other
three active. In the browser the Admin activity card showed Bekzat at 180 idle
days with a "Remove dormant data" button, and clicking it without the checkbox
answered "Tick the box first." and removed nothing.

**RU.** Семья, переставшая пользоваться системой, всё равно хранит историю всех.
`src/activity.ts` отслеживает, когда участник что-то делал последний раз - более
поздняя из даты его последнего движения и дня открытия приложения на устройстве -
и делит на активных, давно молчащих и замолчавших. «Обзор» показывает молчуну его
собственный простой; «Админ» перечисляет активность всех и даёт owner'у убрать
данные замолчавшего, но только после объявленных 90 тихих дней и с явным
подтверждением. Ничего не удаляется по таймеру: удаление - защищённое действие
человека, и владельца семьи убрать нельзя.

Доказательство: `tests/activity.ts` - **8 зелёных кейсов** (границы 30 и 90 дней
точны, вход сбрасывает часы, чужая семья их не сбрасывает, owner не удаляется).
В демо на 2027-06-01 все четверо dormant; в сам демо-день Bekzat dormant, остальные
активны. В браузере карточка показала Bekzat 180 дней с кнопкой удаления, а нажатие
без галочки ответило "Tick the box first." и ничего не удалило.

**Show / Показать.** Admin panel -> Member activity: read each member's idle days
and level. Click "Remove dormant data" and show the confirmation gate. Sign in as
the silent Bekzat and show the idle notice on the Dashboard.

**Next week / Следующая неделя.** Add an export of the activity report. Добавить
экспорт отчёта активности.

---

## 4 · Aiganym Alikhan (24B031623) - the badge animation promise, closed

**EN.** Alikhan's promise from the last defence was one small badge-progress
animation. The badge bars on the Dashboard now fill from left to right on mount
(`.badge-fill` in `src/index.css`), and the animation is switched off for people
who ask their browser to reduce motion. The scoring rules did not change.

**RU.** Обещание Аликхан с прошлой защиты - одна небольшая анимация прогресса
бейджа. Полосы бейджей на «Обзоре» теперь заполняются слева направо при появлении
(`.badge-fill` в `src/index.css`), а при запросе уменьшенного движения анимация
выключается. Правила счёта не менялись.

**Show / Показать.** Dashboard -> the badge bars animate to their width; toggle
Russian/Kazakh and read the badge names.

---

## 5 · Almansur Baidildanov (24B031671) - the most-used-category hint, closed

**EN.** Almansur's promise was one hint for the most-used category, keeping the
two-row rule. `src/hints.ts` now offers a `frequent_category` suggestion when the
merchant words match nothing: it takes the family's most-used active category for
that direction, needs at least two rows and a clear winner, and only fills the
category when the person presses the button. A merchant-specific hint always wins
over the generic one, so the two never stack.

**RU.** Обещание Алмансура - одна подсказка для самой частой категории с правилом
двух строк. `src/hints.ts` теперь предлагает `frequent_category`, когда слова о
продавце ни с чем не совпали: берёт самую частую активную категорию семьи за
направление, требует минимум две строки и явного лидера, и заполняет категорию
только по нажатию. Подсказка по продавцу всегда важнее общей, поэтому они не
складываются.

Evidence: `tests/smart_hints.ts` grew by **4 cases** for the frequent hint. In the
browser, an unknown merchant line offered `Groceries · most-used category (25)`.

**Show / Показать.** Transactions -> One line: type a merchant that is not in the
history and press the suggested most-used category.

---

## One sentence each / По одному предложению

Ikmat: The system warns before a movement passes a monthly limit, in the form,
the one-line draft and the import, and it never blocks a deliberate choice.

Azamat: A forgotten password is recovered through Supabase Auth without the login
page ever revealing who has a household, and a signed-in member can change it.

Arman: The app tracks each member's last activity, warns the long-silent, and only
lets the owner remove a dormant account's data after the announced 90 quiet days.

Alikhan: The badge bars now animate to their earned progress and respect reduced
motion.

Almansur: When a merchant matches nothing, the family's most-used category is
offered as a button, still needing two rows and a clear winner.
