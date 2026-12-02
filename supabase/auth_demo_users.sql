-- Demo household: make the four seeded members real sign-in accounts.
--
-- supabase/seed.sql fills the public schema, but a person can only log in with a
-- row in auth.users, and PostgreSQL keeps them apart on purpose. This script
-- inserts the four accounts with the SAME ids the seed already used in
-- public.users, so the RLS helper current_family_id() finds the member row the
-- moment a token is issued, and the household opens with its own movements.
--
-- Re-runnable: an existing account only gets its password reset, never duplicated.
--
-- The end-term rules keep passwords out of the repository, so REPLACE_WITH_CLASSROOM_PASSWORD
-- stands in for the shared demo password: swap it for the value handed out in the
-- course chat before running this script.

set search_path = public, extensions;
create extension if not exists pgcrypto with schema extensions;

-- A row written by hand must look like a row written by the auth service:
-- instance_id is the nil UUID on every hosted project, and GoTrue reads the
-- token columns as plain strings, so NULL in any of them turns a login into
-- "Database error". Empty strings, and the ON UPDATE below repairs rows that
-- were created before this script knew about them.
insert into auth.users
  (id, aud, role, email, encrypted_password, email_confirmed_at, instance_id, email_change,
   confirmation_token, recovery_token, email_change_token_new,
   email_change_token_current, phone_change_token, reauthentication_token,
   raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
  ('14a8ccc0-dd26-25d5-f125-26a880a504fb', 'authenticated', 'authenticated', 'aigerim@family.kz', crypt('REPLACE_WITH_CLASSROOM_PASSWORD', gen_salt('bf')), now(), '00000000-0000-0000-0000-000000000000',
   '', '', '', '', '', '', '',
   '{"provider":"email","providers":["email"]}', '{"full_name":"Aigerim Serikkyzy"}', now(), now()),
  ('7341fe3b-e808-0faf-2d9c-b6b27ba418f6', 'authenticated', 'authenticated', 'dias@family.kz', crypt('REPLACE_WITH_CLASSROOM_PASSWORD', gen_salt('bf')), now(), '00000000-0000-0000-0000-000000000000',
   '', '', '', '', '', '', '',
   '{"provider":"email","providers":["email"]}', '{"full_name":"Dias Almasov"}', now(), now()),
  ('a3610dc2-9bbf-5652-8d40-7f191f925553', 'authenticated', 'authenticated', 'madina@family.kz', crypt('REPLACE_WITH_CLASSROOM_PASSWORD', gen_salt('bf')), now(), '00000000-0000-0000-0000-000000000000',
   '', '', '', '', '', '', '',
   '{"provider":"email","providers":["email"]}', '{"full_name":"Madina Diaskyzy"}', now(), now()),
  ('6c73efa6-02a9-cf41-ff08-0f44ed5e5d53', 'authenticated', 'authenticated', 'bekzat@family.kz', crypt('REPLACE_WITH_CLASSROOM_PASSWORD', gen_salt('bf')), now(), '00000000-0000-0000-0000-000000000000',
   '', '', '', '', '', '', '',
   '{"provider":"email","providers":["email"]}', '{"full_name":"Bekzat Serikuly"}', now(), now())
on conflict (id) do update
  set encrypted_password = excluded.encrypted_password,
      email_confirmed_at = coalesce(auth.users.email_confirmed_at, now()),
      instance_id = excluded.instance_id,
      email_change = '',
      confirmation_token = '',
      recovery_token = '',
      email_change_token_new = '',
      email_change_token_current = '',
      phone_change_token = '',
      reauthentication_token = '',
      updated_at = now();

-- What the screen and the store must now agree on: one auth account per member
-- row, same id, same family.
select u.email as auth_email,
       (u.id = m.id) as same_id,
       m.full_name as member,
       m.role,
       f.name as family,
       f.invite_code
  from auth.users u
  join public.users m on m.id = u.id
  join public.families f on f.id = m.family_id
 where u.email like '%@family.kz'
 order by m.role, m.full_name;
