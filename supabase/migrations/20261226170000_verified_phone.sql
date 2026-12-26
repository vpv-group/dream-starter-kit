-- A phone number proven with a texted code (docs/AUTH.md → Phone numbers).
--
-- Supabase Auth holds the verified number (auth.users.phone), which is also a
-- way to log in. profiles.phone stays the number people and staff see and
-- edit; phone_verified_at says it is the verified one.
--
-- 1. profiles.phone_verified_at: always worked out here from Supabase Auth,
--    whoever writes the row, so nobody can claim a number they didn't prove.
-- 2. profiles.phone_skipped_at: "Not now" on an optional phone step.
-- 3. Changing the number to another one also ends logging in with the old one:
--    it may belong to someone else by then.
--
-- Append-only + idempotent-friendly. docs/ERD.md.

alter table public.profiles add column if not exists phone_verified_at timestamptz;
alter table public.profiles add column if not exists phone_skipped_at timestamptz;

comment on column public.profiles.phone_verified_at is
  'When the person proved this phone number with a texted code. Null = not verified. Set by triggers from Supabase Auth, never by a client.';
comment on column public.profiles.phone_skipped_at is
  'When the person chose "Not now" on the optional phone step of sign-up.';

-- phone_verified_at is deliberately NOT granted.
grant update (phone_skipped_at) on public.profiles to authenticated;

create or replace function private.phone_digits(_phone text)
returns text
language sql
immutable
set search_path = ''
as $$
  select nullif(regexp_replace(coalesce(_phone, ''), '\D', '', 'g'), '');
$$;

create or replace function private.profiles_phone_verified()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  select u.phone_confirmed_at
    into new.phone_verified_at
    from auth.users u
   where u.id = new.id
     and private.phone_digits(u.phone) = private.phone_digits(new.phone);
  -- No row: the number isn't the verified one.
  if not found then
    new.phone_verified_at := null;
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_phone_verified on public.profiles;
create trigger profiles_phone_verified
  before insert or update of phone, phone_verified_at on public.profiles
  for each row execute function private.profiles_phone_verified();

-- Supabase confirmed (or lost) a number: copy it to the profile.
create or replace function private.handle_user_phone()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if private.phone_digits(new.phone) is not null and new.phone_confirmed_at is not null then
    update public.profiles
       set phone = '+' || private.phone_digits(new.phone)
     where id = new.id;
  else
    update public.profiles
       set phone_verified_at = null
     where id = new.id
       and phone_verified_at is not null;
  end if;
  return new;
end;
$$;

-- Named to run after on_auth_user_created, which makes the profile.
drop trigger if exists on_auth_user_phone on auth.users;
create trigger on_auth_user_phone
  after insert or update of phone, phone_confirmed_at on auth.users
  for each row execute function private.handle_user_phone();

-- The person (or staff) moved to another number: stop accepting the old one.
-- An account with no email keeps it, or nobody could log in to it again.
create or replace function private.profiles_release_phone_login()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  _released uuid;
begin
  update auth.users u
     set phone = null,
         phone_confirmed_at = null
   where u.id = new.id
     and u.phone is not null
     and u.email_confirmed_at is not null
     and private.phone_digits(u.phone) is distinct from private.phone_digits(new.phone)
  returning u.id into _released;
  if _released is not null then
    delete from auth.identities i
     where i.user_id = _released and i.provider = 'phone';
  end if;
  return null;
end;
$$;

drop trigger if exists profiles_release_phone_login on public.profiles;
create trigger profiles_release_phone_login
  after update of phone on public.profiles
  for each row
  when (old.phone_verified_at is not null and new.phone_verified_at is null)
  execute function private.profiles_release_phone_login();

do $$
declare
  f text;
begin
  foreach f in array array[
    'private.phone_digits(text)',
    'private.profiles_phone_verified()',
    'private.handle_user_phone()',
    'private.profiles_release_phone_login()'
  ] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
  end loop;
end;
$$;

-- The CMS copy (cms.users) shows whether the number is verified.
drop trigger if exists profiles_enqueue_cms_sync on public.profiles;
create trigger profiles_enqueue_cms_sync
  after insert or update of email, display_name, first_name, last_name, avatar_url, phone, phone_verified_at, title, is_staff, is_anonymous
  on public.profiles
  for each row execute function private.enqueue_cms_user_sync();
