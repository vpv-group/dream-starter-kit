-- ============================================================================
-- 1.7.0 — Partners and one role control (kit ≥ 2.16, docs/ROLES.md).
--
-- 1. Permissions: the CRM registers its keys with the kit
--    (kit_register_permissions); /admin → Roles & Permissions is now the ONE
--    place staff and partner access to the company CRM is set. In the
--    company CRM, mod_crm_role() and mod_crm_can() are derived from the
--    caller's kit permissions; mod_crm_member_roles.role is no longer read
--    there (its sync_mailbox setting still is). Staff whose old CRM role
--    (their override, else admin) differs from what their kit role grants
--    get an equivalent custom role ("Editor · CRM admin"), so nobody's
--    access changes on upgrade; new people follow their role's defaults.
--    Workspace and personal CRMs keep the CRM's own role ladder.
--
-- 2. Partners (off by default — CRM settings → Partners):
--      · a partner company is an Account whose linked workspace has
--        organizations.kind = 'partner' (mod_crm_make_partner);
--      · staff assign accounts and contacts to partner companies
--        (mod_crm_partner_assignments); a Partner owner can narrow each
--        manager to a subset (mod_crm_partner_member_limits);
--      · mod_crm_partner_scope() / _account_ids() / _contact_ids() /
--        _opportunity_ids() are the cross-module contract: an assigned
--        account covers its contacts, opportunities, cases, tasks, events
--        and notes; an assigned contact covers that contact and what is
--        linked to it;
--      · a permissive "partner" policy on each account-scoped table lets
--        partners reach exactly those rows; the existing restrictive role
--        policies (mod_crm_can, now permission-driven) still decide the
--        action: Partner = read all, create children, edit/delete own; no
--        leads, no new top-level accounts;
--      · Preview as Partner: staff previewing a partner company see its
--        records only, and keep their own write access.
--
-- Expand-only: new tables, columns and functions; functions and policies
-- are replaced with compatible versions.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Permission keys
-- ----------------------------------------------------------------------------
do $$
declare
  objs text[][] := array[
    array['account', 'Accounts'], array['contact', 'Contacts'],
    array['opportunity', 'Opportunities'], array['case', 'Cases'],
    array['task', 'Tasks'], array['event', 'Events'], array['note', 'Notes'],
    array['lead', 'Leads']
  ];
  o text[];
  perms jsonb := '[]'::jsonb;
  partner boolean;
  n integer := 0;
begin
  foreach o slice 1 in array objs loop
    partner := o[1] <> 'lead';
    perms := perms || jsonb_build_array(
      jsonb_build_object(
        'key', 'crm.' || o[1] || '.read', 'label', 'Read ' || lower(o[2]),
        'category', 'CRM · ' || o[2], 'sort', n, 'levels', jsonb_build_array('none', 'all'),
        'partner_ok', partner,
        'defaults', jsonb_build_object('owner', 'all', 'admin', 'all', 'editor', 'all', 'author', 'all', 'partner', 'all')),
      jsonb_build_object(
        'key', 'crm.' || o[1] || '.create', 'label', 'Create ' || lower(o[2]),
        'category', 'CRM · ' || o[2], 'sort', n + 1, 'levels', jsonb_build_array('none', 'all'),
        'partner_ok', partner,
        'description', case when o[1] = 'account' then 'Partners never create top-level accounts, whatever this says.' end,
        'defaults', jsonb_build_object('owner', 'all', 'admin', 'all', 'editor', 'all', 'author', 'all',
                                       'partner', case when o[1] = 'account' then 'none' else 'all' end)),
      jsonb_build_object(
        'key', 'crm.' || o[1] || '.edit', 'label', 'Edit ' || lower(o[2]),
        'category', 'CRM · ' || o[2], 'sort', n + 2, 'levels', jsonb_build_array('none', 'own', 'all'),
        'partner_ok', partner,
        'description', 'Own: records they own. All: every record they can read.',
        'defaults', jsonb_build_object('owner', 'all', 'admin', 'all', 'editor', 'all', 'author', 'own', 'partner', 'own')),
      jsonb_build_object(
        'key', 'crm.' || o[1] || '.delete', 'label', 'Delete ' || lower(o[2]),
        'category', 'CRM · ' || o[2], 'sort', n + 3, 'levels', jsonb_build_array('none', 'own', 'all'),
        'partner_ok', partner,
        'defaults', jsonb_build_object('owner', 'all', 'admin', 'all', 'editor', 'all', 'author', 'own', 'partner', 'own'))
    );
    n := n + 10;
  end loop;
  perms := perms || jsonb_build_array(
    jsonb_build_object(
      'key', 'crm.settings.manage', 'label', 'CRM settings (fields, pipelines, import, sharing)',
      'category', 'CRM', 'sort', 0,
      'defaults', jsonb_build_object('owner', 'all', 'admin', 'all')),
    jsonb_build_object(
      'key', 'crm.export', 'label', 'Export records',
      'category', 'CRM', 'sort', 1,
      'defaults', jsonb_build_object('owner', 'all', 'admin', 'all', 'editor', 'all'))
  );
  perform public.kit_register_permissions('crm', perms);
end;
$$;

-- ----------------------------------------------------------------------------
-- 2. The Partners switch (off by default)
-- ----------------------------------------------------------------------------
alter table public.mod_crm_site
  add column if not exists partners_enabled boolean not null default false;

create or replace function public.mod_crm_partners_enabled()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select auth.uid()) is not null
     and coalesce((select s.partners_enabled from public.mod_crm_site s where s.id), false);
$$;

create or replace function public.mod_crm_set_partners_enabled(_on boolean)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not (public.mod_crm_is_staff() and public.has_permission('crm.settings.manage', 'all')) then
    raise exception 'Only CRM admins can turn Partners on or off' using errcode = '42501';
  end if;
  update public.mod_crm_site
     set partners_enabled = coalesce(_on, false), updated_at = now(), updated_by = (select auth.uid())
   where id;
  if public.mod_crm_company_scope() is not null then
    perform set_config('mod_crm.internal', 'on', true);
    perform public.mod_crm_audit(public.mod_crm_company_scope(), 'partners.update', null, null,
      jsonb_build_object('enabled', coalesce(_on, false)));
    perform set_config('mod_crm.internal', '', true);
  end if;
  return coalesce(_on, false);
end;
$$;


-- ----------------------------------------------------------------------------
-- 3. Assignments
-- ----------------------------------------------------------------------------
create table if not exists public.mod_crm_partner_assignments (
  id uuid primary key default gen_random_uuid(),
  scope_id uuid not null references public.mod_crm_settings (scope_id) on delete cascade,
  partner_org_id uuid not null references public.organizations (id) on delete cascade,
  account_id uuid references public.mod_crm_accounts (id) on delete cascade,
  contact_id uuid references public.mod_crm_contacts (id) on delete cascade,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  check (num_nonnulls(account_id, contact_id) = 1)
);

create unique index if not exists mod_crm_partner_assignments_account_uq
  on public.mod_crm_partner_assignments (partner_org_id, account_id) where account_id is not null;
create unique index if not exists mod_crm_partner_assignments_contact_uq
  on public.mod_crm_partner_assignments (partner_org_id, contact_id) where contact_id is not null;
create index if not exists mod_crm_partner_assignments_account_idx
  on public.mod_crm_partner_assignments (account_id);
create index if not exists mod_crm_partner_assignments_contact_idx
  on public.mod_crm_partner_assignments (contact_id);
create index if not exists mod_crm_partner_assignments_scope_idx
  on public.mod_crm_partner_assignments (scope_id);
create index if not exists mod_crm_partner_assignments_created_by_idx
  on public.mod_crm_partner_assignments (created_by);

comment on table public.mod_crm_partner_assignments is
  'Accounts and contacts assigned to partner companies (docs/ROLES.md → Partners). Written by mod_crm_assign_partner().';

create table if not exists public.mod_crm_partner_member_limits (
  id uuid primary key default gen_random_uuid(),
  partner_org_id uuid not null references public.organizations (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  account_id uuid references public.mod_crm_accounts (id) on delete cascade,
  contact_id uuid references public.mod_crm_contacts (id) on delete cascade,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  check (num_nonnulls(account_id, contact_id) = 1)
);

create unique index if not exists mod_crm_partner_member_limits_uq
  on public.mod_crm_partner_member_limits (partner_org_id, user_id, coalesce(account_id, contact_id));
create index if not exists mod_crm_partner_member_limits_user_idx
  on public.mod_crm_partner_member_limits (user_id);
create index if not exists mod_crm_partner_member_limits_account_idx
  on public.mod_crm_partner_member_limits (account_id);
create index if not exists mod_crm_partner_member_limits_contact_idx
  on public.mod_crm_partner_member_limits (contact_id);
create index if not exists mod_crm_partner_member_limits_created_by_idx
  on public.mod_crm_partner_member_limits (created_by);

comment on table public.mod_crm_partner_member_limits is
  'A Partner owner narrowing one manager to some of the company''s assigned accounts/contacts. None for a person = the whole company set.';

-- ----------------------------------------------------------------------------
-- 4. Who the caller is, partner-wise
-- ----------------------------------------------------------------------------

-- The partner company whose records the caller works on: their own (a
-- Partner user) or the one staff are previewing. Null when Partners are off.
create or replace function public.mod_crm_partner_org()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when (select auth.uid()) is null then null
    when not public.mod_crm_partners_enabled() then null
    when public.is_partner_caller() then public.caller_partner_org_id()
    when public.mod_crm_is_staff() then public.staff_partner_preview_org()
  end;
$$;

-- Whether the caller is a Partner user (not staff previewing).
create or replace function public.mod_crm_is_partner()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select auth.uid()) is not null
     and public.mod_crm_partners_enabled() and public.is_partner_caller();
$$;

-- Accounts the caller reaches as a partner (or previewing one).
create or replace function public.mod_crm_partner_account_ids()
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  with org as (select public.mod_crm_partner_org() as id),
  limits as (
    select l.account_id, l.contact_id
      from public.mod_crm_partner_member_limits l, org
     where l.partner_org_id = org.id
       and l.user_id = (select auth.uid())
       and public.is_partner_caller()
  )
  select coalesce(array_agg(distinct a.account_id), '{}')
    from public.mod_crm_partner_assignments a, org
   where a.partner_org_id = org.id
     and a.account_id is not null
     and (not exists (select 1 from limits)
          or a.account_id in (select account_id from limits where account_id is not null));
$$;

-- Contacts: of those accounts (their account or an association), plus the
-- directly assigned ones.
create or replace function public.mod_crm_partner_contact_ids()
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  with org as (select public.mod_crm_partner_org() as id),
  accts as (select unnest(public.mod_crm_partner_account_ids()) as id),
  limits as (
    select l.account_id, l.contact_id
      from public.mod_crm_partner_member_limits l, org
     where l.partner_org_id = org.id
       and l.user_id = (select auth.uid())
       and public.is_partner_caller()
  ),
  direct as (
    select a.contact_id as id
      from public.mod_crm_partner_assignments a, org
     where a.partner_org_id = org.id
       and a.contact_id is not null
       and (not exists (select 1 from limits)
            or a.contact_id in (select contact_id from limits where contact_id is not null))
  )
  select coalesce(array_agg(distinct x.id), '{}') from (
    select c.id from public.mod_crm_contacts c where c.account_id in (select id from accts)
    union
    select s.from_id from public.mod_crm_associations s
     where s.from_object = 'contact' and s.to_object = 'account' and s.to_id in (select id from accts)
    union
    select s.to_id from public.mod_crm_associations s
     where s.to_object = 'contact' and s.from_object = 'account' and s.from_id in (select id from accts)
    union
    select id from direct
  ) x;
$$;

create or replace function public.mod_crm_partner_opportunity_ids()
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(o.id), '{}')
    from public.mod_crm_opportunities o
   where (select auth.uid()) is not null
     and (o.account_id = any (public.mod_crm_partner_account_ids())
          or o.contact_id = any (public.mod_crm_partner_contact_ids()));
$$;

-- Everything at once, for module code and other modules (the contract).
create or replace function public.mod_crm_partner_scope()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'enabled', public.mod_crm_partners_enabled(),
    'partner_org_id', public.mod_crm_partner_org(),
    'preview', public.mod_crm_partner_org() is not null and not public.is_partner_caller(),
    'account_ids', to_jsonb(public.mod_crm_partner_account_ids()),
    'contact_ids', to_jsonb(public.mod_crm_partner_contact_ids()),
    'opportunity_ids', to_jsonb(public.mod_crm_partner_opportunity_ids())
  )
  where (select auth.uid()) is not null;
$$;


-- ----------------------------------------------------------------------------
-- 5. Access, roles and permissions in the company CRM
-- ----------------------------------------------------------------------------

-- Partners may open the CRM while Partners are on.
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
    when public.mod_crm_is_partner() then true
    when public.mod_crm_access_mode() = 'everyone' then true
    else public.mod_crm_is_staff()
  end;
$$;

-- A staff member's CRM role, from their kit permissions (the one control).
create or replace function public.mod_crm_kit_role()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when (select auth.uid()) is null then null
    when public.has_permission('crm.settings.manage', 'all') then 'admin'
    when public.has_permission('crm.account.edit', 'all') then 'manager'
    when public.has_permission('crm.account.create', 'all')
      or public.has_permission('crm.account.edit', 'own')
      or public.has_permission('crm.contact.edit', 'own') then 'rep'
    when public.has_permission('crm.account.read', 'all') then 'read_only'
  end;
$$;

create or replace function public.mod_crm_role(_scope uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when not public.mod_crm_access_ok() then null
    -- Staff in the company CRM: from Roles & Permissions.
    when s.receives_signups and public.mod_crm_is_staff() then public.mod_crm_kit_role()
    -- Partner users work in the company CRM, on their assigned records.
    when s.receives_signups and public.mod_crm_is_partner() then 'partner'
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

-- Can the caller perform `_action` on an `_object` owned by `_owner`?
-- In the company CRM, staff and partners answer from their kit permissions
-- (crm.<object>.<read|create|edit|delete>, crm.settings.manage for admin);
-- elsewhere, the CRM's own role ladder and per-object visibility as before.
-- Which ROWS a partner reaches is the "partner" policies' business.
create or replace function public.mod_crm_can(_scope uuid, _object text, _action text, _owner uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  r text := public.mod_crm_role(_scope);
  vis text;
  me uuid := (select auth.uid());
  perm_key text;
  lvl text;
  company boolean;
begin
  if r is null then
    return false;
  end if;
  select coalesce(w.visibility ->> _object, 'public_rw'), w.receives_signups
    into vis, company
    from public.mod_crm_settings w where w.scope_id = _scope;

  if company and (r = 'partner' or public.mod_crm_is_staff()) then
    if _action = 'admin' then
      return r <> 'partner' and public.has_permission('crm.settings.manage', 'all');
    end if;
    perm_key := 'crm.' || _object || '.' || case _action when 'write' then 'edit' else _action end;
    if exists (select 1 from public.kit_permissions p where p.key = perm_key) then
      lvl := public.permission_level(perm_key);
      if _action = 'read' then
        return lvl <> 'none'
           and (vis <> 'private' or _owner = me
                or public.permission_level('crm.' || _object || '.edit') = 'all');
      elsif _action = 'create' then
        return lvl = 'all' and not (r = 'partner' and _object in ('account', 'lead'));
      elsif _action = 'write' then
        return lvl = 'all'
            or (lvl = 'own' and (_owner = me or (r <> 'partner' and vis = 'public_rw')));
      elsif _action = 'delete' then
        return lvl = 'all' or (lvl = 'own' and _owner = me);
      end if;
      return false;
    end if;
    -- A key the kit doesn't know (e.g. 'workspace'): partners nothing more,
    -- staff by their derived role below.
    if r = 'partner' then
      return _action = 'read' and _object = 'workspace';
    end if;
  end if;

  if _action = 'admin' then
    return r = 'admin';
  end if;
  if r in ('admin', 'manager') then
    return true;
  end if;
  if _action = 'read' then
    return vis <> 'private' or _owner = me;
  end if;
  if r = 'read_only' then
    return false;
  end if;
  if _action = 'create' then
    return true;
  end if;
  if _action = 'write' then
    return vis = 'public_rw' or _owner = me;
  end if;
  if _action = 'delete' then
    return _owner = me;
  end if;
  return false;
end;
$$;

-- ----------------------------------------------------------------------------
-- 6. One role control: convert company-CRM overrides into kit roles
-- ----------------------------------------------------------------------------
do $$
declare
  company uuid := public.mod_crm_company_scope();
  rec record;
  role_key text;
  role_label text;
  new_key text;
  lvl_read text; lvl_create text; lvl_edit text; lvl_settings text;
  derived text;
  levels jsonb;
  converted integer := 0;
begin
  if company is null then
    return;
  end if;
  -- Every staff member: before 1.7 their company-CRM role was their
  -- override, else admin.
  for rec in
    select p.id as user_id, coalesce(r.role, 'admin') as crm_role
      from public.profiles p
      left join public.mod_crm_member_roles r on r.scope_id = company and r.user_id = p.id
     where p.is_staff and not p.is_anonymous
  loop
    role_key := public.user_access(rec.user_id) ->> 'role';
    if role_key is null or role_key = 'owner' then
      continue;
    end if;
    -- What their kit role grants today, as a CRM role.
    derived := case
      when public.kit_role_level(role_key, 'crm.settings.manage') = 'all' then 'admin'
      when public.kit_role_level(role_key, 'crm.account.edit') = 'all' then 'manager'
      when public.kit_role_level(role_key, 'crm.account.create') = 'all' then 'rep'
      when public.kit_role_level(role_key, 'crm.account.read') = 'all' then 'read_only'
    end;
    if derived is not distinct from rec.crm_role then
      continue;
    end if;
    lvl_read := 'all';
    lvl_create := case when rec.crm_role in ('admin', 'manager', 'rep') then 'all' else 'none' end;
    lvl_edit := case when rec.crm_role in ('admin', 'manager') then 'all'
                     when rec.crm_role = 'rep' then 'own' else 'none' end;
    lvl_settings := case when rec.crm_role = 'admin' then 'all' else 'none' end;
    select jsonb_object_agg(k, case
             when k = 'crm.settings.manage' then lvl_settings
             when k like 'crm.%.read' then lvl_read
             when k like 'crm.%.create' then lvl_create
             when k like 'crm.%.edit' or k like 'crm.%.delete' then lvl_edit
             else lvl_settings end)
      into levels
      from unnest(array[
        'crm.settings.manage', 'crm.export',
        'crm.account.read', 'crm.account.create', 'crm.account.edit', 'crm.account.delete',
        'crm.contact.read', 'crm.contact.create', 'crm.contact.edit', 'crm.contact.delete',
        'crm.opportunity.read', 'crm.opportunity.create', 'crm.opportunity.edit', 'crm.opportunity.delete',
        'crm.case.read', 'crm.case.create', 'crm.case.edit', 'crm.case.delete',
        'crm.task.read', 'crm.task.create', 'crm.task.edit', 'crm.task.delete',
        'crm.event.read', 'crm.event.create', 'crm.event.edit', 'crm.event.delete',
        'crm.note.read', 'crm.note.create', 'crm.note.edit', 'crm.note.delete',
        'crm.lead.read', 'crm.lead.create', 'crm.lead.edit', 'crm.lead.delete'
      ]) k;
    role_label := initcap(replace(role_key, '-', ' '));
    new_key := left(role_key || '-crm-' || replace(rec.crm_role, '_', '-'), 40);
    perform public.kit_define_role(
      new_key,
      role_label || ' · CRM ' || replace(rec.crm_role, '_', '-'),
      'Made when CRM roles moved to Roles & Permissions: the ' || role_label
        || ' role with the CRM access this person had (' || rec.crm_role || ').',
      'staff', role_key, levels);
    perform public.kit_set_user_role(rec.user_id, new_key);
    converted := converted + 1;
  end loop;
  if converted > 0 then
    perform set_config('mod_crm.internal', 'on', true);
    perform public.mod_crm_audit(company, 'roles.converted', null, null,
      jsonb_build_object('people', converted));
    perform set_config('mod_crm.internal', '', true);
  end if;
end;
$$;

-- Role changes in the company CRM happen in Roles & Permissions now; the
-- mailbox-sync setting stays here.
create or replace function private.mod_crm_member_role_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if public.mod_crm_internal() or coalesce((select auth.role()) = 'service_role', false) then
    return new;
  end if;
  if new.scope_id = public.mod_crm_company_scope()
     and new.role is distinct from (case when tg_op = 'UPDATE' then old.role end) then
    raise exception 'Company CRM access is managed in /admin → Settings → Roles & Permissions'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists mod_crm_member_roles_company_guard on public.mod_crm_member_roles;
create trigger mod_crm_member_roles_company_guard
  before insert or update of role on public.mod_crm_member_roles
  for each row execute function private.mod_crm_member_role_guard();


-- ----------------------------------------------------------------------------
-- 7. Partner companies and assignments (RPCs)
-- ----------------------------------------------------------------------------

-- Staff who manage partners, in the company CRM.
create or replace function public.mod_crm_can_manage_partners()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select auth.uid()) is not null
     and public.mod_crm_partners_enabled()
     and public.mod_crm_is_staff()
     and public.has_permission('partners.manage', 'all')
     and public.mod_crm_company_scope() is not null;
$$;


-- Make an Account a partner company: its workspace (created and linked if
-- it has none) becomes a partner company. Returns the workspace id.
create or replace function public.mod_crm_make_partner(_account uuid, _default_role text default 'partner')
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.mod_crm_accounts;
  org uuid;
  slug text;
begin
  if (select auth.uid()) is null then
    raise exception 'Sign in first' using errcode = '42501';
  end if;
  if not public.mod_crm_can_manage_partners() then
    raise exception 'Turn on Partners in CRM settings, and manage partners, to do this' using errcode = '42501';
  end if;
  select * into a from public.mod_crm_accounts
   where id = _account and scope_id = public.mod_crm_company_scope() and deleted_at is null;
  if not found then
    raise exception 'Account not found' using errcode = 'P0002';
  end if;
  org := a.linked_org_id;
  if org is null or not exists (select 1 from public.organizations where id = org) then
    -- The workspace adopts this account (010_workspace_links).
    perform set_config('mod_crm.adopt_account', a.id::text, true);
    slug := left(regexp_replace(lower(a.name), '[^a-z0-9]+', '-', 'g'), 40) || '-'
            || substr(replace(gen_random_uuid()::text, '-', ''), 1, 6);
    org := (public.staff_create_workspace(a.name, trim(both '-' from slug))).id;
    perform set_config('mod_crm.adopt_account', '', true);
    update public.mod_crm_accounts set linked_org_id = org where id = a.id and linked_org_id is null;
  end if;
  perform public.set_workspace_partner(org, true, coalesce(_default_role, 'partner'));
  perform set_config('mod_crm.internal', 'on', true);
  perform public.mod_crm_audit(a.scope_id, 'partners.company', 'account', a.id,
    jsonb_build_object('org', org));
  perform set_config('mod_crm.internal', '', true);
  return org;
end;
$$;

-- Stop treating an Account as a partner company (its people become members
-- again; assignments are kept so turning it back on restores them).
create or replace function public.mod_crm_unmake_partner(_account uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  org uuid;
begin
  if (select auth.uid()) is null then
    raise exception 'Sign in first' using errcode = '42501';
  end if;
  if not public.mod_crm_can_manage_partners() then
    raise exception 'You can''t manage partners' using errcode = '42501';
  end if;
  select linked_org_id into org from public.mod_crm_accounts
   where id = _account and scope_id = public.mod_crm_company_scope();
  if org is null then
    return;
  end if;
  perform public.set_workspace_partner(org, false);
end;
$$;

-- Assign an account or a contact to a partner company.
create or replace function public.mod_crm_assign_partner(
  _partner_org uuid, _account uuid default null, _contact uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  company uuid := public.mod_crm_company_scope();
  new_id uuid;
begin
  if (select auth.uid()) is null then
    raise exception 'Sign in first' using errcode = '42501';
  end if;
  if not public.mod_crm_can_manage_partners() then
    raise exception 'You can''t manage partners' using errcode = '42501';
  end if;
  if num_nonnulls(_account, _contact) <> 1 then
    raise exception 'Assign one account or one contact' using errcode = '22023';
  end if;
  if not exists (select 1 from public.organizations where id = _partner_org and kind = 'partner') then
    raise exception 'That isn''t a partner company' using errcode = '22023';
  end if;
  if _account is not null and not exists (
    select 1 from public.mod_crm_accounts where id = _account and scope_id = company and deleted_at is null
  ) then
    raise exception 'Account not found' using errcode = 'P0002';
  end if;
  if _contact is not null and not exists (
    select 1 from public.mod_crm_contacts where id = _contact and scope_id = company and deleted_at is null
  ) then
    raise exception 'Contact not found' using errcode = 'P0002';
  end if;
  -- A partner company never gets its own account.
  if _account is not null and exists (
    select 1 from public.mod_crm_accounts where id = _account and linked_org_id = _partner_org
  ) then
    raise exception 'That is the partner''s own account' using errcode = '22023';
  end if;
  insert into public.mod_crm_partner_assignments (scope_id, partner_org_id, account_id, contact_id, created_by)
  values (company, _partner_org, _account, _contact, (select auth.uid()))
  on conflict do nothing
  returning mod_crm_partner_assignments.id into new_id;
  perform set_config('mod_crm.internal', 'on', true);
  perform public.mod_crm_audit(company, 'partners.assign',
    case when _account is not null then 'account' else 'contact' end, coalesce(_account, _contact),
    jsonb_build_object('org', _partner_org));
  perform set_config('mod_crm.internal', '', true);
  return new_id;
end;
$$;

create or replace function public.mod_crm_unassign_partner(
  _partner_org uuid, _account uuid default null, _contact uuid default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  company uuid := public.mod_crm_company_scope();
begin
  if (select auth.uid()) is null then
    raise exception 'Sign in first' using errcode = '42501';
  end if;
  if not public.mod_crm_can_manage_partners() then
    raise exception 'You can''t manage partners' using errcode = '42501';
  end if;
  delete from public.mod_crm_partner_assignments
   where partner_org_id = _partner_org
     and ((_account is not null and account_id = _account) or (_contact is not null and contact_id = _contact));
  delete from public.mod_crm_partner_member_limits
   where partner_org_id = _partner_org
     and ((_account is not null and account_id = _account) or (_contact is not null and contact_id = _contact));
  perform set_config('mod_crm.internal', 'on', true);
  perform public.mod_crm_audit(company, 'partners.unassign',
    case when _account is not null then 'account' else 'contact' end, coalesce(_account, _contact),
    jsonb_build_object('org', _partner_org));
  perform set_config('mod_crm.internal', '', true);
end;
$$;

-- The Partner owner (or staff) narrows one manager to some of the company's
-- assigned accounts/contacts. Empty arrays = the whole company set again.
create or replace function public.mod_crm_set_partner_member_limits(
  _partner_org uuid, _user uuid, _accounts uuid[] default '{}', _contacts uuid[] default '{}'
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    raise exception 'Sign in first' using errcode = '42501';
  end if;
  if not (public.mod_crm_partners_enabled()
          and (public.is_partner_owner(_partner_org) or public.mod_crm_can_manage_partners())) then
    raise exception 'Only the partner''s owner can change who sees what' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.memberships m where m.org_id = _partner_org and m.user_id = _user and m.role <> 'owner'
  ) then
    raise exception 'Pick a manager of this partner company' using errcode = '22023';
  end if;
  delete from public.mod_crm_partner_member_limits where partner_org_id = _partner_org and user_id = _user;
  insert into public.mod_crm_partner_member_limits (partner_org_id, user_id, account_id, created_by)
  select _partner_org, _user, x, (select auth.uid())
    from unnest(coalesce(_accounts, '{}')) x
   where exists (select 1 from public.mod_crm_partner_assignments a
                  where a.partner_org_id = _partner_org and a.account_id = x);
  insert into public.mod_crm_partner_member_limits (partner_org_id, user_id, contact_id, created_by)
  select _partner_org, _user, x, (select auth.uid())
    from unnest(coalesce(_contacts, '{}')) x
   where exists (select 1 from public.mod_crm_partner_assignments a
                  where a.partner_org_id = _partner_org and a.contact_id = x);
end;
$$;


-- Assignments: staff in the company CRM read them all; partners their own
-- company's. Limits: the Partner owner and staff; a manager their own.
alter table public.mod_crm_partner_assignments enable row level security;
alter table public.mod_crm_partner_member_limits enable row level security;

drop policy if exists "mod_crm_partner_assignments: read" on public.mod_crm_partner_assignments;
create policy "mod_crm_partner_assignments: read" on public.mod_crm_partner_assignments
  for select to authenticated using (
    (select public.mod_crm_staff_member(scope_id))
    or partner_org_id = (select public.mod_crm_partner_org()));

drop policy if exists "mod_crm_partner_member_limits: read" on public.mod_crm_partner_member_limits;
create policy "mod_crm_partner_member_limits: read" on public.mod_crm_partner_member_limits
  for select to authenticated using (
    user_id = (select auth.uid())
    or (select public.is_partner_owner(partner_org_id))
    or (select public.mod_crm_can_manage_partners()));


-- ----------------------------------------------------------------------------
-- 8. Row access for partners (and staff previewing one)
-- ----------------------------------------------------------------------------
do $$
declare
  t text;
  pred text;
begin
  foreach t in array array['accounts', 'contacts', 'opportunities', 'cases', 'tasks', 'events', 'notes'] loop
    pred := case t
      when 'accounts' then 'id = any ((select public.mod_crm_partner_account_ids())::uuid[])'
      when 'contacts' then
        '(id = any ((select public.mod_crm_partner_contact_ids())::uuid[])
          or account_id = any ((select public.mod_crm_partner_account_ids())::uuid[]))'
      when 'opportunities' then
        '(account_id = any ((select public.mod_crm_partner_account_ids())::uuid[])
          or contact_id = any ((select public.mod_crm_partner_contact_ids())::uuid[]))'
      else
        '(account_id = any ((select public.mod_crm_partner_account_ids())::uuid[])
          or contact_id = any ((select public.mod_crm_partner_contact_ids())::uuid[])
          or opportunity_id = any ((select public.mod_crm_partner_opportunity_ids())::uuid[]))'
    end;
    execute format('drop policy if exists "mod_crm_%1$s: partner" on public.mod_crm_%1$s', t);
    execute format($p$create policy "mod_crm_%1$s: partner" on public.mod_crm_%1$s
      for all to authenticated
      using (scope_id = (select public.mod_crm_company_scope()) and %2$s)
      with check (scope_id = (select public.mod_crm_company_scope()) and %2$s)$p$, t, pred);
    -- Whoever works on a partner's records (a Partner user, or staff
    -- previewing one) reaches nothing else, whatever other policy matches.
    execute format('drop policy if exists "mod_crm_%1$s: partner scope" on public.mod_crm_%1$s', t);
    execute format($p$create policy "mod_crm_%1$s: partner scope" on public.mod_crm_%1$s
      as restrictive for all to authenticated
      using ((select public.mod_crm_partner_org()) is null or %2$s)
      with check ((select public.mod_crm_partner_org()) is null or %2$s)$p$, t, pred);
  end loop;

  -- Case comments: on the cases the caller can see.
  drop policy if exists "mod_crm_case_comments: partner" on public.mod_crm_case_comments;
  create policy "mod_crm_case_comments: partner" on public.mod_crm_case_comments
    for all to authenticated
    using (scope_id = (select public.mod_crm_company_scope())
           and (select public.mod_crm_partner_org()) is not null
           and exists (select 1 from public.mod_crm_cases c where c.id = case_id))
    with check (scope_id = (select public.mod_crm_company_scope())
                and (select public.mod_crm_partner_org()) is not null
                and exists (select 1 from public.mod_crm_cases c where c.id = case_id));

  -- Contact ↔ account links and activity links on their records.
  drop policy if exists "mod_crm_associations: partner" on public.mod_crm_associations;
  create policy "mod_crm_associations: partner" on public.mod_crm_associations
    for all to authenticated
    using (scope_id = (select public.mod_crm_company_scope())
           and ((from_object = 'account' and from_id = any ((select public.mod_crm_partner_account_ids())::uuid[]))
             or (to_object = 'account' and to_id = any ((select public.mod_crm_partner_account_ids())::uuid[]))
             or (from_object = 'contact' and from_id = any ((select public.mod_crm_partner_contact_ids())::uuid[]))
             or (to_object = 'contact' and to_id = any ((select public.mod_crm_partner_contact_ids())::uuid[]))))
    with check (scope_id = (select public.mod_crm_company_scope())
           and ((from_object = 'account' and from_id = any ((select public.mod_crm_partner_account_ids())::uuid[]))
             or (to_object = 'account' and to_id = any ((select public.mod_crm_partner_account_ids())::uuid[]))
             or (from_object = 'contact' and from_id = any ((select public.mod_crm_partner_contact_ids())::uuid[]))
             or (to_object = 'contact' and to_id = any ((select public.mod_crm_partner_contact_ids())::uuid[]))));

  drop policy if exists "mod_crm_activity_relations: partner" on public.mod_crm_activity_relations;
  create policy "mod_crm_activity_relations: partner" on public.mod_crm_activity_relations
    for all to authenticated
    using (scope_id = (select public.mod_crm_company_scope())
           and ((record_object = 'account' and record_id = any ((select public.mod_crm_partner_account_ids())::uuid[]))
             or (record_object = 'contact' and record_id = any ((select public.mod_crm_partner_contact_ids())::uuid[]))
             or (record_object = 'opportunity' and record_id = any ((select public.mod_crm_partner_opportunity_ids())::uuid[]))))
    with check (scope_id = (select public.mod_crm_company_scope())
           and ((record_object = 'account' and record_id = any ((select public.mod_crm_partner_account_ids())::uuid[]))
             or (record_object = 'contact' and record_id = any ((select public.mod_crm_partner_contact_ids())::uuid[]))
             or (record_object = 'opportunity' and record_id = any ((select public.mod_crm_partner_opportunity_ids())::uuid[]))));

  -- The same narrowing for links, comments and the timeline.
  drop policy if exists "mod_crm_case_comments: partner scope" on public.mod_crm_case_comments;
  create policy "mod_crm_case_comments: partner scope" on public.mod_crm_case_comments
    as restrictive for all to authenticated
    using ((select public.mod_crm_partner_org()) is null
           or exists (select 1 from public.mod_crm_cases c where c.id = case_id))
    with check ((select public.mod_crm_partner_org()) is null
           or exists (select 1 from public.mod_crm_cases c where c.id = case_id));

  drop policy if exists "mod_crm_associations: partner scope" on public.mod_crm_associations;
  create policy "mod_crm_associations: partner scope" on public.mod_crm_associations
    as restrictive for all to authenticated
    using ((select public.mod_crm_partner_org()) is null
           or (from_object = 'account' and from_id = any ((select public.mod_crm_partner_account_ids())::uuid[]))
           or (to_object = 'account' and to_id = any ((select public.mod_crm_partner_account_ids())::uuid[]))
           or (from_object = 'contact' and from_id = any ((select public.mod_crm_partner_contact_ids())::uuid[]))
           or (to_object = 'contact' and to_id = any ((select public.mod_crm_partner_contact_ids())::uuid[])));

  drop policy if exists "mod_crm_activity_relations: partner scope" on public.mod_crm_activity_relations;
  create policy "mod_crm_activity_relations: partner scope" on public.mod_crm_activity_relations
    as restrictive for all to authenticated
    using ((select public.mod_crm_partner_org()) is null
           or (record_object = 'account' and record_id = any ((select public.mod_crm_partner_account_ids())::uuid[]))
           or (record_object = 'contact' and record_id = any ((select public.mod_crm_partner_contact_ids())::uuid[]))
           or (record_object = 'opportunity' and record_id = any ((select public.mod_crm_partner_opportunity_ids())::uuid[])));

  drop policy if exists "mod_crm_activity_events: partner scope" on public.mod_crm_activity_events;
  create policy "mod_crm_activity_events: partner scope" on public.mod_crm_activity_events
    as restrictive for select to authenticated
    using ((select public.mod_crm_partner_org()) is null
           or account_id = any ((select public.mod_crm_partner_account_ids())::uuid[])
           or contact_id = any ((select public.mod_crm_partner_contact_ids())::uuid[])
           or opportunity_id = any ((select public.mod_crm_partner_opportunity_ids())::uuid[]));

  -- The timeline of their records (read only; the system writes it).
  drop policy if exists "mod_crm_activity_events: partner read" on public.mod_crm_activity_events;
  create policy "mod_crm_activity_events: partner read" on public.mod_crm_activity_events
    for select to authenticated
    using (scope_id = (select public.mod_crm_company_scope())
           and (account_id = any ((select public.mod_crm_partner_account_ids())::uuid[])
             or contact_id = any ((select public.mod_crm_partner_contact_ids())::uuid[])
             or opportunity_id = any ((select public.mod_crm_partner_opportunity_ids())::uuid[])));
end;
$$;

-- Links: partners write them too (the restrictive role policies listed
-- admin / manager / rep).
do $$
declare
  t text;
begin
  foreach t in array array['activity_relations', 'associations'] loop
    execute format('drop policy if exists "mod_crm_%1$s: role insert" on public.mod_crm_%1$s', t);
    execute format($p$create policy "mod_crm_%1$s: role insert" on public.mod_crm_%1$s
      as restrictive for insert to authenticated
      with check (public.mod_crm_role(scope_id) in ('admin', 'manager', 'rep', 'partner'))$p$, t);
    execute format('drop policy if exists "mod_crm_%1$s: role update" on public.mod_crm_%1$s', t);
    execute format($p$create policy "mod_crm_%1$s: role update" on public.mod_crm_%1$s
      as restrictive for update to authenticated
      using (public.mod_crm_role(scope_id) in ('admin', 'manager', 'rep', 'partner'))$p$, t);
    execute format('drop policy if exists "mod_crm_%1$s: role delete" on public.mod_crm_%1$s', t);
    execute format($p$create policy "mod_crm_%1$s: role delete" on public.mod_crm_%1$s
      as restrictive for delete to authenticated
      using (public.mod_crm_role(scope_id) in ('admin', 'manager', 'rep', 'partner'))$p$, t);
  end loop;
end;
$$;

-- Partners own what they create and can't hand records to others or move
-- them out of their reach (the policies' WITH CHECK covers the latter).
create or replace function private.mod_crm_partner_owner_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.mod_crm_is_partner() then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.owner_id := (select auth.uid());
  elsif new.owner_id is distinct from old.owner_id then
    raise exception 'Partners can''t change a record''s owner' using errcode = '42501';
  end if;
  return new;
end;
$$;


drop trigger if exists mod_crm_contacts_partner_owner on public.mod_crm_contacts;
create trigger mod_crm_contacts_partner_owner
  before insert or update of owner_id on public.mod_crm_contacts
  for each row execute function private.mod_crm_partner_owner_guard();

drop trigger if exists mod_crm_opportunities_partner_owner on public.mod_crm_opportunities;
create trigger mod_crm_opportunities_partner_owner
  before insert or update of owner_id on public.mod_crm_opportunities
  for each row execute function private.mod_crm_partner_owner_guard();

drop trigger if exists mod_crm_cases_partner_owner on public.mod_crm_cases;
create trigger mod_crm_cases_partner_owner
  before insert or update of owner_id on public.mod_crm_cases
  for each row execute function private.mod_crm_partner_owner_guard();

drop trigger if exists mod_crm_tasks_partner_owner on public.mod_crm_tasks;
create trigger mod_crm_tasks_partner_owner
  before insert or update of owner_id on public.mod_crm_tasks
  for each row execute function private.mod_crm_partner_owner_guard();

drop trigger if exists mod_crm_events_partner_owner on public.mod_crm_events;
create trigger mod_crm_events_partner_owner
  before insert or update of owner_id on public.mod_crm_events
  for each row execute function private.mod_crm_partner_owner_guard();

drop trigger if exists mod_crm_notes_partner_owner on public.mod_crm_notes;
create trigger mod_crm_notes_partner_owner
  before insert or update of owner_id on public.mod_crm_notes
  for each row execute function private.mod_crm_partner_owner_guard();


-- ----------------------------------------------------------------------------
-- 9. Partners in the CRM's definer RPCs
-- ----------------------------------------------------------------------------

-- The company CRM for partners (never created by them).
create or replace function public.mod_crm_partner_ensure_scope()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  s public.mod_crm_settings;
begin
  if (select auth.uid()) is null or not public.mod_crm_is_partner() then
    return null;
  end if;
  select * into s from public.mod_crm_settings w where w.receives_signups limit 1;
  if not found then
    raise exception 'The CRM isn''t set up yet' using errcode = 'P0002';
  end if;
  return jsonb_build_object(
    'scope_id', s.scope_id,
    'org_id', s.org_id,
    'personal', false,
    'company', true,
    'access', public.mod_crm_access_mode(),
    'role', 'partner',
    'receives_signups', true,
    'created', false,
    'is_staff', false,
    'partner_org_id', public.mod_crm_partner_org()
  );
end;
$$;


-- The people a partner sees on records: names only, no email addresses.
create or replace function public.mod_crm_partner_people()
returns table (user_id uuid, display_name text, avatar_url text)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.display_name, p.avatar_url
    from public.profiles p
   where (select auth.uid()) is not null
     and (select public.mod_crm_partner_org()) is not null
     and (p.is_staff
          or p.id in (select m.user_id from public.memberships m
                       where m.org_id = (select public.mod_crm_partner_org())));
$$;


-- Partners work in the company CRM only: they never get a CRM of their own
-- (mod_crm_ensure_scope would otherwise make one while access is open).
create or replace function private.mod_crm_no_partner_scopes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if public.mod_crm_internal() or not public.mod_crm_is_partner() then
    return new;
  end if;
  raise exception 'Partners work in the company CRM' using errcode = '42501';
end;
$$;

drop trigger if exists mod_crm_settings_no_partner_scopes on public.mod_crm_settings;
create trigger mod_crm_settings_no_partner_scopes
  before insert on public.mod_crm_settings
  for each row execute function private.mod_crm_no_partner_scopes();
