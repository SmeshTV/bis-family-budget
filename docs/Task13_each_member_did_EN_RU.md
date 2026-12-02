# Task 13 - what each of us did / что сделал каждый

Family Budget Tracker · KBTU INFT3107 · Team 4 · defence 26.11.2026

Repo: https://github.com/SmeshTV/bis-family-budget

Verified local batch on 23.11.2026: `npm test` gives **218 passed, 0 failed**. `npm run lint` gives **0 errors, 8 warnings**. `npm run build` gives one JavaScript file of **414.70 kB, 128.48 kB gzipped**, and one CSS file of **16.39 kB, 4.07 kB gzipped**. `npm run docs:stats` prints every demo number below from the real dataset.

The current live run gives **238 passed, 0 failed, 238 registered**. The `invite_family()` migration is applied, and live check 20 now passes against the real PostgreSQL project. On 24.11.2026 Netlify published this verified batch at https://kbtu-family-budget.netlify.app with deploy `6b048db6ef1f6dd21e905e58`. The InfinityFree package contains the same `dist` and is waiting only for the hosting login before upload.

The five assignments are gamification (Alikhan), smart hints (Almansur), remembered category, manual category choice and visual statistics (Ikmat), protection between families and joining (Azamat), deployment and personal status/statistics (Arman).

---

## 1 · Aiganym Alikhan (24B031623) - gamification and a shareable family result

**EN.** Alikhan was absent, so the team implemented her area instead of leaving an empty cell. The Dashboard shows points, a daily cap, streak multipliers, badges, the family savings goal and a leaderboard. The score is not stored in a table: it is recomputed from movements, so deleting a movement removes its points. A category kept inside its monthly limit gives every member the same 25-point household bonus. Badges explain their own rule and progress in English, Russian and Kazakh.

The small follow-up for this week is `shareSummary` in `src/gamify.ts`. It turns the same period totals and leaderboard into one text message for a family chat. It does not send or copy anything by itself. Copying remains an explicit action, and the message uses the language and currency already selected in the app.

Evidence: `tests/gamification.ts` has **25 passing cases**. On the demo ledger for 2026-11, Aigerim has 246 points, 35 movements, 34 active days and 4 of 7 badges; Dias has 235 points, 30 movements, 29 active days and 4 of 7; Madina has 214 points, 19 movements, 19 active days and 3 of 7. Seven budgets are kept, so the household bonus is 175 points for each member. The viewer is not on the leaderboard. November savings are KZT 561,000, and no success is claimed while no target is entered.

**RU.** Аликхан отсутствовала, поэтому команда реализовала её часть вместо пустой ячейки. На «Обзоре» видны баллы, дневной лимит, множители серии, бейджи, цель накоплений и доска участников. Счёт не хранится в таблице: он каждый раз пересчитывается из движений, поэтому удалённое движение уносит свои баллы. Категория, удержанная в лимите месяца, даёт каждому одинаковые 25 баллов за результат семьи. Бейдж сам объясняет правило и прогресс на английском, русском и казахском.

Небольшое улучшение этой недели - `shareSummary` в `src/gamify.ts`. Он собирает те же итоги периода и доску в одно сообщение для семейного чата. Сам ничего не отправляет и не копирует. Копирование остаётся явным действием, а язык и валюта берутся из уже выбранных настроек.

Доказательство: `tests/gamification.ts` - **25 зелёных кейсов**. На демо-базе за 2026-11 у Аигерим 246 баллов, 35 движений, 34 активных дня и 4 бейджа из 7; у Диаса 235 баллов, 30 движений, 29 дней и 4 из 7; у Мадины 214 баллов, 19 движений, 19 дней и 3 из 7. Семь лимитов удержаны, поэтому бонус семьи - 175 баллов каждому. Viewer на доске отсутствует. За ноябрь отложено 561 000 KZT, но без введённой цели успех не объявляется.

**Show / Показать.** Dashboard → the score, badges and leaderboard. Copy the family summary and show that it opens as ordinary text, not as an automatic message. Switch the language and show that badge names and the copied text change with it.

**Next week / Следующая неделя.** Add one small badge-progress animation and nothing else. Добавить одну небольшую анимацию прогресса бейджа, больше ничего не менять.

---

## 2 · Almansur Baidildanov (24B031671) - smart hints for one-line entry

**EN.** The one-line parser from the previous week stays in charge of what a sentence means. The new `src/hints.ts` only offers suggestions from the same family's existing movements. A category or account suggestion needs at least two matching rows and a clear winner. A repeated exact description may suggest the usual amount. A tie offers nothing. Inactive categories, another family's history and a wrong transaction type are excluded.

A suggestion changes nothing until the person presses its button. `applySmartHint` fills only the named field, and Save still uses the normal validated transaction path. This makes entry faster without silently changing a phrase.

Evidence: `tests/smart_hints.ts` has **9 passing cases**. The real demo run parses `12.11 4200 продукты каспи weekly shopping` as 2026-11-12, expense 4,200, Groceries, Cash wallet, note preserved. History then offers Kaspi Gold as the usual account with **3 supporting movements**. Pressing it changes only the account from Cash wallet to Kaspi Gold. No transaction is saved during the suggestion.

**RU.** Парсер одной строки из прошлой недели по-прежнему решает, что означает фраза. Новый `src/hints.ts` только предлагает варианты по уже записанным движениям этой же семьи. Для категории или счёта нужно минимум две подходящие строки и явный лидер. Повторяющееся точное описание может подсказать обычную сумму. При равенстве подсказки нет. Выключенные категории, история другой семьи и неверный тип движения исключаются.

Подсказка ничего не меняет, пока человек не нажмёт её кнопку. `applySmartHint` заполняет только названное поле, а сохранение идёт через обычную проверенную запись движения. Ввод становится быстрее, но фраза не меняется незаметно.

Доказательство: `tests/smart_hints.ts` - **9 зелёных кейсов**. Реальный демо-прогон разбирает `12.11 4200 продукты каспи weekly shopping` как 2026-11-12, расход 4 200, Groceries, Cash wallet с сохранённым примечанием. История предлагает Kaspi Gold как обычный счёт на основании **3 движений**. Нажатие меняет только счёт с Cash wallet на Kaspi Gold. Подсказка не сохраняет движение.

**Show / Показать.** Transactions → One line per movement. Type the example, read the parsed chips, then press the Kaspi Gold suggestion and show that only the account changes.

**Next week / Следующая неделя.** Add one hint for the most-used category and keep the same two-row rule. Добавить одну подсказку для самой частой категории, сохранив правило двух строк.

---

## 3 · Ikmat Samal (24B031816) - category memory, manual choice and visual personal statistics

**EN.** `src/categoryMemory.ts` remembers the last category explicitly chosen for a merchant. The key belongs to one family. A remembered category must still exist, be active and match the transaction type. The memory fills a suggestion in the import preview; the person can still change it. Blocked browser storage means no memory, never a failed import.

Manual category choice remains available for every held row. `applyImportChoices` rechecks family ownership, category type, activity, duplicates and row status before saving, so a stale preview cannot carry a deleted or foreign category into the ledger.

The Dashboard now has a personal statistics card with member and month selectors, role, status, income, expense, net result, movements, active days, last activity, imported count and top expense category. A compact income/expense bar shows the visual split without a chart dependency.

Evidence: `tests/category_memory.ts` has **8 passing cases**, `tests/personal_stats.ts` has **8**, and the earlier XLSX and shop suites still pass. In the real browser, a Halyk `.xlsx` produced 10 new rows, 0 duplicates, 2 rows needing a category and 0 unreadable. Utilities was chosen manually, the modal was closed and reopened, and Utilities was recalled for the same merchant. The test memory entry was removed and no import was committed, so the demo ledger stayed at 84 movements.

For 2026-11 the real demo numbers are: Aigerim, active, income 367,200, expense 53,300, net 313,900, 5 movements, 4 active days, 87% income share, top category Groceries. Dias, active, income 333,900, expense 58,700, net 275,200, 3 movements, 2 active days, 85% income share, top category Groceries. Madina, active, income 0, expense 28,100, net -28,100, 2 movements, 2 active days, top category Health. Bekzat is a viewer with zero activity and zero totals.

**RU.** `src/categoryMemory.ts` запоминает последнюю категорию, которую человек явно выбрал для продавца. Ключ принадлежит одной семье. Сохранённая категория должна существовать, быть включённой и соответствовать типу движения. Память подставляет предложение в предпросмотр импорта, но человек может его изменить. Если хранилище браузера недоступно, памяти просто нет, импорт не ломается.

Ручной выбор категории остаётся для каждой отложенной строки. `applyImportChoices` перед сохранением повторно проверяет семью, тип и активность категории, дубли и состояние строки, поэтому устаревший предпросмотр не пронесёт удалённую или чужую категорию в журнал.

На «Обзоре» появилась карточка личной статистики с выбором участника и месяца, ролью, статусом, приходом, расходом, итогом, числом движений, активными днями, последней датой, импортом и главной категорией расходов. Компактная полоса прихода и расхода показывает визуальное соотношение без библиотеки графиков.

Доказательство: `tests/category_memory.ts` - **8 зелёных кейсов**, `tests/personal_stats.ts` - **8**, прежние сюиты XLSX и магазинов тоже проходят. В настоящем браузере Halyk `.xlsx` дал 10 новых строк, 0 дублей, 2 строки без категории и 0 нечитаемых. Utilities выбрали вручную, окно закрыли и открыли снова, и Utilities вспомнилась для того же продавца. Тестовую запись памяти удалили, импорт не сохраняли, поэтому демо-журнал остался на 84 движениях.

За 2026-11 реальные демо-числа: Аигерим, активна, приход 367 200, расход 53 300, итог 313 900, 5 движений, 4 активных дня, доля прихода 87%, главная категория Groceries. Диас, активен, приход 333 900, расход 58 700, итог 275 200, 3 движения, 2 дня, доля прихода 85%, Groceries. Мадина, активна, приход 0, расход 28 100, итог -28 100, 2 движения, 2 дня, Health. Бекзат - viewer без движений, все суммы нулевые.

**Show / Показать.** Dashboard → change the member and month, then read the status and the income/expense bar. Import the Halyk sample, choose Utilities once, reopen the same file and show the recalled category before saving.

**Next week / Следующая неделя.** Add one small monthly category bar to the same card. Добавить одну небольшую полосу категорий за месяц в эту же карточку.

---

## 4 · Azamat Abilda (24B031594) - family boundaries and joining by code

**EN.** `familyDb(db, familyId)` now narrows families, users, preferences, categories, accounts, tags, transaction links, movements and budgets before the Dashboard, Transactions, Reports, Budgets, Admin and search read them. `TxRow` also checks the movement's own family.

The client store now uses `canActInFamily` for category, account, member, role, budget and tag mutations. It rejects a missing session, a foreign family, a foreign row and a missing role before local state or the outbox changes. Category updates preserve id and family. The store keeps one owner per family. Import preview, commit and duplicate detection require the current session instead of falling back to the first family.

Joining now has a dedicated code lookup, a safe family card, real member count, owner validation and a clear error when the server cannot answer. `invite_family(p_code)` returns only family id, name, code, currency, creation date, member count and whether an owner exists. It never returns members, email addresses or money. `join_family` remains the only write path and refuses a household without an owner.

Evidence: `tests/family_scope.ts` has **15 passing cases** across family scope and family access. The demo run returns 3 leaderboard members for the selected family and 0 for an unknown family. All 20 live checks pass against real PostgreSQL, including the anonymous invite lookup. In the local browser, `F0008` finds Serik family and `F9999` creates no account and returns no family card.

**RU.** `familyDb(db, familyId)` теперь сужает семьи, участников, настройки, категории, счета, теги, связи тегов, движения и бюджеты до чтения на «Обзоре», «Операциях», «Отчётах», «Бюджетах», «Админе» и в поиске. `TxRow` дополнительно проверяет семью самого движения.

Клиентский store теперь использует `canActInFamily` для категорий, счетов, участников, ролей, бюджетов и тегов. Он отказывает без сессии, при чужой семье, чужой строке или нехватке роли до изменения локального состояния и outbox. Обновление категории сохраняет id и семью. В store остаётся один owner на семью. Предпросмотр импорта, сохранение и поиск дублей требуют текущую сессию вместо отката к первой семье.

Вход по коду получил отдельный поиск, безопасную карточку семьи, реальное число участников, проверку owner и понятную ошибку, если сервер не ответил. `invite_family(p_code)` возвращает только id, имя, код, валюту, дату создания, число участников и наличие owner. Участников, email и денег он не отдаёт. `join_family` остаётся единственным путём записи и отказывает семье без owner.

Доказательство: `tests/family_scope.ts` - **15 зелёных кейсов** по области семьи и правам. Демо-прогон возвращает 3 участника доски для выбранной семьи и 0 для неизвестной. Все 20 живых проверок проходят против реального PostgreSQL, включая анонимный поиск приглашения. В локальном браузере `F0008` находит Serik family, а `F9999` не создаёт аккаунт и не показывает карточку семьи.

**Show / Показать.** Run `npm test` and read the family scope and family access groups. Open Join with a code, show the safe family card for `F0008`, then show that an unknown code returns no card and creates no account.

**Next week / Следующая неделя.** Add a copy-invite-code button on the family card. Добавить кнопку копирования кода приглашения на карточке семьи.

---

## 5 · Arman Nurmakhanbetov (24B031935) - personal status/statistics and the verified publication batch

**EN.** Personal statistics use one clock and one scope: the selected member, the selected month, the member's family and `createdBy`. A member with at least one movement in the month is active. A member who joined in that month and has no movements is new. Everyone else is inactive. A viewer still receives a zero row instead of disappearing.

`src/personalStats.ts` computes income, expense, net, movement count, imported count, active days, last activity and the top expense category. The card is on the main Dashboard and uses the existing English, Russian and Kazakh dictionary. No chart package was added for the visual split.

Evidence: `tests/personal_stats.ts` has **8 passing cases**, including family and author isolation, viewer totals, unknown users, new/active/inactive rules, imported rows and summed top-category selection. The complete offline suite is 218 green and the live suite is 238 green. The production build is 414.70 kB JavaScript and 16.39 kB CSS. Netlify deploy `6b048db6ef1f6dd21e905e58` is live, and the public page loads the new personal-statistics card and the new asset filenames.

The publication batch was released only after the live database check turned green. The same verified `dist` is packaged for InfinityFree; its upload remains pending because the hosting session expired in the in-app browser.

**RU.** Личная статистика использует одни часы и одну область: выбранный участник, выбранный месяц, его семья и `createdBy`. Участник с хотя бы одним движением за месяц активен. Тот, кто присоединился в этом месяце и ещё ничего не записал, новый. Остальные неактивны. Viewer получает нулевую строку, а не исчезает с экрана.

`src/personalStats.ts` считает приход, расход, итог, число движений, импорт, активные дни, последнюю дату и главную категорию расходов. Карточка находится на главном «Обзоре» и использует существующий словарь английского, русского и казахского. Для визуального соотношения библиотека графиков не добавлялась.

Доказательство: `tests/personal_stats.ts` - **8 зелёных кейсов**, включая изоляцию по семье и автору, суммы viewer, неизвестного участника, правила new/active/inactive, импорт и выбор главной категории по сумме. Полная офлайн-сюита - 218 зелёных, живая - 238 зелёных. Продакшн-сборка - 414.70 kB JavaScript и 16.39 kB CSS. Netlify-деплой `6b048db6ef1f6dd21e905e58` уже живой, публичная страница загружает новую карточку статистики и новые имена файлов.

Партия выпущена только после зелёной живой проверки базы. Та же проверенная `dist` упакована для InfinityFree, загрузка ждёт только входа на хостинг, потому что сессия во встроенном браузере истекла.

**Show / Показать.** Dashboard → choose a member and month, show the status and totals, then switch to the viewer and show zero activity. Run `npm test` from the project folder and read the final count.

**Next week / Следующая неделя.** Check both public links from a phone and keep the same build on both hosts. Проверить обе ссылки с телефона и держать на обоих хостах одну сборку.

---

## One sentence each / По одному предложению

Aiganym: Our score is recomputed from movements, and the family summary is copied only when a person asks for it.

Almansur: Smart hints use this family's history, need a clear winner and change the draft only after an explicit press.

Ikmat: The chosen category is remembered per family, every import row can still be changed, and the main page shows the member's real monthly result.

Azamat: Every screen and every store mutation asks which family and which role, and joining by code returns a safe card instead of private family data.

Arman: Personal statistics count only the selected member and month, and the verified build reached Netlify only after all 238 live checks passed.
