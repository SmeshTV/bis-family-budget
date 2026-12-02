
begin;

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

revoke all on function invite_family(text) from public;
grant execute on function invite_family(text) to anon, authenticated;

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

revoke all on function join_family(text, text, text, text) from public;
grant execute on function join_family(text, text, text, text) to anon, authenticated;

commit;
