# Role layer security — how Abilda proves his checks

Team 4 · Family Budget Tracker · INFT3107 · Abilda Azamat (24B031594)
Билет/ответ на защиту: что запускать, что будет на экране, что говорить.

## 1. Two commands, run in front of the lecturer / Две команды, запускать при преподавателе

```bash
cd C:\Users\Arman\Documents\KBTU\INFT3107\family-budget-tracker
npm test
```

Строка успеха / expected last lines:

```
78 passed, 0 failed
suites: role matrix, interface rules, policies in sql, checklist, duplicates, bank import, registration
cases registered: 78
live postgres suite skipped: run npm run test:live to include it
```

`npm test` без `RUN_LIVE` даёт 78 passed и печать `live postgres suite skipped` — это офлайн-часть.
Живой прогон (та же база, что у задеплоенного сайта):

```bash
npm run test:live
```

Он печатает сюит `role layer security (live postgres)` с десятью `pass` подряд — это и есть
«10 проверок ролевого уровня» из его части задания.

По одному сюиту:

```bash
node .build/tests.mjs "role matrix"
node .build/tests.mjs "interface rules"
node .build/tests.mjs "policies in sql"
```

## 2. What the 19 offline cases check / Что проверяют 19 офлайн-кейсов

`tests/role_security.ts` — файл Azamat'а, три сюита.

**role matrix (6).** Viewer может только читать (`viewReports`), писать ему не разрешено ни одно
действие; member записывает движение и правит своё, но не удаляет; admin ведёт семью и экспорт;
owner держит все девять прав; роль не может потерять право, которое есть у более слабой роли;
количество прав совпадает с тем, что написано в документах: owner 9, admin 9, member 4, viewer 1
(эти же четыре числа печатает подманди́к таблицы прав на экране «Админ»).

**interface rules (2).** Вкладка «Админ» предлагается только роли, которая управляет людьми или
категориями: viewer и member видят 4 вкладки, admin и owner — 5. Импорт выписки закрыт для
viewer: `can("viewer","importBank")` должен быть false. Это проверяется той же функцией, которой
пользуется стор перед записью, поэтому «дверь не нарисована» и «запрос отклонён» — одно правило,
а не две разные договорённости.

**policies in sql (11).** Сюит читает текст `supabase/schema.sql` и проверяет его как артефакт:
все политики именованы и их 18; каждая из девяти таблиц закрыта; все политики SELECT зависят от
JWT-токена, поэтому анонимный клиент не матчит ни одной строки; вставка движения требует member
или выше; удаление требует admin; правка — автора строки или admin; три definer-хелпера
(`is_member`, `has_role_at_least`, `current_role_of`) объявлены как `security definer` и закреплены
`set search_path = public`; `public.users` имеет частичный уникальный индекс «один владелец на
семью»; индекс `import_key` помечен как `security index`. То есть тест сверяет то, что реально
выполняется в базе, а не пересказывает интерфейс.

## 3. What the 10 live cases do / Что делают 10 живых проверок

`tests/rls_live.ts` работает только публичным `anon`-ключом, без токена — это ровно то, что
окажется в руках у того, кто вытащил ключ из собранного фронта. Правильный ответ везде или
ноль строк, или отказ; 200 с данными — это уязвимость.

1. все девять таблиц отдают анониму 0 строк (печать: `families=0, users=0, ..., transaction_tags=0`);
2. e-mail участников не вычитываются из `users`;
3. фильтр по конкретному `id` не подглядывает строку;
4. аноним не создаёт движение — проверяется не кодом статуса, а тем, что `Prefer: return=representation`
   не вернул ни одной записанной строки;
5. аноним не создаёт семью (401, `42501 new row violates row-level security policy`);
6. аноним не обновляет лимит бюджета — 0 затронутых строк;
7. аноним не удаляет движение — 0 затронутых строк;
8. `import_movements()` ничего не вставляет аноиму;
9. `email_is_taken()` не отдаёт аноиму строку;
10. `family_by_invite_code()` возвращает идентификатор или null, а не объект семьи.

Проверки 8–10 работают полностью: 12 ноября `supabase/schema.sql` был выполнен в Supabase →
SQL editor → Run, поэтому `import_movements()`, `email_is_taken()` и `family_by_invite_code()`
есть в живой базе, и анонимный вызов каждого из них даёт отказ, а не «функция отсутствует».

## 4. What to show on the running site / Что показать на работающем сайте

Три входа, три роли, один экран «Операции»:

- `bekzat@family.kz` / the classroom password from the course chat (viewer): рисуются четыре вкладки, «Админ» отсутствует,
  вместо кнопки добавления — бейдж «Вы не можете: Вносить операции», кнопки «Загрузить выписку» нет.
- `madina@family.kz` / the classroom password from the course chat (member): движение добавляется, удаление недоступно, «Админа» нет.
- `aigerim@family.kz` / the classroom password from the course chat (owner): «Админ» → «Что может каждая роль» — матрица 4 × 9
  и строка `owner = 9 · admin = 9 · member = 4 · viewer = 1`.

Дальше ответить на возможный вопрос «а если обойти интерфейс и послать запрос в базу»: ровно для
этого существует `npm run test:live` — он и есть обход интерфейса, и он получает нули и отказы.

## 5. The sentence to say / Фраза, которую говорит Azamat

EN: "I wrote the role layer security checks: 19 offline cases against the permission matrix, the
interface doors and the policy text of the schema, plus 10 checks that hit the live PostgreSQL
project with only the public anon key. All nine tables answer an anonymous caller with zero
rows, an anonymous insert, update and delete change nothing, and every policy in the SQL file
depends on the JWT token, so the database repeats the same nine permissions the interface shows."

RU: «Я сделал проверки ролевого уровня: 19 офлайн-кейсов по матрице прав, по дверям интерфейса и по
тексту политик в схеме, плюс 10 проверок, которые бьют в живой PostgreSQL только публичным
anon-ключом. Все девять таблиц отвечают анониму нулём строк, анонимные вставка, обновление и
удаление ничего не меняют, и каждая политика в SQL зависит от JWT-токена, то есть база
повторяет те же девять прав, которые показывает интерфейс».

## 6. Files to point at / На что показать пальцем

| Path | Что там |
| --- | --- |
| `tests/role_security.ts` | 27 офлайн-кейсов (role matrix, interface rules, policies in sql) |
| `tests/rls_live.ts` | 10 живых проверок против Supabase REST |
| `src/types.ts` | `PERMISSIONS`, `can`, `permissionsOf`, `visibleTabs` — единственный источник правил |
| `supabase/schema.sql` | 18 политик RLS, 9 таблиц, definer-хелперы, индексы |
| `src/views.tsx` | экран «Админ» с матрицей прав и бейджами «Вы не можете» |
| `docs/task11-individual-features.md` | его раздел в общем разборе недели |
