-- ============================================================================
-- 0.3.0 — one tenant per client: the workspace (docs/DATA.md → Workspace
-- tenancy). Needs kit ≥ 2.11 and crm ≥ 1.4.
--
-- 1. `tenancy = 'workspace'`: a client's company is the CRM Account linked to
--    their ACTIVE workspace — the same answer Projects and the kit's
--    workspace switcher give. Every member of a workspace linked to an Account
--    is a client of it; cases, messages, quotes and forms are about that one
--    Account (cases opened in the portal are filed under it). Switching to it
--    locks Projects to Companies mode when Projects is installed. The default
--    stays `account` (0.2 behaviour: the contact's own Account plus their
--    workspaces' Accounts).
-- 2. Staff create a client's workspace from a CRM Account (it adopts that
--    Account — crm 1.4's `mod_crm.adopt_account`), and the project for a CRM
--    Opportunity (Projects ≥ 0.2's linked projects).
-- 3. Cases and messages can name an Opportunity ("Project" in the portal) of
--    the client's Account.
-- 4. A staff consistency check lists what drifted.
--
-- Expand-only, except create_case gains an optional argument (the old
-- signature is replaced; callers without it keep working).
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Tenancy
-- ----------------------------------------------------------------------------
alter table public.mod_client_portal_site
  add column if not exists tenancy text not null default 'account'
    check (tenancy in ('account', 'workspace'));

-- The company CRM's Account linked to the caller's active workspace (their
-- last-used workspace, else their oldest), or null.
create or replace function public.mod_client_portal_active_account()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  with me as (select (select auth.uid()) as uid),
  org as (
    select coalesce(
      (select p.last_org_id
         from public.profiles p
         join public.memberships m on m.org_id = p.last_org_id and m.user_id = p.id
        where p.id = (select uid from me)),
      (select m.org_id from public.memberships m
        where m.user_id = (select uid from me)
        order by m.created_at limit 1)) as id
  )
  select a.id
    from public.mod_crm_accounts a
   where (select uid from me) is not null
     and a.scope_id = public.mod_crm_company_scope()
     and a.linked_org_id = (select id from org)
     and a.deleted_at is null
   limit 1;
$$;

create or replace function public.mod_client_portal_identity()
returns table (
  scope_id uuid,
  contact_id uuid,
  account_ids uuid[],
  visibility text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  site public.mod_client_portal_site;
  ident record;
  status text;
  allowed boolean;
  vis text;
  ids uuid[];
  active uuid;
begin
  -- Staff work in the CRM and the client inbox, never as a client.
  if public.mod_client_portal_is_staff() then
    return;
  end if;
  select * into site from public.mod_client_portal_site where id;
  if site.access is null or site.access = 'off' then
    return;
  end if;
  select * into ident from public.mod_crm_customer_identity();
  if not found or ident.contact_id is null then
    return;
  end if;
  select c.status into status from public.mod_client_portal_contacts c
   where c.contact_id = ident.contact_id;
  if status is not distinct from 'disabled' then
    return;
  end if;

  if site.tenancy = 'workspace' then
    -- One company: the active workspace's Account. Its members are its
    -- clients (being in the workspace is the invitation).
    active := public.mod_client_portal_active_account();
    if active is null then
      return;
    end if;
    ids := array[active];
    allowed := true;
  else
    ids := ident.account_ids;
    -- coalesce: no portal row for the contact (status null) must mean "not
    -- invited", never NULL falling through the check below.
    allowed := coalesce(
      site.access = 'everyone'
      or status in ('invited', 'active')
      or exists (select 1 from public.mod_client_portal_accounts a
                  where a.account_id = any(ids) and a.enabled),
      false);
  end if;
  if not allowed then
    return;
  end if;
  -- Account-wide visibility if the site default or an enabled account says so.
  select coalesce(
    (select 'account' from public.mod_client_portal_accounts a
      where a.account_id = any(ids) and a.enabled and a.visibility = 'account' limit 1),
    case when site.default_visibility = 'account'
              and not exists (select 1 from public.mod_client_portal_accounts a
                               where a.account_id = any(ids) and a.visibility = 'own')
         then 'account' end,
    'own') into vis;
  scope_id := ident.scope_id;
  contact_id := ident.contact_id;
  account_ids := ids;
  visibility := vis;
  return next;
end;
$$;

-- Settings: `tenancy` joins the list; switching to `workspace` locks Projects
-- to Companies (released when switching back).
create or replace function public.mod_client_portal_save_settings(_patch jsonb)
returns public.mod_client_portal_site
language plpgsql
security definer
set search_path = ''
as $$
declare
  allowed text[] := array[
    'access', 'default_visibility', 'status_labels', 'client_types', 'client_priorities',
    'reply_status', 'reopen_on_reply', 'assign_round_robin', 'messaging_enabled',
    'forms_enabled', 'quotes_enabled', 'reply_by_email', 'reply_local', 'inbound_domain',
    'email_to_case', 'quote_valid_days', 'quote_currency', 'quote_accept_stage', 'quote_terms',
    'tenancy'];
  k text;
  row public.mod_client_portal_site;
begin
  if not public.mod_client_portal_is_staff() and not public.mod_client_portal_internal() then
    raise exception 'Only staff change the client portal settings.' using errcode = '42501';
  end if;
  if jsonb_typeof(_patch) <> 'object' then
    raise exception 'Settings must be an object' using errcode = '22023';
  end if;
  for k in select jsonb_object_keys(_patch) loop
    if not (k = any(allowed)) then
      raise exception 'Unknown setting %', k using errcode = '22023';
    end if;
  end loop;
  select * into row from public.mod_client_portal_site where id;
  row := jsonb_populate_record(row, _patch);
  update public.mod_client_portal_site s set
    access = row.access,
    default_visibility = row.default_visibility,
    status_labels = row.status_labels,
    client_types = row.client_types,
    client_priorities = row.client_priorities,
    reply_status = row.reply_status,
    reopen_on_reply = row.reopen_on_reply,
    assign_round_robin = row.assign_round_robin,
    messaging_enabled = row.messaging_enabled,
    forms_enabled = row.forms_enabled,
    quotes_enabled = row.quotes_enabled,
    reply_by_email = row.reply_by_email,
    reply_local = row.reply_local,
    inbound_domain = nullif(lower(btrim(coalesce(row.inbound_domain, ''))), ''),
    email_to_case = row.email_to_case,
    quote_valid_days = row.quote_valid_days,
    quote_currency = upper(row.quote_currency),
    quote_accept_stage = row.quote_accept_stage,
    quote_terms = row.quote_terms,
    tenancy = row.tenancy,
    updated_at = now(),
    updated_by = (select auth.uid())
  where s.id
  returning * into row;

  -- Projects (≥ 0.2) shows inside the portal: same notion of a client.
  if to_regprocedure('public.mod_projects_lock_mode(text, text)') is not null then
    if row.tenancy = 'workspace' then
      perform public.mod_projects_lock_mode('companies', 'client-portal');
    else
      perform public.mod_projects_lock_mode(null, 'client-portal');
    end if;
  end if;
  return row;
end;
$$;

-- Cases the portal opens are filed under the client's workspace Account.
-- Runs before the CRM's own case logic (which fills the Account from the
-- contact only when it's empty).
create or replace function public.mod_client_portal_case_workspace_account()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  site public.mod_client_portal_site;
  ids uuid[];
begin
  if coalesce(current_setting('mod_client_portal.internal', true), '') <> 'on' then
    return new;
  end if;
  select * into site from public.mod_client_portal_site where id;
  if site.tenancy is distinct from 'workspace' then
    return new;
  end if;
  select i.account_ids into ids from public.mod_client_portal_identity() i;
  if coalesce(cardinality(ids), 0) = 1 then
    new.account_id := ids[1];
  end if;
  return new;
end;
$$;

drop trigger if exists mod_client_portal_cases_workspace_account on public.mod_crm_cases;
create trigger mod_client_portal_cases_workspace_account
  before insert on public.mod_crm_cases
  for each row execute function public.mod_client_portal_case_workspace_account();

-- ----------------------------------------------------------------------------
-- 3. Opportunities ("Projects" in the portal) on cases and messages
-- ----------------------------------------------------------------------------

-- The client's open Opportunities (their Accounts only; client-safe fields).
create or replace function public.mod_client_portal_opportunities()
returns table (id uuid, name text, stage_name text, account_id uuid)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me record;
begin
  if (select auth.uid()) is null then
    return;
  end if;
  select * into me from public.mod_client_portal_identity();
  if not found then
    return;
  end if;
  return query
    select o.id, o.name, o.stage_name, o.account_id
      from public.mod_crm_opportunities o
     where o.scope_id = me.scope_id
       and o.account_id = any(me.account_ids)
       and not o.is_closed
       and o.deleted_at is null
     order by o.name;
end;
$$;

drop function if exists public.mod_client_portal_create_case(text, text, text, text, text[]);

create or replace function public.mod_client_portal_create_case(
  _subject text,
  _description text default null,
  _type text default null,
  _priority text default null,
  _labels text[] default '{}',
  _opportunity uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me record;
  s public.mod_client_portal_site;
  k record;
  prev text;
  new_id uuid;
  num text;
  bad text;
  opp_account uuid;
begin
  perform public.mod_client_portal_assert_client();
  select * into me from public.mod_client_portal_identity();
  select * into s from public.mod_client_portal_site where id;
  _subject := btrim(coalesce(_subject, ''));
  if char_length(_subject) < 3 or char_length(_subject) > 255 then
    raise exception 'Give your ticket a subject (3–255 characters).' using errcode = '23514';
  end if;
  if char_length(coalesce(_description, '')) > 32000 then
    raise exception 'The description is too long.' using errcode = '23514';
  end if;
  if _type is not null and not (_type = any(s.client_types)) then
    raise exception 'Unknown ticket type %', _type using errcode = '23514';
  end if;
  if _priority is not null and not (_priority = any(s.client_priorities)) then
    raise exception 'Unknown priority %', _priority using errcode = '23514';
  end if;
  select l into bad from unnest(coalesce(_labels, '{}')) l
   where not exists (select 1 from public.mod_crm_picklist_values p
                      where p.scope_id = me.scope_id and p.object = 'case' and p.field = 'labels'
                        and p.value = l and p.is_active)
   limit 1;
  if bad is not null then
    raise exception 'Unknown label %', bad using errcode = '23514';
  end if;
  if _opportunity is not null then
    select o.account_id into opp_account from public.mod_crm_opportunities o
     where o.id = _opportunity and o.scope_id = me.scope_id and o.deleted_at is null;
    if opp_account is null or not (opp_account = any(me.account_ids)) then
      raise exception 'Unknown project' using errcode = '23514';
    end if;
  end if;
  select c.name, c.email, c.phone, c.account_id into k from public.mod_crm_contacts c where c.id = me.contact_id;

  perform set_config('mod_client_portal.internal', 'on', true);
  prev := public.mod_client_portal_crm_internal(true);
  insert into public.mod_crm_cases
    (scope_id, owner_id, subject, description, type, priority, labels, origin, contact_id,
     supplied_name, supplied_email, supplied_phone, account_id, opportunity_id)
  values (me.scope_id, public.mod_client_portal_pick_owner(me.scope_id), _subject,
          nullif(btrim(coalesce(_description, '')), ''), _type, _priority, coalesce(_labels, '{}'),
          'Portal', me.contact_id, k.name, k.email, k.phone, opp_account, _opportunity)
  returning id, case_number into new_id, num;
  perform public.mod_crm_log_event(
    me.scope_id, 'portal_case', 'Opened case #' || num || ' in the portal', _subject,
    '/a/crm/cases/' || new_id, me.contact_id,
    coalesce(opp_account, (select c.account_id from public.mod_crm_cases c where c.id = new_id)),
    null, 'client-portal', 'case-created:' || new_id, now(), '{}'::jsonb, _opportunity, new_id);
  perform set_config('mod_crm.internal', prev, true);
  perform set_config('mod_client_portal.internal', '', true);
  return jsonb_build_object('id', new_id, 'case_number', num);
end;
$$;

-- Messages: an optional Opportunity of the thread's Account.
alter table public.mod_client_portal_threads
  add column if not exists opportunity_id uuid
    references public.mod_crm_opportunities (id) on delete set null;
create index if not exists mod_client_portal_threads_opportunity_idx
  on public.mod_client_portal_threads (opportunity_id) where opportunity_id is not null;

create or replace function public.mod_client_portal_thread_opportunity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  opp_account uuid;
begin
  if new.opportunity_id is null then
    return new;
  end if;
  if tg_op = 'UPDATE' and new.opportunity_id is not distinct from old.opportunity_id
     and new.account_id is not distinct from old.account_id then
    return new;
  end if;
  select o.account_id into opp_account from public.mod_crm_opportunities o
   where o.id = new.opportunity_id;
  if new.account_id is null then
    new.account_id := opp_account;
  elsif opp_account is distinct from new.account_id then
    raise exception 'The project belongs to another company' using errcode = '23514';
  end if;
  return new;
end;
$$;

drop trigger if exists mod_client_portal_threads_opportunity on public.mod_client_portal_threads;
create trigger mod_client_portal_threads_opportunity
  before insert or update on public.mod_client_portal_threads
  for each row execute function public.mod_client_portal_thread_opportunity();

-- ----------------------------------------------------------------------------
-- 2. Staff: a client's workspace from its Account; a project for a deal
-- ----------------------------------------------------------------------------

-- Creates the workspace (no owner yet, staff don't join it), adopts the
-- Account, and opens the portal for it. Invitations go out from the server
-- route (the kit's host service emails them). Returns the workspace id.
create or replace function public.mod_client_portal_create_client_workspace(
  _account uuid,
  _name text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  acc record;
  org_id uuid;
  linked uuid;
begin
  if not public.mod_client_portal_is_staff() then
    raise exception 'Only staff create client workspaces.' using errcode = '42501';
  end if;
  if to_regprocedure('public.staff_create_workspace(text, text, jsonb)') is null then
    raise exception 'Needs Dream kit 2.11 or later.' using errcode = '0A000';
  end if;
  select a.id, a.name, a.linked_org_id into acc from public.mod_crm_accounts a
   where a.id = _account and a.scope_id = public.mod_crm_company_scope()
     and a.deleted_at is null;
  if acc.id is null then
    raise exception 'Account not found in the company CRM' using errcode = 'P0002';
  end if;
  if acc.linked_org_id is not null then
    return acc.linked_org_id;
  end if;

  perform set_config('mod_crm.adopt_account', _account::text, true);
  select (public.staff_create_workspace(
    left(coalesce(nullif(btrim(_name), ''), acc.name), 64), null, '{}'::jsonb)).id
    into org_id;
  perform set_config('mod_crm.adopt_account', '', true);

  select a.linked_org_id into linked from public.mod_crm_accounts a where a.id = _account;
  if linked is distinct from org_id then
    raise exception 'The workspace couldn''t be linked to the account (needs crm 1.4).'
      using errcode = 'P0001';
  end if;
  perform public.mod_client_portal_set_account(_account, true, null);
  return org_id;
end;
$$;

-- The project for an Opportunity, in its Account's workspace (made once).
create or replace function public.mod_client_portal_create_opportunity_project(_opportunity uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  opp record;
  pid uuid;
begin
  if not public.mod_client_portal_is_staff() then
    raise exception 'Only staff create projects for deals.' using errcode = '42501';
  end if;
  if to_regprocedure('public.mod_projects_create_linked_project(uuid, text, jsonb)') is null then
    raise exception 'Install Projects 0.2 or later first.' using errcode = '0A000';
  end if;
  select o.id, o.name, a.linked_org_id as org_id into opp
    from public.mod_crm_opportunities o
    join public.mod_crm_accounts a on a.id = o.account_id
   where o.id = _opportunity and o.scope_id = public.mod_crm_company_scope()
     and o.deleted_at is null;
  if opp.id is null then
    raise exception 'Opportunity not found (or it has no account)' using errcode = 'P0002';
  end if;
  if opp.org_id is null then
    raise exception 'This account has no workspace yet. Create the client workspace first.'
      using errcode = 'P0001';
  end if;
  pid := public.mod_projects_create_linked_project(
    opp.org_id, opp.name,
    jsonb_build_object('kind', 'crm.opportunity', 'id', opp.id::text, 'label', opp.name,
                       'url', '/a/crm/opportunities/' || opp.id));
  return jsonb_build_object('project_id', pid, 'org_id', opp.org_id);
end;
$$;

select public.mod_crm_register_record_link(
  'client-portal', 'account', 'Create client workspace',
  '/a/client-portal/staff/workspace?account={id}', 'IconBuildingPlus', 20);
select public.mod_crm_register_record_link(
  'client-portal', 'opportunity', 'Create project',
  '/a/client-portal/staff/project?opportunity={id}', 'IconLayoutKanban', 20);

-- ----------------------------------------------------------------------------
-- 4. Consistency check (staff)
-- ----------------------------------------------------------------------------
create or replace function public.mod_client_portal_consistency()
returns table (kind text, record_id uuid, name text, detail text)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  scope uuid := public.mod_crm_company_scope();
  operator_org uuid;
begin
  if not public.mod_client_portal_is_staff() then
    raise exception 'Only staff run the consistency check.' using errcode = '42501';
  end if;
  if scope is null then
    return;
  end if;
  select s.org_id into operator_org from public.mod_crm_settings s where s.scope_id = scope;

  -- A customer workspace (someone outside the company in it, or no owner yet)
  -- with no Account.
  return query
    select 'workspace_without_account'::text, o.id, o.name,
           'No CRM account is linked to this workspace.'::text
      from public.organizations o
     where o.id is distinct from operator_org
       and not exists (select 1 from public.mod_crm_accounts a
                        where a.scope_id = scope and a.linked_org_id = o.id)
       and (o.owner_id is null
            or not public.mod_crm_scope_has_member(scope, o.owner_id));

  -- An Account opened to the portal with no workspace: in workspace tenancy
  -- nobody can reach it.
  if (select s.tenancy from public.mod_client_portal_site s where s.id) = 'workspace' then
    return query
      select 'account_without_workspace'::text, a.id, a.name,
             'Opened to the portal, but no workspace is linked.'::text
        from public.mod_client_portal_accounts pa
        join public.mod_crm_accounts a on a.id = pa.account_id
       where pa.enabled and a.linked_org_id is null and a.deleted_at is null;
  end if;

  -- Threads whose Opportunity belongs to another Account.
  return query
    select 'thread_opportunity_mismatch'::text, t.id, t.subject,
           'The thread''s project belongs to another account.'::text
      from public.mod_client_portal_threads t
      join public.mod_crm_opportunities o on o.id = t.opportunity_id
     where t.account_id is distinct from o.account_id;

  -- Projects linked to an Opportunity whose Account's workspace differs.
  if to_regclass('public.mod_projects_projects') is not null then
    return query execute $q$
      select 'project_workspace_mismatch'::text, p.id, p.name,
             'The project''s deal belongs to another workspace.'::text
        from public.mod_projects_projects p
        join public.mod_projects_workspaces w on w.id = p.workspace_id
        join public.mod_crm_opportunities o on o.id::text = p.linked_ref ->> 'id'
        join public.mod_crm_accounts a on a.id = o.account_id
       where p.linked_ref ->> 'kind' = 'crm.opportunity'
         and a.linked_org_id is distinct from w.org_id
    $q$;
  end if;
end;
$$;
