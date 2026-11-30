-- ============================================================================
-- Everyone gets a workspace (docs/WORKSPACES.md → A workspace for everyone).
--
-- When the founder turns on "Create one automatically" (authentication
-- settings → Account model), a signed-in person with no workspace is placed
-- in one by ensure_my_workspace(), in this order:
--
--   1. their pending invitations are accepted (a confirmed email matching the
--      invite is the proof, as on "You've been invited");
--   2. otherwise, if exactly ONE workspace lets anyone with their verified
--      company email domain join automatically, they join it as a member;
--   3. otherwise a workspace is created for them, and they own it.
--
-- Domain auto-join is per workspace (organizations.auto_join, over the
-- existing allowed_domains list). Turning it on needs an owner/admin whose
-- own confirmed email is at every listed domain, or staff, so nobody can
-- claim another company's sign-ups. Free-mail domains never auto-join.
--
-- Expand-only.
-- ============================================================================

alter table public.organizations
  add column if not exists auto_join boolean not null default false;

comment on column public.organizations.auto_join is
  'Anyone who signs up with a verified email at one of allowed_domains joins automatically (as a member).';

-- ----------------------------------------------------------------------------
-- A free slug from a base: "acme" → "acme", "acme-2", "acme-3"…
-- ----------------------------------------------------------------------------
create or replace function private.unique_workspace_slug(_name text)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  _base text;
  _slug text;
  _try integer := 1;
begin
  _base := btrim(regexp_replace(lower(coalesce(_name, '')), '[^a-z0-9]+', '-', 'g'), '-');
  _base := btrim(left(_base, 32), '-');
  if char_length(_base) < 2 then
    _base := 'workspace';
  end if;
  _slug := _base;
  while public.is_reserved_slug(_slug)
     or exists (select 1 from public.organizations o where o.slug = _slug) loop
    _try := _try + 1;
    _slug := _base || '-' || _try::text;
  end loop;
  return _slug;
end;
$$;

revoke all on function private.unique_workspace_slug(text) from public, anon, authenticated;

-- ----------------------------------------------------------------------------
-- set_domain_auto_join: owners/admins (their own domain only) or staff.
-- ----------------------------------------------------------------------------
create or replace function public.set_domain_auto_join(_org uuid, _enabled boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  _staff boolean := private.is_staff_caller();
  _domains text[];
  _mine text;
  _d text;
begin
  if (select auth.uid()) is null or public.is_anonymous_session() then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  if not (_staff or public.is_org_admin(_org)) then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;

  if coalesce(_enabled, false) then
    select o.allowed_domains into _domains from public.organizations o where o.id = _org;
    if coalesce(cardinality(_domains), 0) = 0 then
      raise exception 'no_domains' using errcode = 'P0001';
    end if;
    if not _staff then
      _mine := split_part(coalesce(public.confirmed_email(), ''), '@', 2);
      foreach _d in array _domains loop
        if lower(_d) <> _mine then
          raise exception 'domain_not_yours' using errcode = 'P0001';
        end if;
      end loop;
    end if;
  end if;

  update public.organizations set auto_join = coalesce(_enabled, false) where id = _org;
end;
$$;

revoke execute on function public.set_domain_auto_join(uuid, boolean) from public, anon;
grant execute on function public.set_domain_auto_join(uuid, boolean) to authenticated;

-- ----------------------------------------------------------------------------
-- ensure_my_workspace: put the caller in a workspace if they have none.
-- Idempotent: with a membership already, it only reports it.
-- ----------------------------------------------------------------------------
create or replace function public.ensure_my_workspace(
  _accept_invites boolean default true,
  _join_by_domain boolean default true,
  _create boolean default true,
  _name text default null
)
returns table (org_id uuid, outcome text)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  _uid uuid := (select auth.uid());
  _email text;
  _domain text;
  _inv public.invitations;
  _first uuid;
  _match uuid[];
  _clean_name text;
  _org public.organizations;
begin
  if _uid is null or public.is_anonymous_session() then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  _email := public.confirmed_email();
  if _email is null then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;

  -- Already somewhere: nothing to do.
  select coalesce(
    (select p.last_org_id from public.profiles p
      join public.memberships m on m.org_id = p.last_org_id and m.user_id = p.id
      where p.id = _uid),
    (select m.org_id from public.memberships m
      where m.user_id = _uid order by m.created_at limit 1)
  ) into _first;
  if _first is not null then
    org_id := _first;
    outcome := 'existing';
    return next;
    return;
  end if;

  -- 1. Pending invitations to my confirmed email.
  if coalesce(_accept_invites, false) then
    for _inv in
      select * from public.invitations i
      where i.status = 'pending'
        and (i.expires_at is null or i.expires_at > now())
        and lower(i.email) = _email
      order by i.created_at
      for update
    loop
      perform public.apply_invitation(_inv);
      _first := coalesce(_first, _inv.org_id);
    end loop;
    if _first is not null then
      update public.profiles set last_org_id = _first where id = _uid;
      org_id := _first;
      outcome := 'accepted_invites';
      return next;
      return;
    end if;
  end if;

  -- 2. Exactly one workspace that auto-joins my company domain.
  _domain := split_part(_email, '@', 2);
  if coalesce(_join_by_domain, false) and not public.is_free_mail_domain(_domain) then
    select array_agg(o.id) into _match
    from public.organizations o
    where o.auto_join
      and _domain = any (select lower(d) from unnest(o.allowed_domains) as d);
    if coalesce(cardinality(_match), 0) = 1 then
      insert into public.memberships (org_id, user_id, role)
      values (_match[1], _uid, 'member')
      on conflict (org_id, user_id) do nothing;
      update public.profiles set last_org_id = _match[1] where id = _uid;
      org_id := _match[1];
      outcome := 'joined_domain';
      return next;
      return;
    end if;
  end if;

  -- 3. A workspace of their own.
  if coalesce(_create, false) then
    _clean_name := left(btrim(coalesce(_name, '')), 64);
    if _clean_name = '' then
      _clean_name := 'My workspace';
    end if;
    insert into public.organizations (name, slug, owner_id)
    values (_clean_name, private.unique_workspace_slug(_clean_name), _uid)
    returning * into _org;
    update public.profiles set last_org_id = _org.id where id = _uid;
    org_id := _org.id;
    outcome := 'created';
    return next;
    return;
  end if;

  org_id := null;
  outcome := 'none';
  return next;
end;
$$;

revoke execute on function public.ensure_my_workspace(boolean, boolean, boolean, text) from public, anon;
grant execute on function public.ensure_my_workspace(boolean, boolean, boolean, text) to authenticated;
