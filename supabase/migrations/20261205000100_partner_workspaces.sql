-- ============================================================================
-- Partner companies (docs/ROLES.md → Partners).
--
-- A partner company is a workspace with organizations.kind = 'partner'. Its
-- people are Partner users:
--
--   · owner  = the Partner owner: invites and removes Partner managers and
--              narrows what each one sees (from /a, never /admin);
--   · member = a Partner manager. Partner companies have no `admin` tier, so
--              only the owner (and staff) can invite — the kit's invite RPCs
--              already require is_org_admin, which an owner is.
--
-- Joining a partner company gives a person the company's partner role
-- (organizations.partner_default_role, default 'partner') unless they're
-- staff; leaving the last one makes them a member again. What a partner can
-- SEE is decided by the modules that honour partner scoping (the CRM's
-- assignments) — this file only knows who belongs to which company.
--
-- Preview as Partner: staff who manage partners pick a partner company in
-- the header switcher with Preview on. That reuses staff_member_previews;
-- staff_member_preview_org() now ignores partner companies (member preview
-- stays read-only and client-side), and staff_partner_preview_org() answers
-- for them instead (read/write; modules scope reads to the partner's).
--
-- Expand-only.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Who belongs to which partner company.
-- ----------------------------------------------------------------------------
create or replace function public.caller_partner_org_ids()
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(m.org_id order by m.created_at), '{}')
    from public.memberships m
    join public.organizations o on o.id = m.org_id and o.kind = 'partner'
   where m.user_id = (select auth.uid());
$$;

-- The caller's partner company (their first), or null.
create or replace function public.caller_partner_org_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select (public.caller_partner_org_ids())[1];
$$;

-- Whether the caller owns a partner company (the Partner owner).
create or replace function public.is_partner_owner(_org uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.memberships m
      join public.organizations o on o.id = m.org_id and o.kind = 'partner'
     where m.org_id = _org and m.user_id = (select auth.uid()) and m.role = 'owner'
  );
$$;

revoke all on function public.caller_partner_org_ids() from public, anon;
revoke all on function public.caller_partner_org_id() from public, anon;
revoke all on function public.is_partner_owner(uuid) from public, anon;
grant execute on function public.caller_partner_org_ids() to authenticated, service_role;
grant execute on function public.caller_partner_org_id() to authenticated, service_role;
grant execute on function public.is_partner_owner(uuid) to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- Preview as Partner.
-- ----------------------------------------------------------------------------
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
    join public.organizations o on o.id = s.org_id
   where s.user_id = (select auth.uid())
     and s.session_id = nullif((select auth.jwt()) ->> 'session_id', '')::uuid
     and s.started_at > now() - interval '12 hours'
     and p.is_staff
     and o.kind <> 'partner'
     and not public.is_anonymous_session();
$$;

create or replace function public.staff_partner_preview_org()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select s.org_id
    from public.staff_member_previews s
    join public.profiles p on p.id = s.user_id
    join public.organizations o on o.id = s.org_id
   where s.user_id = (select auth.uid())
     and s.session_id = nullif((select auth.jwt()) ->> 'session_id', '')::uuid
     and s.started_at > now() - interval '12 hours'
     and p.is_staff
     and o.kind = 'partner'
     and public.has_permission('partners.manage', 'all')
     and not public.is_anonymous_session();
$$;

revoke all on function public.staff_partner_preview_org() from public, anon;
grant execute on function public.staff_partner_preview_org() to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- Partner companies have owners and managers only, and only staff or the
-- Partner owner add people. (The kit's invite RPCs already require
-- is_org_admin; this keeps the `admin` tier out of partner companies.)
-- ----------------------------------------------------------------------------
create or replace function private.partner_org_roles()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.organizations o where o.id = new.org_id and o.kind = 'partner') then
    return new;
  end if;
  if new.role = 'admin' then
    -- Partner companies have no admin tier: an admin invite or role is a
    -- Partner manager.
    new.role := 'member';
  end if;
  return new;
end;
$$;

drop trigger if exists invitations_partner_roles on public.invitations;
create trigger invitations_partner_roles
  before insert or update of role on public.invitations
  for each row execute function private.partner_org_roles();

drop trigger if exists memberships_partner_roles on public.memberships;
create trigger memberships_partner_roles
  before insert or update of role on public.memberships
  for each row execute function private.partner_org_roles();

revoke all on function private.partner_org_roles() from public, anon, authenticated;

-- Joining a partner company makes a non-staff person a partner; leaving the
-- last one makes them a member again.
create or replace function private.partner_membership_role()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  org public.organizations;
  cur_kind text;
  uid uuid := coalesce(new.user_id, old.user_id);
begin
  select o.* into org from public.organizations o where o.id = coalesce(new.org_id, old.org_id);
  if not found or org.kind <> 'partner' then
    return coalesce(new, old);
  end if;
  select r.kind into cur_kind
    from public.kit_user_roles ur join public.kit_roles r on r.key = ur.role_key
   where ur.user_id = uid;

  if tg_op = 'INSERT' then
    if coalesce(cur_kind, 'member') = 'member' then
      insert into public.kit_user_roles (user_id, role_key)
      values (uid, coalesce(org.partner_default_role, 'partner'))
      on conflict (user_id) do update
        set role_key = excluded.role_key, updated_at = now();
    end if;
  elsif tg_op = 'DELETE' then
    if cur_kind = 'partner' and not exists (
      select 1 from public.memberships m
        join public.organizations o on o.id = m.org_id and o.kind = 'partner'
       where m.user_id = uid and m.org_id <> org.id
    ) and exists (select 1 from public.profiles where id = uid) then
      update public.kit_user_roles set role_key = 'member', updated_at = now()
       where user_id = uid;
    end if;
  end if;
  return coalesce(new, old);
end;
$$;

drop trigger if exists memberships_partner_role on public.memberships;
create trigger memberships_partner_role
  after insert or delete on public.memberships
  for each row execute function private.partner_membership_role();

revoke all on function private.partner_membership_role() from public, anon, authenticated;

-- ----------------------------------------------------------------------------
-- Turn a workspace into a partner company (or back). Staff who manage
-- partners; modules call it when staff mark an account as a partner. Its
-- non-staff people become partners (or members again).
-- ----------------------------------------------------------------------------
create or replace function public.set_workspace_partner(
  _org uuid,
  _partner boolean default true,
  _default_role text default 'partner'
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  service boolean := coalesce((select auth.role()) = 'service_role', false);
begin
  if not service and not public.has_permission('partners.manage', 'all') then
    raise exception 'You can''t manage partners.' using errcode = '42501';
  end if;
  if _partner and not exists (
    select 1 from public.kit_roles where key = _default_role and kind = 'partner'
  ) then
    raise exception 'Pick a partner role.' using errcode = '22023';
  end if;
  update public.organizations
     set kind = case when _partner then 'partner' else 'workspace' end,
         partner_default_role = case when _partner then _default_role else null end
   where id = _org;
  if not found then
    raise exception 'No such workspace.' using errcode = 'P0002';
  end if;
  -- No admin tier in a partner company.
  if _partner then
    update public.memberships set role = 'member' where org_id = _org and role = 'admin';
  end if;
  -- Its people follow.
  update public.kit_user_roles ur
     set role_key = case when _partner then _default_role else 'member' end,
         updated_at = now()
    from public.memberships m, public.kit_roles r
   where m.org_id = _org and ur.user_id = m.user_id and r.key = ur.role_key
     and r.kind = case when _partner then 'member' else 'partner' end;
  perform private.audit_emit(
    case when _partner then 'partners.company_enable' else 'partners.company_disable' end,
    (select auth.uid()), 'user', 'organization', _org::text, _org,
    jsonb_build_object('default_role', _default_role)
  );
end;
$$;

-- Change the partner role a company's people get (and give it to them).
create or replace function public.set_partner_default_role(_org uuid, _role text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.has_permission('partners.manage', 'all') then
    raise exception 'You can''t manage partners.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.kit_roles where key = _role and kind = 'partner') then
    raise exception 'Pick a partner role.' using errcode = '22023';
  end if;
  update public.organizations set partner_default_role = _role
   where id = _org and kind = 'partner';
  update public.kit_user_roles ur set role_key = _role, updated_at = now()
    from public.memberships m, public.kit_roles r
   where m.org_id = _org and ur.user_id = m.user_id and r.key = ur.role_key and r.kind = 'partner';
end;
$$;

revoke all on function public.set_workspace_partner(uuid, boolean, text) from public, anon;
revoke all on function public.set_partner_default_role(uuid, text) from public, anon;
grant execute on function public.set_workspace_partner(uuid, boolean, text) to authenticated, service_role;
grant execute on function public.set_partner_default_role(uuid, text) to authenticated, service_role;

-- Partner companies the caller may see: their own, or all of them for staff
-- who manage partners (the switcher's "Partners" group, admin lists).
create or replace function public.partner_workspaces()
returns table (id uuid, name text, slug text, default_role text, members integer)
language sql
stable
security definer
set search_path = ''
as $$
  select o.id, o.name, o.slug, o.partner_default_role,
         (select count(*)::integer from public.memberships m where m.org_id = o.id)
    from public.organizations o
   where o.kind = 'partner'
     and (public.has_permission('partners.manage', 'all')
          or o.id = any (public.caller_partner_org_ids()))
   order by o.name;
$$;

revoke all on function public.partner_workspaces() from public, anon;
grant execute on function public.partner_workspaces() to authenticated, service_role;
