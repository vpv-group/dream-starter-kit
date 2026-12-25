-- First and last name, and finishing sign-up (docs/AUTH.md → Names and the
-- steps after sign-up).
--
-- 1. profiles.first_name / last_name: member-editable. `display_name` stays
--    the public name and follows them until the person picks their own.
-- 2. profiles.signup_completed_at: written by the server only. Existing
--    accounts are marked complete, so nobody is sent through sign-up again.
--
-- Append-only + idempotent-friendly. docs/ERD.md.

alter table public.profiles add column if not exists first_name text;
alter table public.profiles add column if not exists last_name text;
alter table public.profiles add column if not exists signup_completed_at timestamptz;

alter table public.profiles drop constraint if exists profiles_first_name_length;
alter table public.profiles
  add constraint profiles_first_name_length check (char_length(first_name) <= 80);
alter table public.profiles drop constraint if exists profiles_last_name_length;
alter table public.profiles
  add constraint profiles_last_name_length check (char_length(last_name) <= 80);

comment on column public.profiles.signup_completed_at is
  'When the person finished the steps after sign-up (their name). Null = ask on the next visit. Not writable by the person.';

-- signup_completed_at is deliberately NOT granted.
grant update (first_name, last_name) on public.profiles to authenticated;

update public.profiles
   set signup_completed_at = created_at
 where signup_completed_at is null
   and not is_anonymous;

-- New accounts: names typed on a sign-up form or sent by the provider.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  _is_anon boolean := coalesce(new.is_anonymous, false);
  _founder boolean := false;
  -- Metadata is the caller's: cut it to fit rather than fail the sign-up.
  _first text := nullif(btrim(left(btrim(coalesce(
    new.raw_user_meta_data ->> 'first_name',
    new.raw_user_meta_data ->> 'given_name', '')), 80)), '');
  _last text := nullif(btrim(left(btrim(coalesce(
    new.raw_user_meta_data ->> 'last_name',
    new.raw_user_meta_data ->> 'family_name', '')), 80)), '');
begin
  if not _is_anon
     and not exists (select 1 from public.profiles p where not p.is_anonymous) then
    perform pg_advisory_xact_lock(hashtext('public.handle_new_user:founder'));
    -- Re-check under the lock: a concurrent first signup may have committed.
    _founder := not exists (select 1 from public.profiles p where not p.is_anonymous);
  end if;

  insert into public.profiles
    (id, display_name, first_name, last_name, avatar_url, is_anonymous, is_staff, email)
  values (
    new.id,
    coalesce(
      new.raw_user_meta_data ->> 'display_name',
      new.raw_user_meta_data ->> 'name',
      nullif(concat_ws(' ', _first, _last), ''),
      split_part(coalesce(new.email, ''), '@', 1)
    ),
    _first,
    _last,
    new.raw_user_meta_data ->> 'avatar_url',
    _is_anon,
    -- First NON-anonymous profile becomes staff (the founder/admin); anon never.
    _founder,
    nullif(new.email, '')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

-- Whoever edits the names (the app, /admin), tidy them and keep a display name
-- the person never chose in step: blank, the first part of their email, or
-- their previous first and last name.
create or replace function private.profiles_follow_names()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  _names text;
begin
  new.first_name := nullif(btrim(new.first_name), '');
  new.last_name := nullif(btrim(new.last_name), '');
  _names := nullif(concat_ws(' ', new.first_name, new.last_name), '');
  if _names is not null
     and new.display_name is not distinct from old.display_name
     and coalesce(old.display_name, '') in (
       '',
       split_part(coalesce(old.email, ''), '@', 1),
       concat_ws(' ', old.first_name, old.last_name)
     ) then
    new.display_name := _names;
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_follow_names on public.profiles;
create trigger profiles_follow_names
  before update of first_name, last_name on public.profiles
  for each row execute function private.profiles_follow_names();

-- The CMS copy (cms.users) follows the names too.
drop trigger if exists profiles_enqueue_cms_sync on public.profiles;
create trigger profiles_enqueue_cms_sync
  after insert or update of email, display_name, first_name, last_name, avatar_url, phone, title, is_staff, is_anonymous
  on public.profiles
  for each row execute function private.enqueue_cms_user_sync();
