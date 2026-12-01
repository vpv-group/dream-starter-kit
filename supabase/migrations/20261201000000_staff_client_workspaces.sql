-- ============================================================================
-- Staff-managed client workspaces (docs/WORKSPACES.md → Staff-managed
-- workspaces).
--
-- Staff (profiles.is_staff) can now set a workspace up for a customer before
-- anyone from that customer has an account:
--
--   · staff_create_workspace() makes a workspace with NO owner yet
--     (organizations.owner_id is now nullable) and doesn't add staff to it;
--   · create_invitations() lets staff invite many people at once, with any
--     role. The first person to accept an `owner` invite becomes the owner;
--     anyone accepting an `owner` invite after that joins as an admin;
--   · workspace_members(), workspace_invitations(), set_workspace_member_role(),
--     remove_workspace_member(), revoke_invitation() and resend_invitation()
--     work for the workspace's owners/admins AND for staff, so staff can manage
--     roles after people accept;
--   · transfer_workspace_ownership() hands the workspace to another member
--     (owners, or staff); every other owner becomes an admin.
--
-- Staff never become members this way, so nothing here widens what staff can
-- READ under RLS: every function is a narrow, checked door.
--
-- Expand-only: dropping NOT NULL keeps every previous release working (old
-- code always sets owner_id).
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Helper: the caller is a signed-in, non-anonymous staff member.
-- ----------------------------------------------------------------------------
create schema if not exists private;

create or replace function private.is_staff_caller()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (
      select p.is_staff and not p.is_anonymous
      from public.profiles p
      where p.id = (select auth.uid())
    ),
    false
  );
$$;

revoke all on function private.is_staff_caller() from public, anon;
grant execute on function private.is_staff_caller() to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- organizations.owner_id: null until someone accepts an owner invite.
-- ----------------------------------------------------------------------------
alter table public.organizations alter column owner_id drop not null;

comment on column public.organizations.owner_id is
  'The workspace''s owner. Null for a workspace staff set up before anyone accepted an owner invite.';

-- No owner → no owner membership to create.
create or replace function public.handle_new_organization()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.owner_id is not null then
    insert into public.memberships (org_id, user_id, role)
    values (new.id, new.owner_id, 'owner')
    on conflict (org_id, user_id) do nothing;
  end if;
  return new;
end;
$$;

-- ----------------------------------------------------------------------------
-- Owner-role guard: staff may grant, change or remove the owner role (only
-- reachable through the checked functions below — staff have no RLS write
-- access to memberships).
-- ----------------------------------------------------------------------------
create or replace function public.guard_owner_role()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  _uid uuid := (select auth.uid());
  _org uuid := coalesce(new.org_id, old.org_id);
begin
  -- Service role / internal jobs (no JWT) and cascades from a deleted
  -- workspace or profile are not user actions.
  if _uid is null then
    return coalesce(new, old);
  end if;
  if private.is_staff_caller() then
    return coalesce(new, old);
  end if;
  if tg_op = 'DELETE' and (
    not exists (select 1 from public.organizations o where o.id = old.org_id)
    or not exists (select 1 from public.profiles p where p.id = old.user_id)
  ) then
    return old;
  end if;

  if tg_op = 'INSERT' then
    if new.role = 'owner'
       and not exists (
         select 1 from public.organizations o
         where o.id = new.org_id and o.owner_id = new.user_id
       )
       and not public.is_org_owner(new.org_id) then
      raise exception 'owners_only' using errcode = 'P0001';
    end if;
    return new;
  end if;

  if tg_op = 'UPDATE' then
    if (old.role = 'owner' or new.role = 'owner')
       and old.role is distinct from new.role
       and not public.is_org_owner(_org) then
      raise exception 'owners_only' using errcode = 'P0001';
    end if;
    return new;
  end if;

  -- DELETE: removing another owner takes an owner (leaving yourself is fine,
  -- subject to the last-owner guard).
  if old.role = 'owner' and old.user_id <> _uid and not public.is_org_owner(_org) then
    raise exception 'owners_only' using errcode = 'P0001';
  end if;
  return old;
end;
$$;

-- ----------------------------------------------------------------------------
-- Internal: keep organizations.owner_id pointing at an owner member.
-- ----------------------------------------------------------------------------
create or replace function private.sync_workspace_owner(_org uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.organizations o
  set owner_id = (
    select m.user_id from public.memberships m
    where m.org_id = _org and m.role = 'owner'
    order by (m.user_id = o.owner_id) desc, m.created_at
    limit 1
  )
  where o.id = _org;
end;
$$;

revoke all on function private.sync_workspace_owner(uuid) from public, anon, authenticated;

-- ----------------------------------------------------------------------------
-- staff_create_workspace: a workspace for a customer, with no owner yet.
-- ----------------------------------------------------------------------------
create or replace function public.staff_create_workspace(
  _name text,
  _slug text default null,
  _data jsonb default '{}'::jsonb
)
returns public.organizations
language plpgsql
security definer
set search_path = ''
as $$
declare
  _clean_name text := btrim(coalesce(_name, ''));
  _clean_slug text := lower(btrim(coalesce(_slug, '')));
  _base text;
  _org public.organizations;
  _try integer := 0;
begin
  if not private.is_staff_caller() then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  if char_length(_clean_name) < 1 or char_length(_clean_name) > 64 then
    raise exception 'invalid_name' using errcode = 'P0001';
  end if;

  if _clean_slug <> '' then
    if _clean_slug !~ '^[a-z0-9](-?[a-z0-9]){1,38}$' then
      raise exception 'invalid_slug' using errcode = 'P0001';
    end if;
    if public.is_reserved_slug(_clean_slug)
       or exists (select 1 from public.organizations o where o.slug = _clean_slug) then
      raise exception 'slug_unavailable' using errcode = 'P0001';
    end if;
  else
    -- Derive one from the name: "Acme, Inc." → "acme-inc", then "-2", "-3"…
    _base := btrim(regexp_replace(lower(_clean_name), '[^a-z0-9]+', '-', 'g'), '-');
    _base := btrim(left(_base, 32), '-');
    if char_length(_base) < 2 then
      _base := 'workspace';
    end if;
    _clean_slug := _base;
    while public.is_reserved_slug(_clean_slug)
       or exists (select 1 from public.organizations o where o.slug = _clean_slug) loop
      _try := _try + 1;
      _clean_slug := _base || '-' || (_try + 1)::text;
    end loop;
  end if;

  begin
    insert into public.organizations (name, slug, owner_id, data)
    values (_clean_name, _clean_slug, null, coalesce(_data, '{}'::jsonb))
    returning * into _org;
  exception when unique_violation then
    raise exception 'slug_unavailable' using errcode = 'P0001';
  end;
  return _org;
end;
$$;

revoke execute on function public.staff_create_workspace(text, text, jsonb) from public, anon;
grant execute on function public.staff_create_workspace(text, text, jsonb) to authenticated;

-- ----------------------------------------------------------------------------
-- Accepting: the first `owner` invite claims an ownerless workspace; later
-- `owner` invites join as admins (staff then choose who owns it).
-- ----------------------------------------------------------------------------
create or replace function public.apply_invitation(_inv public.invitations)
returns public.organizations
language plpgsql
security definer
set search_path = ''
as $$
declare
  _uid uuid := (select auth.uid());
  _role text := _inv.role;
  _org public.organizations;
begin
  if _role = 'owner' then
    update public.organizations
    set owner_id = _uid
    where id = _inv.org_id and owner_id is null;
    if not exists (
      select 1 from public.organizations o
      where o.id = _inv.org_id and o.owner_id = _uid
    ) then
      _role := 'admin';
    end if;
  end if;

  insert into public.memberships (org_id, user_id, role)
  values (_inv.org_id, _uid, _role)
  on conflict (org_id, user_id) do nothing;

  update public.invitations
  set status = 'accepted', accepted_at = now(), accepted_by = _uid
  where id = _inv.id;

  update public.profiles set last_org_id = _inv.org_id where id = _uid;

  select * into _org from public.organizations o where o.id = _inv.org_id;
  return _org;
end;
$$;

revoke execute on function public.apply_invitation(public.invitations) from public, anon, authenticated;

-- ----------------------------------------------------------------------------
-- create_invitations: owners/admins as before; staff too, with any role and
-- without the daily cap.
-- ----------------------------------------------------------------------------
create or replace function public.create_invitations(
  _org uuid,
  _emails text[],
  _role text default 'member',
  _expires_days integer default 7
)
returns table (
  invite_email text,
  result text,
  invite_token text,
  invitation_id uuid
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  _uid uuid := (select auth.uid());
  _staff boolean := private.is_staff_caller();
  _days integer := least(30, greatest(1, coalesce(_expires_days, 7)));
  _sent_today integer;
  _addr text;
  _token text;
  _id uuid;
begin
  if _uid is null or public.is_anonymous_session() or public.confirmed_email() is null then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  if not (_staff or public.is_org_admin(_org)) then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.organizations o where o.id = _org) then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  if _role not in ('member', 'admin') and not (_staff and _role = 'owner') then
    raise exception 'invalid_role' using errcode = 'P0001';
  end if;
  if coalesce(cardinality(_emails), 0) = 0 or cardinality(_emails) > 50 then
    raise exception 'invalid_email_list' using errcode = 'P0001';
  end if;

  select count(*) into _sent_today
  from public.invitations i
  where i.org_id = _org and i.created_at > now() - interval '1 day';

  for _addr in
    select distinct lower(btrim(e)) from unnest(_emails) as e where btrim(e) <> ''
  loop
    invite_email := _addr;
    invite_token := null;
    invitation_id := null;

    if _addr !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
      result := 'invalid';
    elsif exists (
      select 1 from public.memberships m
      join auth.users u on u.id = m.user_id
      where m.org_id = _org and lower(u.email) = _addr
    ) then
      result := 'already_member';
    elsif not _staff and _sent_today >= 50 then
      result := 'rate_limited';
    else
      _token := public.new_url_token();
      -- Re-inviting a pending address rotates its token and expiry.
      update public.invitations i
      set token_hash = public.sha256_hex(_token),
          expires_at = now() + make_interval(days => _days),
          invited_by = _uid,
          role = _role
      where i.org_id = _org and lower(i.email) = _addr and i.status = 'pending'
      returning i.id into _id;
      if _id is null then
        insert into public.invitations (org_id, email, role, token_hash, invited_by, expires_at)
        values (_org, _addr, _role, public.sha256_hex(_token), _uid, now() + make_interval(days => _days))
        returning id into _id;
        _sent_today := _sent_today + 1;
      end if;
      result := 'invited';
      invite_token := _token;
      invitation_id := _id;
      _id := null;
    end if;
    return next;
  end loop;
end;
$$;

-- ----------------------------------------------------------------------------
-- resend_invitation: owners/admins, or staff.
-- ----------------------------------------------------------------------------
create or replace function public.resend_invitation(
  _invitation_id uuid,
  _expires_days integer default 7
)
returns table (invite_email text, invite_token text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  _inv public.invitations;
  _token text := public.new_url_token();
  _days integer := least(30, greatest(1, coalesce(_expires_days, 7)));
begin
  if (select auth.uid()) is null or public.is_anonymous_session() then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  select * into _inv from public.invitations i where i.id = _invitation_id for update;
  if not found
     or not (public.is_org_admin(_inv.org_id) or private.is_staff_caller()) then
    raise exception 'invite_not_found' using errcode = 'P0001';
  end if;
  if _inv.status <> 'pending' then
    raise exception 'invite_not_pending' using errcode = 'P0001';
  end if;
  update public.invitations
  set token_hash = public.sha256_hex(_token),
      expires_at = now() + make_interval(days => _days),
      invited_by = (select auth.uid())
  where id = _inv.id;
  invite_email := _inv.email;
  invite_token := _token;
  return next;
end;
$$;

-- ----------------------------------------------------------------------------
-- workspace_members: members, or staff.
-- ----------------------------------------------------------------------------
create or replace function public.workspace_members(
  _org uuid,
  _limit integer default 1000,
  _after uuid default null
)
returns table (
  user_id uuid,
  display_name text,
  avatar_url text,
  title text,
  email text,
  role text,
  joined_at timestamptz,
  is_you boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  _cursor_rank integer;
  _cursor_at timestamptz;
begin
  if not (public.is_org_member(_org) or private.is_staff_caller()) then
    raise exception 'not_a_member' using errcode = 'P0001';
  end if;
  if _after is not null then
    select case c.role when 'owner' then 0 when 'admin' then 1 else 2 end, c.created_at
      into _cursor_rank, _cursor_at
    from public.memberships c
    where c.org_id = _org and c.user_id = _after;
  end if;
  return query
    select
      m.user_id,
      p.display_name,
      p.avatar_url,
      p.title,
      u.email::text,
      m.role,
      m.created_at,
      m.user_id = (select auth.uid())
    from public.memberships m
    join public.profiles p on p.id = m.user_id
    left join auth.users u on u.id = m.user_id
    where m.org_id = _org
      and (
        _cursor_rank is null
        or (case m.role when 'owner' then 0 when 'admin' then 1 else 2 end, m.created_at, m.user_id)
           > (_cursor_rank, _cursor_at, _after)
      )
    order by
      case m.role when 'owner' then 0 when 'admin' then 1 else 2 end,
      m.created_at,
      m.user_id
    limit least(greatest(coalesce(_limit, 1000), 1), 1000);
end;
$$;

-- ----------------------------------------------------------------------------
-- workspace_invitations: pending invites, for owners/admins or staff.
-- ----------------------------------------------------------------------------
create or replace function public.workspace_invitations(_org uuid)
returns table (
  id uuid,
  email text,
  role text,
  status text,
  expires_at timestamptz,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (public.is_org_admin(_org) or private.is_staff_caller()) then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  return query
    select i.id, i.email, i.role, i.status, i.expires_at, i.created_at
    from public.invitations i
    where i.org_id = _org and i.status = 'pending'
    order by i.created_at desc
    limit 500;
end;
$$;

revoke execute on function public.workspace_invitations(uuid) from public, anon;
grant execute on function public.workspace_invitations(uuid) to authenticated;

-- ----------------------------------------------------------------------------
-- revoke_invitation: owners/admins, or staff.
-- ----------------------------------------------------------------------------
create or replace function public.revoke_invitation(_invitation_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  _inv public.invitations;
begin
  select * into _inv from public.invitations i where i.id = _invitation_id for update;
  if not found
     or not (public.is_org_admin(_inv.org_id) or private.is_staff_caller()) then
    raise exception 'invite_not_found' using errcode = 'P0001';
  end if;
  if _inv.status = 'pending' then
    update public.invitations set status = 'revoked' where id = _inv.id;
  end if;
end;
$$;

revoke execute on function public.revoke_invitation(uuid) from public, anon;
grant execute on function public.revoke_invitation(uuid) to authenticated;

-- ----------------------------------------------------------------------------
-- set_workspace_member_role: owners/admins (the owner-role guard still says
-- only owners touch `owner`), or staff.
-- ----------------------------------------------------------------------------
create or replace function public.set_workspace_member_role(
  _org uuid,
  _user uuid,
  _role text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null or public.is_anonymous_session() then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  if not (public.is_org_admin(_org) or private.is_staff_caller()) then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  if _role not in ('owner', 'admin', 'member') then
    raise exception 'invalid_role' using errcode = 'P0001';
  end if;
  update public.memberships
  set role = _role
  where org_id = _org and user_id = _user;
  if not found then
    raise exception 'not_a_member' using errcode = 'P0001';
  end if;
  perform private.sync_workspace_owner(_org);
end;
$$;

revoke execute on function public.set_workspace_member_role(uuid, uuid, text) from public, anon;
grant execute on function public.set_workspace_member_role(uuid, uuid, text) to authenticated;

-- ----------------------------------------------------------------------------
-- remove_workspace_member: owners/admins (owners only for another owner), or
-- staff. The last-owner guard still applies.
-- ----------------------------------------------------------------------------
create or replace function public.remove_workspace_member(_org uuid, _user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null or public.is_anonymous_session() then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  if not (public.is_org_admin(_org) or private.is_staff_caller()) then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  delete from public.memberships where org_id = _org and user_id = _user;
  if not found then
    raise exception 'not_a_member' using errcode = 'P0001';
  end if;
  perform private.sync_workspace_owner(_org);
end;
$$;

revoke execute on function public.remove_workspace_member(uuid, uuid) from public, anon;
grant execute on function public.remove_workspace_member(uuid, uuid) to authenticated;

-- ----------------------------------------------------------------------------
-- transfer_workspace_ownership: an owner (or staff) makes another member the
-- owner; every other owner becomes an admin.
-- ----------------------------------------------------------------------------
create or replace function public.transfer_workspace_ownership(_org uuid, _new_owner uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null or public.is_anonymous_session() then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  if not (public.is_org_owner(_org) or private.is_staff_caller()) then
    raise exception 'owners_only' using errcode = 'P0001';
  end if;
  if not exists (
    select 1 from public.memberships m where m.org_id = _org and m.user_id = _new_owner
  ) then
    raise exception 'not_a_member' using errcode = 'P0001';
  end if;
  update public.memberships set role = 'owner'
  where org_id = _org and user_id = _new_owner;
  update public.organizations set owner_id = _new_owner where id = _org;
  update public.memberships set role = 'admin'
  where org_id = _org and role = 'owner' and user_id <> _new_owner;
end;
$$;

revoke execute on function public.transfer_workspace_ownership(uuid, uuid) from public, anon;
grant execute on function public.transfer_workspace_ownership(uuid, uuid) to authenticated;

-- ----------------------------------------------------------------------------
-- staff_rename_workspace: staff rename any workspace (owners/admins too, for
-- their own). Modules that mirror workspaces (the CRM's Account rename) call
-- it as the acting user instead of writing organizations themselves.
-- ----------------------------------------------------------------------------
create or replace function public.staff_rename_workspace(_org uuid, _name text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  _clean text := btrim(coalesce(_name, ''));
begin
  if (select auth.uid()) is null or public.is_anonymous_session() then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  if not (private.is_staff_caller() or public.is_org_admin(_org)) then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  if char_length(_clean) < 1 or char_length(_clean) > 64 then
    raise exception 'invalid_name' using errcode = 'P0001';
  end if;
  update public.organizations set name = _clean
  where id = _org and name is distinct from _clean;
end;
$$;

revoke execute on function public.staff_rename_workspace(uuid, text) from public, anon;
grant execute on function public.staff_rename_workspace(uuid, text) to authenticated;
