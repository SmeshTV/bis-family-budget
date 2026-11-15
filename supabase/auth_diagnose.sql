-- ============================================================================
--  Диагностика входа через Supabase Auth (только чтение, ничего не меняет).
--
--  Supabase пишет пользователей сам в схему auth. Мы создаём их внутри
--  register_family() / join_family(), потому что анонимный ключ не имеет права
--  трогать auth. Этот запрос показывает, чем наша строка отличается от строки,
--  которую создала служба авторизации, - и объясняет "Invalid login credentials".
--
--  Вставить целиком в Supabase -> SQL Editor -> Run, результат прислать мне.
-- ============================================================================

-- 1. Как выглядит таблица auth.users в этом проекте (состав колонки важен).
select 1 as section, column_name || '  default=' || coalesce(column_default, '-') as line
  from information_schema.columns
 where table_schema = 'auth' and table_name = 'users'
 order by ordinal_position

union all

-- 2. Последние строки auth: чей это email, какой instance_id, подтверждён ли,
--    какой длины хеш пароля и есть ли row в auth.identities.
select 2 as section, line from (
  select coalesce(email, '(нет email)')
         || ' | instance_id=' || coalesce(instance_id::text, 'NULL')
         || ' | aud=' || coalesce(aud, 'NULL')
         || ' | role=' || coalesce(role, 'NULL')
         || ' | confirmed_at=' || coalesce(email_confirmed_at::text, 'NULL')
         || ' | is_sso_user=' || coalesce(is_sso_user::text, '-')
         || ' | banned=' || coalesce(banned_until::text, '-')
         || ' | hash=' || left(coalesce(encrypted_password, ''), 7)
         || ' len=' || coalesce(length(encrypted_password), 0)::text
         || ' | identities=' || (select count(*)::text from auth.identities i where i.user_id = u.id)
         || ' | app_meta=' || coalesce(raw_app_meta_data::text, 'NULL')
         as line,
         created_at
    from auth.users u
   order by created_at desc
   limit 12
) recent

union all

-- 3. Какие таблицы живут в auth - нужно, чтобы понять, какую из них заполняет
--    сама служба при обычном signup.
select 3 as section, table_name as line
  from information_schema.tables
 where table_schema = 'auth'
 order by table_name

order by 1, 2;
