-- ============================================================================
--  Team 4 - Family Budget Tracker
--  PostgreSQL schema for Supabase (Task 09 database plan + Task 10 product)
--
--  Main action of the system: a family records one money movement (income or
--  expense) and the system immediately turns it into a balance, a budget
--  position and a report.
--
--  Entities (9): families, users, user_preferences, categories, accounts,
--                transactions, budgets, tags, transaction_tags
--  Relationships:
--    families 1:M users                    (users.family_id)
--    users    1:1 user_preferences         (user_preferences.user_id is both
--                                           PK and FK - a real 1:1 link)
--    families 1:M categories / accounts / budgets / transactions / tags
--    accounts 1:M transactions             (transactions.account_id)
--    categories 1:M transactions           (transactions.category_id)
--    categories 1:M budgets                (budgets.category_id)
--    users    1:M transactions             (transactions.created_by)
--    transactions M:N tags                 resolved by the bridge table
--                                           transaction_tags
-- ============================================================================

create extension if not exists "pgcrypto";
create extension if not exists "citext";

begin;

-- ----------------------------------------------------------------- families
create table if not exists families (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(trim(name)) >= 2),
  currency    text not null default 'KZT' check (currency in ('KZT','USD','EUR','RUB')),
  created_at  date not null default current_date,
  invite_code text,
  constraint  families_name_unique unique (name)
);

-- Task 11: a household is now created by a person, not by a seed file, so it
-- needs a short code that relatives type in to join this exact family instead
-- of starting a second copy of it.
alter table families add column if not exists invite_code text;
create unique index if not exists families_invite_code_unique
  on families(invite_code) where invite_code is not null;

-- -------------------------------------------------------------------- users
-- role is the application authorisation column read by the RLS policies.
create table if not exists users (
  id          uuid primary key default gen_random_uuid(),
  family_id   uuid not null references families(id) on delete cascade,
  full_name   text not null check (char_length(trim(full_name)) >= 2),
  email       citext not null,
  role        text not null default 'member'
                check (role in ('owner','admin','member','viewer')),
  created_at  date not null default current_date,
  constraint  users_email_unique unique (email)
);

-- Exactly one owner per family, enforced in the database.
create unique index if not exists users_single_owner
  on users(family_id) where role = 'owner';

create index if not exists idx_users_family on users(family_id);

-- ---------------------------------------------------------- user_preferences
-- 1:1 with users: the primary key is also the foreign key.
create table if not exists user_preferences (
  user_id             uuid primary key references users(id) on delete cascade,
  language            text not null default 'en' check (language in ('en','ru','kk')),
  monthly_reminder_day smallint not null default 10 check (monthly_reminder_day between 1 and 28)
);

-- ---------------------------------------------------------------- categories
-- A category belongs to one family and is either an income or an expense
-- category; the name is unique inside that pair.
create table if not exists categories (
  id         uuid primary key default gen_random_uuid(),
  family_id  uuid not null references families(id) on delete cascade,
  name       text not null check (char_length(trim(name)) >= 2),
  type       text not null check (type in ('income','expense')),
  color      text not null default '#475569',
  icon       text not null default 'tag',
  is_active  boolean not null default true
);

-- Expression uniqueness needs an index; a table constraint cannot take lower().
create unique index if not exists categories_family_name_type_unique
  on categories (family_id, lower(name), type);

create index if not exists idx_categories_family on categories(family_id);

-- ------------------------------------------------------------------ accounts
create table if not exists accounts (
  id         uuid primary key default gen_random_uuid(),
  family_id  uuid not null references families(id) on delete cascade,
  name       text not null check (char_length(trim(name)) >= 2),
  type       text not null check (type in ('cash','card','bank','mobile')),
  balance    numeric(14,2) not null default 0
);

create unique index if not exists accounts_family_name_unique
  on accounts (family_id, lower(name));

create index if not exists idx_accounts_family on accounts(family_id);

-- -------------------------------------------------------------- transactions
-- The central fact table. Every row is one money movement.
create table if not exists transactions (
  id           uuid primary key default gen_random_uuid(),
  family_id    uuid not null references families(id) on delete cascade,
  category_id  uuid not null references categories(id) on delete restrict,
  account_id   uuid not null references accounts(id)   on delete restrict,
  created_by   uuid not null references users(id)      on delete restrict,
  type         text not null check (type in ('income','expense')),
  amount       numeric(14,2) not null check (amount > 0 and amount <= 100000000),
  description  text not null check (char_length(trim(description)) >= 2),
  tx_date      date not null default current_date,
  recurrence   text not null default 'none'
                 check (recurrence in ('none','weekly','monthly','yearly')),
  is_recurring boolean not null default false,
  import_key   text
);

-- Task 11 (duplicate control): a bank statement row carries the fingerprint of
-- the movement it describes. Two uploads of the same file therefore collide on
-- (family_id, import_key) and the second one is dropped by the database rather
-- than by a polite message in the interface. The index is partial because hand
-- written movements have no key at all.
alter table transactions add column if not exists import_key text;
create unique index if not exists transactions_import_key_unique
  on transactions(family_id, import_key) where import_key is not null;

-- Rule that the application also enforces: the category must agree with the
-- type of the movement, so an expense cannot be filed under "Salary".
create or replace function enforce_category_type() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select type from categories where id = new.category_id) is distinct from new.type then
    raise exception 'category % does not match transaction type %',
      new.category_id, new.type;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_enforce_category_type on transactions;
create trigger trg_enforce_category_type
  before insert or update on transactions
  for each row execute function enforce_category_type();

-- Cross-family guard (Task 12, "защита между семьями"). A row-level policy can
-- only look at the family written into the row itself, so until now a member of
-- one household could file a movement of his own family under another family's
-- category, account or author id - the foreign keys prove the rows exist, not
-- whose they are. Every reference of a movement must live inside the same
-- family as the movement.
create or replace function enforce_family_scope() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select family_id from categories where id = new.category_id) is distinct from new.family_id then
    raise exception 'import_rejected: category % belongs to another family', new.category_id
      using errcode = '42501';
  end if;
  if (select family_id from accounts where id = new.account_id) is distinct from new.family_id then
    raise exception 'import_rejected: account % belongs to another family', new.account_id
      using errcode = '42501';
  end if;
  if (select family_id from users where id = new.created_by) is distinct from new.family_id then
    raise exception 'import_rejected: member % belongs to another family', new.created_by
      using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_enforce_family_scope on transactions;
create trigger trg_enforce_family_scope
  before insert or update on transactions
  for each row execute function enforce_family_scope();

-- The account balance is a derived value; keeping it in one place (a trigger)
-- is what makes an insert plus a balance update a single atomic transaction.
create or replace function apply_balance() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' then
    update accounts
       set balance = balance - (case when old.type = 'income' then old.amount else -old.amount end)
     where id = old.account_id;
  end if;

  if tg_op in ('INSERT','UPDATE') then
    update accounts
       set balance = balance + (case when new.type = 'income' then new.amount else -new.amount end)
     where id = new.account_id;
    return new;
  end if;

  if tg_op = 'DELETE' then
    update accounts
       set balance = balance - (case when old.type = 'income' then old.amount else -old.amount end)
     where id = old.account_id;
    return old;
  end if;

  return null;
end;
$$;

drop trigger if exists trg_apply_balance on transactions;
create trigger trg_apply_balance
  after insert or update or delete on transactions
  for each row execute function apply_balance();

create index if not exists idx_tx_family_date on transactions(family_id, tx_date);
create index if not exists idx_tx_category    on transactions(category_id);
create index if not exists idx_tx_account     on transactions(account_id);
create index if not exists idx_tx_author      on transactions(created_by);

-- ------------------------------------------------------------------- budgets
-- One spending limit per category per month.
create table if not exists budgets (
  id           uuid primary key default gen_random_uuid(),
  family_id    uuid not null references families(id) on delete cascade,
  category_id  uuid not null references categories(id) on delete cascade,
  period       text not null check (period ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  limit_amount numeric(14,2) not null check (limit_amount > 0),
  constraint budgets_category_period_unique unique (category_id, period)
);

create index if not exists idx_budgets_family_period on budgets(family_id, period);

-- Same cross-family rule as for the movements: a limit is only meaningful when
-- the category it caps belongs to the family that sets it.
create or replace function enforce_budget_scope() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select family_id from categories where id = new.category_id) is distinct from new.family_id then
    raise exception 'import_rejected: category % belongs to another family', new.category_id
      using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_enforce_budget_scope on budgets;
create trigger trg_enforce_budget_scope
  before insert or update on budgets
  for each row execute function enforce_budget_scope();

-- ---------------------------------------------------------------------- tags
create table if not exists tags (
  id         uuid primary key default gen_random_uuid(),
  family_id  uuid not null references families(id) on delete cascade,
  label      text not null check (char_length(trim(label)) >= 2)
);

create unique index if not exists tags_family_label_unique
  on tags (family_id, lower(label));

-- ------------------------------------------------------- transaction_tags
-- Bridge table: a transaction can carry several tags and a tag can be reused
-- by many transactions, so the M:N relationship needs its own table with a
-- composite primary key and two foreign keys.
create table if not exists transaction_tags (
  transaction_id uuid not null references transactions(id) on delete cascade,
  tag_id         uuid not null references tags(id)        on delete cascade,
  primary key (transaction_id, tag_id)
);

create index if not exists idx_bridge_tag on transaction_tags(tag_id);

-- ------------------------------------------------------------------ views
-- The SELECT the team presents at the defence, kept as a view so the same
-- query powers the Reports screen.
create or replace view v_category_spending
with (security_invoker = true) as
select t.family_id,
       c.name                          as category,
       to_char(t.tx_date, 'YYYY-MM')   as period,
       count(*)                        as entries,
       sum(t.amount)                   as spent
  from transactions t
  join categories   c on c.id = t.category_id
 where t.type = 'expense'
 group by t.family_id, c.name, to_char(t.tx_date, 'YYYY-MM')
 order by t.family_id, period, spent desc;

create or replace view v_budget_position
with (security_invoker = true) as
select b.family_id,
       c.name              as category,
       b.period,
       b.limit_amount,
       coalesce(sum(t.amount), 0) as spent,
       b.limit_amount - coalesce(sum(t.amount), 0) as remaining,
       round(coalesce(sum(t.amount), 0) / nullif(b.limit_amount, 0) * 100, 1) as usage_percent
  from budgets    b
  join categories c on c.id = b.category_id
  left join transactions t
         on t.category_id = b.category_id
        and t.type = 'expense'
        and to_char(t.tx_date, 'YYYY-MM') = b.period
 group by b.family_id, c.name, b.period, b.limit_amount
 order by b.family_id, b.period, usage_percent desc;

-- --------------------------------------------------- row level security
-- Supabase ships with RLS on; without these policies every read returns empty.
alter table families           enable row level security;
alter table users              enable row level security;
alter table user_preferences   enable row level security;
alter table categories         enable row level security;
alter table accounts           enable row level security;
alter table transactions       enable row level security;
alter table budgets            enable row level security;
alter table tags               enable row level security;
alter table transaction_tags   enable row level security;

-- Helper: the family of the authenticated user, read once per statement.
-- SECURITY DEFINER is essential: the helper reads the users table, and the
-- users table has a policy that calls this very helper. Without definer rights
-- the two would recurse until the stack limit (42501 / max_stack_depth).
create or replace function current_family_id() returns uuid
language sql stable security definer set search_path = public as $$
  select family_id from users where id = auth.uid()
$$;

-- The role of the logged-in member, read the same way.
create or replace function current_member_role() returns text
language sql stable security definer set search_path = public as $$
  select role from users where id = auth.uid()
$$;

-- Is an arbitrary user id inside the family of the logged-in member?
create or replace function is_family_member(member_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from users m
     where m.id = member_id
       and m.family_id = (select family_id from users where id = auth.uid())
  )
$$;

drop policy if exists "family members read their own family" on families;
create policy "family members read their own family"
  on families for select using (id = current_family_id());

drop policy if exists "same family reads members" on users;
create policy "same family reads members"
  on users for select using (family_id = current_family_id());

drop policy if exists "same family reads preferences" on user_preferences;
create policy "same family reads preferences"
  on user_preferences for select using (
    user_id = auth.uid() or is_family_member(user_id)
  );

drop policy if exists "owner and admin manage preferences" on user_preferences;
create policy "owner and admin manage preferences"
  on user_preferences for update
  using (
    user_id = auth.uid() or is_family_member(user_id)
  )
  with check (is_family_member(user_id));

drop policy if exists "same family reads categories" on categories;
create policy "same family reads categories"
  on categories for select using (family_id = current_family_id());

drop policy if exists "owner and admin write categories" on categories;
create policy "owner and admin write categories"
  on categories for all
  using (family_id = current_family_id()
     and current_member_role() in ('owner','admin'))
  with check (family_id = current_family_id());

drop policy if exists "same family reads accounts" on accounts;
create policy "same family reads accounts"
  on accounts for select using (family_id = current_family_id());

drop policy if exists "owner and admin write accounts" on accounts;
create policy "owner and admin write accounts"
  on accounts for all
  using (family_id = current_family_id()
     and current_member_role() in ('owner','admin'))
  with check (family_id = current_family_id());

drop policy if exists "same family reads transactions" on transactions;
create policy "same family reads transactions"
  on transactions for select using (family_id = current_family_id());

drop policy if exists "member and up records transactions" on transactions;
create policy "member and up records transactions"
  on transactions for insert
  with check (family_id = current_family_id()
     and current_member_role() in ('owner','admin','member'));

drop policy if exists "author or admin edits a transaction" on transactions;
create policy "author or admin edits a transaction"
  on transactions for update
  using (family_id = current_family_id()
     and (current_member_role() in ('owner','admin') or created_by = auth.uid()));

drop policy if exists "admin deletes a transaction" on transactions;
create policy "admin deletes a transaction"
  on transactions for delete
  using (family_id = current_family_id()
     and current_member_role() in ('owner','admin'));

drop policy if exists "same family reads budgets" on budgets;
create policy "same family reads budgets"
  on budgets for select using (family_id = current_family_id());

drop policy if exists "owner and admin write budgets" on budgets;
create policy "owner and admin write budgets"
  on budgets for all
  using (family_id = current_family_id()
     and current_member_role() in ('owner','admin'))
  with check (family_id = current_family_id());

drop policy if exists "same family reads tags" on tags;
create policy "same family reads tags"
  on tags for select using (family_id = current_family_id());

drop policy if exists "member and up write tags" on tags;
create policy "member and up write tags"
  on tags for all
  using (family_id = current_family_id()
     and current_member_role() in ('owner','admin','member'))
  with check (family_id = current_family_id());

drop policy if exists "same family reads the bridge" on transaction_tags;
create policy "same family reads the bridge"
  on transaction_tags for select using (
    transaction_id in (select id from transactions
                        where family_id = current_family_id())
  );

drop policy if exists "member and up write the bridge" on transaction_tags;
-- The bridge is the one table without its own family_id column, so its family is
-- only known through the two rows it points at. Checking the role alone let a
-- member of any household tag, or untag, a movement belonging to another one:
-- both sides of the link must sit inside the caller's family.
create policy "member and up write the bridge"
  on transaction_tags for all
  using (
    current_member_role() in ('owner','admin','member')
    and transaction_id in (select id from transactions where family_id = current_family_id())
    and tag_id          in (select id from tags         where family_id = current_family_id())
  )
  with check (
    current_member_role() in ('owner','admin','member')
    and transaction_id in (select id from transactions where family_id = current_family_id())
    and tag_id          in (select id from tags         where family_id = current_family_id())
  );

-- ============================================================================
--  Task 11 additions: a family that registers itself, and imports that cannot
--  be counted twice.
-- ============================================================================
-- Two lookups a person who has not signed in yet is allowed to ask for. Both
-- are SECURITY DEFINER because the users and families tables are invisible to
-- an anonymous caller: the function reads on its own rights and answers with
-- one bit of information, never with a row.
create or replace function email_is_taken(p_email text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from users where email = citext(lower(trim(p_email))))
$$;

create or replace function family_by_invite_code(p_code text) returns uuid
language sql stable security definer set search_path = public as $$
  select id from families where invite_code = upper(trim(p_code))
$$;

-- The registration card for a new device. The code is only a household name;
-- this returns no member emails, transactions or other protected rows.
create or replace function invite_family(p_code text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'family_id', f.id,
    'name', f.name,
    'invite_code', f.invite_code,
    'currency', f.currency,
    'created_at', f.created_at,
    'member_count', count(u.id),
    'has_owner', coalesce(bool_or(u.role = 'owner'), false)
  )
  from families f
  left join users u on u.family_id = f.id
  where f.invite_code = upper(trim(coalesce(p_code, '')))
  group by f.id;
$$;

-- The starting point of a brand new household: the same ten categories, four
-- accounts and six tags the offline demo opens with, so a family that registers
-- in the browser and a family that registers in the cloud start equal.
create or replace function seed_family_defaults(p_family_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into categories (family_id, name, type, color, icon) values
    (p_family_id, 'Salary',        'income',  '#16a34a', 'wallet'),
    (p_family_id, 'Freelance',     'income',  '#0891b2', 'laptop'),
    (p_family_id, 'Scholarship',   'income',  '#7c3aed', 'cap'),
    (p_family_id, 'Groceries',     'expense', '#ea580c', 'cart'),
    (p_family_id, 'Utilities',     'expense', '#ca8a04', 'bolt'),
    (p_family_id, 'Transport',     'expense', '#2563eb', 'car'),
    (p_family_id, 'Education',     'expense', '#db2777', 'book'),
    (p_family_id, 'Health',        'expense', '#dc2626', 'heart'),
    (p_family_id, 'Entertainment', 'expense', '#9333ea', 'film'),
    (p_family_id, 'Clothing',      'expense', '#0d9488', 'shirt')
  on conflict do nothing;

  insert into accounts (family_id, name, type, balance) values
    (p_family_id, 'Cash wallet',   'cash',   0),
    (p_family_id, 'Kaspi Gold',    'card',   0),
    (p_family_id, 'Halyk savings', 'bank',   0),
    (p_family_id, 'Mobile balance','mobile', 0)
  on conflict do nothing;

  insert into tags (family_id, label) values
    (p_family_id, 'weekly shopping'), (p_family_id, 'kids'),
    (p_family_id, 'urgent'),          (p_family_id, 'online'),
    (p_family_id, 'gift'),            (p_family_id, 'bills')
  on conflict do nothing;
end;
$$;

-- Registration, part one: the first person creates the household and becomes
-- its only owner. Every rule the screen shows as a green tick is raised again
-- here, because the screen can be skipped and the database cannot.
create or replace function register_family(
  p_family_name text,
  p_full_name   text,
  p_email       text,
  p_password    text,
  p_currency    text default 'KZT'
) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_email   citext := lower(trim(coalesce(p_email, '')));
  v_user_id uuid   := gen_random_uuid();
  v_family  uuid   := gen_random_uuid();
  v_code    text;
begin
  if char_length(trim(coalesce(p_family_name, ''))) < 2 then
    raise exception 'registration_rejected: the family name needs at least two characters'
      using errcode = '22023';
  end if;
  if char_length(trim(coalesce(p_full_name, ''))) < 3 then
    raise exception 'registration_rejected: a member name needs at least three characters'
      using errcode = '22023';
  end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]{2,}$' then
    raise exception 'registration_rejected: that is not an email address'
      using errcode = '22023';
  end if;
  if char_length(coalesce(p_password, '')) < 8 then
    raise exception 'registration_rejected: the password needs at least eight characters'
      using errcode = '22023';
  end if;
  if p_currency not in ('KZT','USD','EUR','RUB') then
    raise exception 'registration_rejected: unsupported currency'
      using errcode = '22023';
  end if;
  if exists (select 1 from users where email = v_email) then
    raise exception 'registration_rejected: that address already belongs to a member'
      using errcode = '23505';
  end if;
  if exists (select 1 from families where lower(name) = lower(trim(p_family_name))) then
    raise exception 'registration_rejected: a family with this name is already registered'
      using errcode = '23505';
  end if;

  -- GoTrue scans the token columns into plain strings and looks the row up by
  -- instance_id, so a NULL confirmation_token breaks the login with
  -- "converting NULL to string is unsupported" and a NULL instance_id hides the
  -- account completely. The metadata columns are what the auth endpoint writes,
  -- so an account created here has to look exactly like one created there.
  insert into auth.users (
    id, aud, role, email, encrypted_password, email_confirmed_at, instance_id,
    email_change, confirmation_token, recovery_token, email_change_token_new,
    email_change_token_current, phone_change_token, reauthentication_token,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at
  ) values (
    v_user_id, 'authenticated', 'authenticated', v_email,
    crypt(p_password, gen_salt('bf')), now(), '00000000-0000-0000-0000-000000000000',
    '', '', '', '', '', '', '', '',
    '{"provider":"email","providers":["email"]}', '{}', now(), now()
  );

  insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (gen_random_uuid(), v_user_id, v_user_id::text,
          jsonb_build_object('sub', v_user_id::text, 'email', v_email::text, 'email_verified', true),
          'email', now(), now(), now());

  insert into families (id, name, currency) values (v_family, trim(p_family_name), p_currency);
  v_code := 'F' || upper(substring(md5(v_family::text) from 1 for 4));
  update families set invite_code = v_code where id = v_family;

  insert into users (id, family_id, full_name, email, role)
  values (v_user_id, v_family, initcap(trim(p_full_name)), v_email, 'owner');

  insert into user_preferences (user_id, language, monthly_reminder_day) values (v_user_id, 'en', 10);

  perform seed_family_defaults(v_family);

  return jsonb_build_object('family_id', v_family, 'user_id', v_user_id,
                            'invite_code', v_code, 'email', v_email::text, 'role', 'owner');
end;
$$;

-- Registration, part two: everybody else arrives with the code the owner was
-- shown on their screen. They join as a member, never as an owner, and the
-- household cannot grow past ten people.
create or replace function join_family(
  p_invite_code text,
  p_full_name   text,
  p_email       text,
  p_password    text
) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_email citext := lower(trim(coalesce(p_email, '')));
  v_code  text   := upper(trim(coalesce(p_invite_code, '')));
  v_family uuid;
  v_user_id uuid := gen_random_uuid();
  v_members int;
begin
  select id into v_family from families where invite_code = v_code;
  if v_family is null then
    raise exception 'registration_rejected: no family answers to that code'
      using errcode = '22023';
  end if;
  if char_length(trim(coalesce(p_full_name, ''))) < 3 then
    raise exception 'registration_rejected: a member name needs at least three characters'
      using errcode = '22023';
  end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]{2,}$' then
    raise exception 'registration_rejected: that is not an email address'
      using errcode = '22023';
  end if;
  if char_length(coalesce(p_password, '')) < 8 then
    raise exception 'registration_rejected: the password needs at least eight characters'
      using errcode = '22023';
  end if;
  if exists (select 1 from users where email = v_email) then
    raise exception 'registration_rejected: that address already belongs to a member'
      using errcode = '23505';
  end if;
  if not exists (select 1 from users where family_id = v_family and role = 'owner') then
    raise exception 'registration_rejected: the household has no owner yet'
      using errcode = '22023';
  end if;
  select count(*) into v_members from users where family_id = v_family;
  if v_members >= 10 then
    raise exception 'registration_rejected: a household holds ten members at most'
      using errcode = '22023';
  end if;

  -- GoTrue scans the token columns into plain strings and looks the row up by
  -- instance_id, so a NULL confirmation_token breaks the login with
  -- "converting NULL to string is unsupported" and a NULL instance_id hides the
  -- account completely. The metadata columns are what the auth endpoint writes,
  -- so an account created here has to look exactly like one created there.
  insert into auth.users (
    id, aud, role, email, encrypted_password, email_confirmed_at, instance_id,
    email_change, confirmation_token, recovery_token, email_change_token_new,
    email_change_token_current, phone_change_token, reauthentication_token,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at
  ) values (
    v_user_id, 'authenticated', 'authenticated', v_email,
    crypt(p_password, gen_salt('bf')), now(), '00000000-0000-0000-0000-000000000000',
    '', '', '', '', '', '', '', '',
    '{"provider":"email","providers":["email"]}', '{}', now(), now()
  );

  insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (gen_random_uuid(), v_user_id, v_user_id::text,
          jsonb_build_object('sub', v_user_id::text, 'email', v_email::text, 'email_verified', true),
          'email', now(), now(), now());

  insert into users (id, family_id, full_name, email, role)
  values (v_user_id, v_family, initcap(trim(p_full_name)), v_email, 'member');

  insert into user_preferences (user_id, language, monthly_reminder_day) values (v_user_id, 'en', 10);

  return jsonb_build_object('family_id', v_family, 'user_id', v_user_id,
                            'invite_code', v_code, 'email', v_email::text, 'role', 'member');
end;
$$;

-- Import, duplicate proof. The caller sends the rows it wants; the family and
-- the author are taken from the token, never from the payload, and the unique
-- partial index on (family_id, import_key) decides what a second copy is. The
-- function is SECURITY INVOKER on purpose, so a viewer calling it is refused by
-- the very same insert policy that refuses a direct POST.
create or replace function import_movements(p_rows jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare
  v_row       jsonb;
  v_family    uuid := current_family_id();
  v_inserted  int  := 0;
  v_skipped   int  := 0;
  v_count     int  := 0;
begin
  if v_family is null then
    raise exception 'import_rejected: sign in as a family member first'
      using errcode = '42501';
  end if;

  for v_row in select * from jsonb_array_elements(p_rows) loop
    begin
      insert into transactions
        (family_id, category_id, account_id, created_by, type, amount, description, tx_date, import_key)
      values
        (v_family,
         (v_row->>'categoryId')::uuid,
         (v_row->>'accountId')::uuid,
         auth.uid(),
         v_row->>'type',
         (v_row->>'amount')::numeric,
         coalesce(nullif(trim(v_row->>'description'), ''), 'bank import'),
         (v_row->>'date')::date,
         v_row->>'importKey')
      on conflict (family_id, import_key) where import_key is not null do nothing;
      get diagnostics v_count = row_count;
      if v_count > 0 then v_inserted := v_inserted + 1; else v_skipped := v_skipped + 1; end if;
    exception when others then
      v_skipped := v_skipped + 1;
    end;
  end loop;

  return jsonb_build_object('requested', jsonb_array_length(p_rows),
                            'inserted', v_inserted, 'skipped', v_skipped);
end;
$$;

grant execute on function email_is_taken(text)                       to anon, authenticated;
grant execute on function family_by_invite_code(text)                to anon, authenticated;
grant execute on function invite_family(text)                        to anon, authenticated;
grant execute on function seed_family_defaults(uuid)                 to authenticated;
grant execute on function register_family(text, text, text, text, text) to anon, authenticated;
grant execute on function join_family(text, text, text, text)        to anon, authenticated;
grant execute on function import_movements(jsonb)                    to authenticated;

commit;
