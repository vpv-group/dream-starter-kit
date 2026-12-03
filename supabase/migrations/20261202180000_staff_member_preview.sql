-- Staff member preview (docs/WORKSPACES.md → Previewing an account).
--
-- Staff pick a client workspace in the header's Account switcher to see the
-- app as that workspace's members see it. The app can't sign in as a member
-- (its shared hooks read Supabase from the browser with the browser's own
-- session; docs/design/admin-navigation/BUILD.md → Phase 12), so the preview
-- is a flag on the staff member's own session that modules read in SQL:
--
--   public.staff_member_preview_org() → the workspace being previewed, or null.
--
-- A module shows its member-facing data for that workspace (read-only) while
-- it is set. It changes no one's rights: staff could already read what a
-- module shows them, and modules must refuse writes during a preview.
--
-- The flag belongs to ONE browser session: it stores the JWT's session_id,
-- so the staff member's other sessions (the mobile app, another browser) are
-- never in preview. It lapses after 12 hours, and only staff ever get a
-- value back (a demoted staff member's leftover row is ignored).
--
-- Expand-only: a new table and two functions.

create table if not exists public.staff_member_previews (
  user_id uuid primary key references auth.users (id) on delete cascade,
  session_id uuid not null,
  org_id uuid not null references public.organizations (id) on delete cascade,
  started_at timestamptz not null default now()
);

create index if not exists staff_member_previews_org_idx
  on public.staff_member_previews (org_id);

-- Deny-all: rows are written and read only through the functions below.
alter table public.staff_member_previews enable row level security;
revoke all on public.staff_member_previews from public, anon, authenticated;
do $$
begin
  -- The least-privilege Payload role must never see `public`.
  if exists (select 1 from pg_roles where rolname = 'payload_cms') then
    revoke all on public.staff_member_previews from payload_cms;
  end if;
end;
$$;

-- Start (_org) or end (null) the caller's preview, for this session only.
create or replace function public.set_staff_member_preview(_org uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  _uid uuid := (select auth.uid());
  _session uuid := nullif((select auth.jwt()) ->> 'session_id', '')::uuid;
begin
  if _uid is null
     or public.is_anonymous_session()
     or not coalesce(
       (select p.is_staff from public.profiles p where p.id = _uid),
       false
     ) then
    raise exception 'set_staff_member_preview: staff only' using errcode = '42501';
  end if;

  if _org is null then
    delete from public.staff_member_previews where user_id = _uid;
    return;
  end if;
  if _session is null then
    raise exception 'set_staff_member_preview: no session' using errcode = '42501';
  end if;
  if not exists (select 1 from public.organizations o where o.id = _org) then
    raise exception 'set_staff_member_preview: unknown workspace' using errcode = 'P0002';
  end if;

  insert into public.staff_member_previews (user_id, session_id, org_id, started_at)
  values (_uid, _session, _org, now())
  on conflict (user_id) do update
    set session_id = excluded.session_id,
        org_id = excluded.org_id,
        started_at = excluded.started_at;
end;
$$;

-- The workspace the caller is previewing in THIS session, or null (not
-- staff, not previewing, another session, or older than 12 hours).
create or replace function public.staff_member_preview_org()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select s.org_id
    from public.staff_member_previews s
    join public.profiles p on p.id = s.user_id
   where s.user_id = (select auth.uid())
     and s.session_id = nullif((select auth.jwt()) ->> 'session_id', '')::uuid
     and s.started_at > now() - interval '12 hours'
     and p.is_staff
     and not public.is_anonymous_session();
$$;

revoke execute on function public.set_staff_member_preview(uuid) from public, anon;
grant execute on function public.set_staff_member_preview(uuid) to authenticated;
revoke execute on function public.staff_member_preview_org() from public, anon;
grant execute on function public.staff_member_preview_org() to authenticated;
