-- Dream CRM 1.1 — who may use the CRM, and one shared company CRM for staff.
--
-- Access (site-wide, mod_crm_site.access):
--   'staff'    (default) only users with profiles.is_staff use the CRM, and
--              they all work in ONE company CRM: the CRM that receives
--              product sign-ups (mod_crm_settings.receives_signups).
--              Everyone else is locked out; their old personal or workspace
--              CRMs stay in the database, hidden.
--   'everyone' every signed-in user gets their personal / workspace CRM as
--              in 1.0, and staff keep working in the company CRM.
-- Enforced here, not in the UI: mod_crm_role() returns null when the caller
-- may not use a CRM, which every role/visibility policy and role-checking RPC
-- already honours, and a RESTRICTIVE policy on every CRM table requires a
-- role, closing the membership-only policies of 001. The kit hides the menu
-- entry and redirects the pages via the manifest's access.check
-- (mod_crm_access_ok). System writes (sign-up sync triggers, definer RPCs)
-- run as the table owner and are unaffected.

-- ============================================================================
-- The site-wide setting (one row)
-- ============================================================================

create table if not exists public.mod_crm_site (
  id boolean primary key default true check (id),
  access text not null default 'staff' check (access in ('staff', 'everyone')),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id) on delete set null
);
insert into public.mod_crm_site (id) values (true) on conflict (id) do nothing;
create index if not exists mod_crm_site_updated_by_idx on public.mod_crm_site (updated_by);

alter table public.mod_crm_site enable row level security;
drop policy if exists "mod_crm_site: read" on public.mod_crm_site;
create policy "mod_crm_site: read" on public.mod_crm_site
  for select to authenticated using (true);
-- No client writes: mod_crm_set_access() below.

-- ============================================================================
-- Helpers
-- ============================================================================

create or replace function public.mod_crm_access_mode()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select s.access from public.mod_crm_site s where s.id), 'staff');
$$;

create or replace function public.mod_crm_is_staff()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false
     and coalesce((select p.is_staff from public.profiles p where p.id = (select auth.uid())), false);
$$;

-- May the caller use the CRM at all? The kit's module access check
-- (manifest access.check) — hides the menu entry and the pages.
create or replace function public.mod_crm_access_ok()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when public.mod_crm_internal() then true
    when (select auth.uid()) is null then false
    when coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) then false
    when public.mod_crm_access_mode() = 'everyone' then true
    else public.mod_crm_is_staff()
  end;
$$;

-- The company CRM: the one that receives product sign-ups (null until set).
create or replace function public.mod_crm_company_scope()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select s.scope_id from public.mod_crm_settings s where s.receives_signups limit 1;
$$;

-- ============================================================================
-- Roles: staff in the company CRM; nobody else while access is 'staff'
-- ============================================================================

create or replace function public.mod_crm_role(_scope uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when not public.mod_crm_access_ok() then null
    -- Staff work in the company CRM: admins unless a CRM admin set an override.
    when s.receives_signups and public.mod_crm_is_staff() then coalesce(
      (select r.role from public.mod_crm_member_roles r
        where r.scope_id = s.scope_id and r.user_id = (select auth.uid())),
      'admin')
    -- Staff-only mode: the company CRM is the only CRM.
    when public.mod_crm_access_mode() = 'staff' then null
    when s.org_id is null then case when s.user_id = (select auth.uid()) then 'admin' end
    else (
      select case when m.role in ('owner', 'admin') then 'admin' else coalesce(r.role, 'rep') end
        from public.memberships m
        left join public.mod_crm_member_roles r
          on r.scope_id = s.scope_id and r.user_id = m.user_id
       where m.org_id = s.org_id and m.user_id = (select auth.uid())
    )
  end
  from public.mod_crm_settings s
  where s.scope_id = _scope;
$$;

-- Staff count as people of the company CRM (record owners, assignees).
create or replace function public.mod_crm_scope_has_member(_scope uuid, _user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.mod_crm_settings s
     where s.scope_id = _scope
       and (s.user_id = _user
            or exists (select 1 from public.memberships m where m.org_id = s.org_id and m.user_id = _user)
            or (s.receives_signups
                and exists (select 1 from public.profiles p where p.id = _user and p.is_staff)))
  );
$$;

-- Per-person rows (recent items, member settings, sync connections) in the
-- company CRM belong to the staff member who wrote them, not the CRM's owner.
create or replace function public.mod_crm_fill_scope()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.mod_crm_settings;
  keep_user boolean := coalesce(tg_argv[0], '') = 'keep_user';
begin
  if tg_op = 'UPDATE' and new.scope_id is distinct from old.scope_id then
    raise exception 'A CRM row cannot move to another CRM' using errcode = '42501';
  end if;
  if new.scope_id is null then
    new.org_id := null;
    if not keep_user then
      new.user_id := null;
    end if;
    return new;
  end if;
  select * into s from public.mod_crm_settings where scope_id = new.scope_id;
  if not found then
    raise exception 'Unknown CRM' using errcode = '23503';
  end if;
  new.org_id := s.org_id;
  if keep_user then
    if s.org_id is null and new.user_id is distinct from s.user_id
       and not (s.receives_signups
                and exists (select 1 from public.profiles p where p.id = new.user_id and p.is_staff)) then
      raise exception 'Not your CRM' using errcode = '42501';
    end if;
  else
    new.user_id := s.user_id;
  end if;
  return new;
end;
$$;

-- ============================================================================
-- Opening the CRM
-- ============================================================================

-- Staff always land in the company CRM. If there is none yet, the first
-- staff member to open the CRM makes theirs the company CRM (adopting their
-- existing personal CRM and its data, or creating one) and existing sign-ups
-- are synced in. With access 'everyone', other users get today's
-- personal/workspace CRM.
create or replace function public.mod_crm_ensure_scope(_org uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  scope uuid;
  created boolean := false;
  staff boolean := public.mod_crm_is_staff();
  dom text;
  s public.mod_crm_settings;
begin
  if me is null or coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) then
    raise exception 'Sign in to use the CRM' using errcode = '42501';
  end if;
  if not public.mod_crm_access_ok() then
    raise exception 'The CRM is limited to staff' using errcode = '42501';
  end if;

  if staff then
    scope := public.mod_crm_company_scope();
    if scope is null then
      perform set_config('mod_crm.internal', 'on', true);
      if not exists (select 1 from public.mod_crm_settings w where w.scope_id = me) then
        insert into public.mod_crm_settings (scope_id, org_id, user_id, default_owner_id)
        values (me, null, me, me)
        on conflict (scope_id) do nothing;
        created := found;
        if created then
          perform public.mod_crm_seed_picklists(me);
        end if;
      end if;
      dom := public.mod_crm_domain_of((select p.email from public.profiles p where p.id = me));
      update public.mod_crm_settings
         set receives_signups = true,
             employee_domains = case
               when cardinality(employee_domains) = 0 and dom is not null
                    and not public.mod_crm_is_public_domain(dom)
                 then array[dom] else employee_domains end
       where scope_id = me
         and not exists (select 1 from public.mod_crm_settings o where o.receives_signups);
      scope := coalesce(public.mod_crm_company_scope(), me);
      perform public.mod_crm_audit(scope, 'workspace.company', null, null,
        jsonb_build_object('adopted', not created));
      perform public.mod_crm_backfill_signups();
      perform set_config('mod_crm.internal', '', true);
    end if;
  else
    if _org is not null and not public.is_org_member(_org) then
      raise exception 'You are not a member of that workspace' using errcode = '42501';
    end if;
    scope := coalesce(_org, me);
    if not exists (select 1 from public.mod_crm_settings w where w.scope_id = scope) then
      insert into public.mod_crm_settings (scope_id, org_id, user_id, default_owner_id)
      values (scope, _org, case when _org is null then me end, me)
      on conflict (scope_id) do nothing;
      if found then
        created := true;
        perform set_config('mod_crm.internal', 'on', true);
        perform public.mod_crm_seed_picklists(scope);
        perform public.mod_crm_audit(scope, 'workspace.create', null, null,
          jsonb_build_object('personal', _org is null));
        perform set_config('mod_crm.internal', '', true);
      end if;
    end if;
  end if;

  select * into s from public.mod_crm_settings w where w.scope_id = scope;
  return jsonb_build_object(
    'scope_id', s.scope_id,
    'org_id', s.org_id,
    'personal', s.org_id is null and not s.receives_signups,
    'company', s.receives_signups,
    'access', public.mod_crm_access_mode(),
    'role', public.mod_crm_role(scope),
    'receives_signups', s.receives_signups,
    'created', created,
    'is_staff', staff
  );
end;
$$;

-- Change who may use the CRM. Staff only (the kit puts this on the CRM's
-- page in /admin, which is staff-only too).
create or replace function public.mod_crm_set_access(_access text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.mod_crm_is_staff() then
    raise exception 'Only staff can change who uses the CRM' using errcode = '42501';
  end if;
  if _access not in ('staff', 'everyone') then
    raise exception 'Unknown access %', _access using errcode = '22023';
  end if;
  update public.mod_crm_site
     set access = _access, updated_at = now(), updated_by = (select auth.uid())
   where id;
  if public.mod_crm_company_scope() is not null then
    perform set_config('mod_crm.internal', 'on', true);
    perform public.mod_crm_audit(public.mod_crm_company_scope(), 'access.update', null, null,
      jsonb_build_object('access', _access));
    perform set_config('mod_crm.internal', '', true);
  end if;
  return _access;
end;
$$;

-- ============================================================================
-- People of the company CRM: staff (plus the workspace's members when the
-- company CRM is a workspace CRM)
-- ============================================================================

create or replace function public.mod_crm_workspace_members(_scope uuid)
returns table (
  user_id uuid,
  display_name text,
  avatar_url text,
  email text,
  role text,
  workspace_role text,
  role_override text,
  sync_mailbox boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  s public.mod_crm_settings;
begin
  select * into s from public.mod_crm_settings where scope_id = _scope;
  if not found or public.mod_crm_role(_scope) is null then
    return;
  end if;
  if s.receives_signups then
    return query
      select p.id, p.display_name, p.avatar_url, p.email,
             coalesce(r.role, 'admin'), 'staff'::text, r.role, coalesce(r.sync_mailbox, false)
        from public.profiles p
        left join public.mod_crm_member_roles r on r.scope_id = _scope and r.user_id = p.id
       where p.is_staff
      union all
      -- Read memberships directly: staff need not belong to the workspace
      -- (the kit's workspace_members() answers members only).
      select p.id, p.display_name, p.avatar_url, p.email,
             case when m.role in ('owner', 'admin') then 'admin' else coalesce(r.role, 'rep') end,
             m.role, r.role, coalesce(r.sync_mailbox, false)
        from public.memberships m
        join public.profiles p on p.id = m.user_id
        left join public.mod_crm_member_roles r on r.scope_id = _scope and r.user_id = m.user_id
       where s.org_id is not null and m.org_id = s.org_id and not p.is_staff
       order by 2;
    return;
  end if;
  if s.org_id is null then
    return query
      select p.id, p.display_name, p.avatar_url, p.email, 'admin'::text, null::text, null::text,
             coalesce(r.sync_mailbox, false)
        from public.profiles p
        left join public.mod_crm_member_roles r on r.scope_id = _scope and r.user_id = p.id
       where p.id = s.user_id;
    return;
  end if;
  return query
    select wm.user_id, wm.display_name, wm.avatar_url, wm.email,
           case when wm.role in ('owner', 'admin') then 'admin' else coalesce(r.role, 'rep') end,
           wm.role, r.role, coalesce(r.sync_mailbox, false)
      from public.workspace_members(s.org_id) wm
      left join public.mod_crm_member_roles r on r.scope_id = _scope and r.user_id = wm.user_id
     order by wm.display_name;
end;
$$;

-- Role overrides: in the company CRM any staff member may get one (the
-- personal-CRM owner it was adopted from stays admin, so it can't lock out).
create or replace function public.mod_crm_set_member(
  _scope uuid, _user uuid, _role text default null, _sync_mailbox boolean default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.mod_crm_settings;
  wrole text;
begin
  select * into s from public.mod_crm_settings where scope_id = _scope;
  if not found or not public.mod_crm_can(_scope, 'workspace', 'admin', null) then
    raise exception 'Only CRM admins can change members' using errcode = '42501';
  end if;
  if _role is not null and _role not in ('manager', 'rep', 'read_only') then
    raise exception 'Unknown role %', _role;
  end if;
  if s.receives_signups
     and exists (select 1 from public.profiles p where p.id = _user and p.is_staff) then
    if s.org_id is null and _user = s.user_id and _role is not null then
      raise exception 'The CRM owner is always a CRM admin' using errcode = '23514';
    end if;
  elsif s.org_id is null then
    if _user <> s.user_id then
      raise exception 'A personal CRM has one person' using errcode = '23514';
    end if;
    _role := null;
  else
    select m.role into wrole from public.memberships m where m.org_id = s.org_id and m.user_id = _user;
    if wrole is null then
      raise exception 'Not a member of this workspace' using errcode = '23514';
    end if;
    if wrole in ('owner', 'admin') and _role is not null then
      raise exception 'Workspace owners and admins are always CRM admins' using errcode = '23514';
    end if;
  end if;
  insert into public.mod_crm_member_roles (scope_id, user_id, role, sync_mailbox)
  values (_scope, _user, _role, coalesce(_sync_mailbox, false))
  on conflict (scope_id, user_id) do update
    set role = excluded.role,
        sync_mailbox = coalesce(_sync_mailbox, public.mod_crm_member_roles.sync_mailbox);
  perform public.mod_crm_audit(_scope, 'member.update', null, null,
    jsonb_build_object('user_id', _user, 'role', _role, 'sync_mailbox', _sync_mailbox));
end;
$$;

-- ============================================================================
-- RLS: staff are members of the company CRM; CRM admins among them are its
-- admins (mirrors 001's member/admin policies). Then a RESTRICTIVE role
-- requirement on every CRM table enforces the access setting.
-- ============================================================================

-- Is the caller a staff member of this (company) CRM / one of its admins?
create or replace function public.mod_crm_staff_member(_scope uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select _scope is not null
     and _scope = public.mod_crm_company_scope()
     and public.mod_crm_is_staff()
     and public.mod_crm_access_ok();
$$;

create or replace function public.mod_crm_staff_admin(_scope uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.mod_crm_staff_member(_scope) and public.mod_crm_role(_scope) = 'admin';
$$;

do $$
declare
  t text;
begin
  -- Settings: staff read; CRM admins update.
  drop policy if exists "mod_crm_settings: staff read" on public.mod_crm_settings;
  create policy "mod_crm_settings: staff read" on public.mod_crm_settings
    for select to authenticated using (public.mod_crm_staff_member(scope_id));
  drop policy if exists "mod_crm_settings: staff admins update" on public.mod_crm_settings;
  create policy "mod_crm_settings: staff admins update" on public.mod_crm_settings
    for update to authenticated
    using (public.mod_crm_staff_admin(scope_id)) with check (public.mod_crm_staff_admin(scope_id));

  -- Configuration + member settings: staff read, CRM admins write.
  foreach t in array array['member_roles', 'pipelines', 'picklist_values', 'field_definitions', 'rules'] loop
    execute format('drop policy if exists "mod_crm_%1$s: staff read" on public.mod_crm_%1$s', t);
    execute format($p$create policy "mod_crm_%1$s: staff read" on public.mod_crm_%1$s
      for select to authenticated using (public.mod_crm_staff_member(scope_id))$p$, t);
    execute format('drop policy if exists "mod_crm_%1$s: staff admins write" on public.mod_crm_%1$s', t);
    execute format($p$create policy "mod_crm_%1$s: staff admins write" on public.mod_crm_%1$s
      for all to authenticated
      using (public.mod_crm_staff_admin(scope_id)) with check (public.mod_crm_staff_admin(scope_id))$p$, t);
  end loop;
  -- Secrets: CRM admins only.
  foreach t in array array['webhooks', 'api_keys'] loop
    execute format('drop policy if exists "mod_crm_%1$s: staff admins" on public.mod_crm_%1$s', t);
    execute format($p$create policy "mod_crm_%1$s: staff admins" on public.mod_crm_%1$s
      for all to authenticated
      using (public.mod_crm_staff_admin(scope_id)) with check (public.mod_crm_staff_admin(scope_id))$p$, t);
  end loop;
  -- Audit and job tables: CRM admins read.
  foreach t in array array['audit_log', 'job_runs', 'tombstones', 'outbox'] loop
    execute format('drop policy if exists "mod_crm_%1$s: staff admins read" on public.mod_crm_%1$s', t);
    execute format($p$create policy "mod_crm_%1$s: staff admins read" on public.mod_crm_%1$s
      for select to authenticated using (public.mod_crm_staff_admin(scope_id))$p$, t);
  end loop;
  -- System-written, member-readable.
  foreach t in array array['activity_events', 'field_history', 'rule_runs', 'webhook_deliveries', 'sync_items'] loop
    execute format('drop policy if exists "mod_crm_%1$s: staff read" on public.mod_crm_%1$s', t);
    execute format($p$create policy "mod_crm_%1$s: staff read" on public.mod_crm_%1$s
      for select to authenticated using (public.mod_crm_staff_member(scope_id))$p$, t);
  end loop;
  -- Records and link tables: staff (the role/visibility policies of 001
  -- still apply on top).
  foreach t in array array['accounts', 'contacts', 'leads', 'opportunities', 'tasks', 'events', 'notes',
                           'activity_relations', 'associations'] loop
    execute format('drop policy if exists "mod_crm_%1$s: staff" on public.mod_crm_%1$s', t);
    execute format($p$create policy "mod_crm_%1$s: staff" on public.mod_crm_%1$s
      for all to authenticated
      using (public.mod_crm_staff_member(scope_id)) with check (public.mod_crm_staff_member(scope_id))$p$, t);
  end loop;
end;
$$;

drop policy if exists "mod_crm_email_messages: staff read" on public.mod_crm_email_messages;
create policy "mod_crm_email_messages: staff read" on public.mod_crm_email_messages
  for select to authenticated using (deleted_at is null and public.mod_crm_staff_member(scope_id));
drop policy if exists "mod_crm_email_messages: staff admins delete" on public.mod_crm_email_messages;
create policy "mod_crm_email_messages: staff admins delete" on public.mod_crm_email_messages
  for delete to authenticated using (public.mod_crm_staff_admin(scope_id));

drop policy if exists "mod_crm_list_views: staff read" on public.mod_crm_list_views;
create policy "mod_crm_list_views: staff read" on public.mod_crm_list_views
  for select to authenticated using (
    public.mod_crm_staff_member(scope_id) and (visibility = 'workspace' or owner_id = (select auth.uid())));
drop policy if exists "mod_crm_list_views: staff own write" on public.mod_crm_list_views;
create policy "mod_crm_list_views: staff own write" on public.mod_crm_list_views
  for all to authenticated
  using (public.mod_crm_staff_member(scope_id)
         and (owner_id = (select auth.uid()) or public.mod_crm_staff_admin(scope_id)))
  with check (public.mod_crm_staff_member(scope_id)
              and (owner_id = (select auth.uid()) or public.mod_crm_staff_admin(scope_id)));

drop policy if exists "mod_crm_reports: staff read" on public.mod_crm_reports;
create policy "mod_crm_reports: staff read" on public.mod_crm_reports
  for select to authenticated using (
    public.mod_crm_staff_member(scope_id) and (visibility = 'workspace' or owner_id = (select auth.uid())));
drop policy if exists "mod_crm_reports: staff write" on public.mod_crm_reports;
create policy "mod_crm_reports: staff write" on public.mod_crm_reports
  for all to authenticated
  using (public.mod_crm_staff_member(scope_id)
         and (owner_id = (select auth.uid()) or public.mod_crm_role(scope_id) in ('admin', 'manager')))
  with check (public.mod_crm_staff_member(scope_id)
              and public.mod_crm_role(scope_id) in ('admin', 'manager', 'rep'));

drop policy if exists "mod_crm_recent_items: staff own" on public.mod_crm_recent_items;
create policy "mod_crm_recent_items: staff own" on public.mod_crm_recent_items
  for all to authenticated
  using (user_id = (select auth.uid()) and public.mod_crm_staff_member(scope_id))
  with check (user_id = (select auth.uid()) and public.mod_crm_staff_member(scope_id));

drop policy if exists "mod_crm_import_jobs: staff read" on public.mod_crm_import_jobs;
create policy "mod_crm_import_jobs: staff read" on public.mod_crm_import_jobs
  for select to authenticated using (
    public.mod_crm_staff_member(scope_id)
    and (created_by = (select auth.uid()) or public.mod_crm_staff_admin(scope_id)));
drop policy if exists "mod_crm_import_rows: staff read" on public.mod_crm_import_rows;
create policy "mod_crm_import_rows: staff read" on public.mod_crm_import_rows
  for select to authenticated using (exists (
    select 1 from public.mod_crm_import_jobs j where j.id = job_id
      and public.mod_crm_staff_member(j.scope_id)
      and (j.created_by = (select auth.uid()) or public.mod_crm_staff_admin(j.scope_id))));

drop policy if exists "mod_crm_sync_connections: staff own read" on public.mod_crm_sync_connections;
create policy "mod_crm_sync_connections: staff own read" on public.mod_crm_sync_connections
  for select to authenticated using (
    public.mod_crm_staff_member(scope_id)
    and (user_id = (select auth.uid()) or public.mod_crm_staff_admin(scope_id)));

-- The access setting, enforced on every CRM table: a row is visible or
-- writable only to someone with a role in its CRM (null role = no access:
-- locked out, or a hidden non-company CRM in staff-only mode).
do $$
declare
  t text;
begin
  foreach t in array array[
    'settings', 'member_roles', 'pipelines', 'picklist_values', 'field_definitions',
    'accounts', 'contacts', 'leads', 'opportunities', 'tasks', 'events', 'notes', 'email_messages',
    'activity_relations', 'associations', 'activity_events', 'field_history', 'recent_items',
    'list_views', 'reports', 'rules', 'rule_runs', 'outbox', 'webhooks', 'webhook_deliveries',
    'api_keys', 'audit_log', 'import_jobs', 'import_rows', 'job_runs', 'tombstones',
    'sync_connections', 'sync_items'
  ] loop
    execute format('drop policy if exists "mod_crm_%1$s: access" on public.mod_crm_%1$s', t);
    execute format($p$create policy "mod_crm_%1$s: access" on public.mod_crm_%1$s
      as restrictive for all to authenticated
      using (public.mod_crm_role(scope_id) is not null)
      with check (public.mod_crm_role(scope_id) is not null)$p$, t);
  end loop;
  -- Tables without a CRM scope: the access setting alone.
  foreach t in array array['connectors', 'sync_runs'] loop
    execute format('drop policy if exists "mod_crm_%1$s: access" on public.mod_crm_%1$s', t);
    execute format($p$create policy "mod_crm_%1$s: access" on public.mod_crm_%1$s
      as restrictive for all to authenticated
      using (public.mod_crm_access_ok()) with check (public.mod_crm_access_ok())$p$, t);
  end loop;
end;
$$;
