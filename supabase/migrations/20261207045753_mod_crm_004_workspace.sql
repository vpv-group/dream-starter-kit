-- Dream CRM — scopes (lazy setup, operator CRM), default picklists, member
-- role overrides, sample data, report views.

-- ============================================================================
-- Default picklists (wireframe defaults; editable per workspace)
-- ============================================================================

create or replace function public.mod_crm_seed_picklists(_scope uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  pipe uuid;
begin
  if not public.mod_crm_internal() then
    raise exception 'internal CRM function' using errcode = '42501';
  end if;
  insert into public.mod_crm_pipelines (scope_id, object, name, is_default)
  values (_scope, 'opportunity', 'Sales', true)
  on conflict do nothing;
  select id into pipe from public.mod_crm_pipelines where scope_id = _scope and object = 'opportunity' and is_default;

  -- Opportunity stages (pipeline-scoped).
  insert into public.mod_crm_picklist_values
    (scope_id, object, field, pipeline_id, value, label, sort_order, is_active, tone, probability,
     forecast_category, is_closed, is_won, hubspot_value)
  values
    (_scope, 'opportunity', 'stage_name', pipe, 'Prospecting', 'Prospecting', 0, false, 'neutral', 10, 'Pipeline', false, false, 'appointmentscheduled'),
    (_scope, 'opportunity', 'stage_name', pipe, 'Qualify', 'Qualify', 1, true, 'info', 20, 'Pipeline', false, false, 'qualifiedtobuy'),
    (_scope, 'opportunity', 'stage_name', pipe, 'Propose', 'Propose', 2, true, 'warning', 50, 'Best Case', false, false, 'presentationscheduled'),
    (_scope, 'opportunity', 'stage_name', pipe, 'Negotiate', 'Negotiate', 3, true, 'warning', 75, 'Commit', false, false, 'contractsent'),
    (_scope, 'opportunity', 'stage_name', pipe, 'Closed Won', 'Closed Won', 4, true, 'success', 100, 'Closed', true, true, 'closedwon'),
    (_scope, 'opportunity', 'stage_name', pipe, 'Closed Lost', 'Closed Lost', 5, true, 'destructive', 0, 'Omitted', true, false, 'closedlost')
  on conflict do nothing;

  insert into public.mod_crm_picklist_values (scope_id, object, field, value, label, sort_order, tone, is_default, is_converted, hubspot_value)
  values
    (_scope, 'lead', 'status', 'New', 'New', 1, 'info', true, false, 'NEW'),
    (_scope, 'lead', 'status', 'Contacted', 'Contacted', 2, 'warning', false, false, 'ATTEMPTED_TO_CONTACT'),
    (_scope, 'lead', 'status', 'Qualified', 'Qualified', 3, 'success', false, true, 'CONNECTED'),
    (_scope, 'lead', 'status', 'Unqualified', 'Unqualified', 4, 'neutral', false, false, 'UNQUALIFIED')
  on conflict do nothing;

  -- Simple value lists: (object, field, values…)
  insert into public.mod_crm_picklist_values (scope_id, object, field, value, label, sort_order)
  select _scope, x.object, x.field, v.value, v.value, v.ord
    from (values
      ('lead', 'lead_source', array['Web', 'Employee Referral', 'Partner', 'Trade Show', 'Advertisement', 'Word of mouth', 'Seminar - Partner', 'Other']),
      ('contact', 'lead_source', array['Web', 'Employee Referral', 'Partner', 'Trade Show', 'Advertisement', 'Word of mouth', 'Seminar - Partner', 'Other']),
      ('opportunity', 'lead_source', array['Web', 'Employee Referral', 'Partner', 'Trade Show', 'Advertisement', 'Word of mouth', 'Seminar - Partner', 'Other']),
      ('account', 'account_source', array['Web', 'Employee Referral', 'Partner', 'Trade Show', 'Advertisement', 'Word of mouth', 'Seminar - Partner', 'Other']),
      ('opportunity', 'type', array['New Business', 'Existing Business']),
      ('account', 'type', array['Prospect', 'Customer - Direct', 'Customer - Channel', 'Channel Partner / Reseller', 'Installation Partner', 'Technology Partner', 'Other']),
      ('account', 'rating', array['Hot', 'Warm', 'Cold']),
      ('lead', 'rating', array['Hot', 'Warm', 'Cold']),
      ('account', 'ownership', array['Public', 'Private', 'Subsidiary', 'Other']),
      ('account', 'industry', array['Agriculture', 'Apparel', 'Banking', 'Biotechnology', 'Chemicals', 'Communications', 'Construction', 'Consulting', 'Education', 'Electronics', 'Energy', 'Engineering', 'Entertainment', 'Environmental', 'Finance', 'Food & Beverage', 'Government', 'Healthcare', 'Hospitality', 'Insurance', 'Machinery', 'Manufacturing', 'Media', 'Not For Profit', 'Recreation', 'Retail', 'Shipping', 'Technology', 'Telecommunications', 'Transportation', 'Utilities', 'Other']),
      ('lead', 'industry', array['Agriculture', 'Apparel', 'Banking', 'Biotechnology', 'Chemicals', 'Communications', 'Construction', 'Consulting', 'Education', 'Electronics', 'Energy', 'Engineering', 'Entertainment', 'Environmental', 'Finance', 'Food & Beverage', 'Government', 'Healthcare', 'Hospitality', 'Insurance', 'Machinery', 'Manufacturing', 'Media', 'Not For Profit', 'Recreation', 'Retail', 'Shipping', 'Technology', 'Telecommunications', 'Transportation', 'Utilities', 'Other']),
      ('contact', 'salutation', array['Mr.', 'Ms.', 'Mrs.', 'Dr.', 'Prof.', 'Mx.']),
      ('lead', 'salutation', array['Mr.', 'Ms.', 'Mrs.', 'Dr.', 'Prof.', 'Mx.']),
      ('task', 'status', array['Not Started', 'In Progress', 'Waiting on someone else', 'Completed', 'Deferred']),
      ('task', 'priority', array['High', 'Normal', 'Low']),
      ('task', 'type', array['Call', 'Email', 'Meeting', 'Other'])
    ) as x(object, field, vals)
    cross join lateral unnest(x.vals) with ordinality as v(value, ord)
  on conflict do nothing;

  update public.mod_crm_picklist_values set is_closed = true, tone = 'success'
   where scope_id = _scope and object = 'task' and field = 'status' and value = 'Completed';
  update public.mod_crm_picklist_values set is_default = true
   where scope_id = _scope and ((object = 'task' and field = 'status' and value = 'Not Started')
      or (object = 'task' and field = 'priority' and value = 'Normal'));
  update public.mod_crm_picklist_values set tone = 'destructive' where scope_id = _scope and object = 'task' and field = 'priority' and value = 'High';

  -- Association labels per object pair (field = '<from>:<to>').
  insert into public.mod_crm_picklist_values (scope_id, object, field, value, label, sort_order)
  select _scope, 'association', x.pair, v.value, v.value, v.ord
    from (values
      ('contact:account', array['Related', 'Owner', 'Admin', 'Member', 'Employee', 'Decision Maker', 'Billing Contact', 'Former Employee']),
      ('opportunity:contact', array['Related', 'Business User', 'Decision Maker', 'Economic Buyer', 'Economic Decision Maker', 'Evaluator', 'Executive Sponsor', 'Influencer', 'Technical Buyer', 'Other']),
      ('account:account', array['Related', 'Parent', 'Subsidiary', 'Partner', 'Competitor', 'Reseller', 'Vendor']),
      ('contact:contact', array['Related', 'Manager', 'Assistant', 'Colleague', 'Referred by']),
      ('opportunity:account', array['Related', 'Partner', 'Competitor', 'Reseller'])
    ) as x(pair, vals)
    cross join lateral unnest(x.vals) with ordinality as v(value, ord)
  on conflict do nothing;
end;
$$;

-- ============================================================================
-- Domains
-- ============================================================================

create or replace function public.mod_crm_domain_of(_email text)
returns text
language sql
immutable
set search_path = ''
as $$
  select nullif(lower(split_part(coalesce(_email, ''), '@', 2)), '');
$$;

-- Consumer mailbox domains are never employee domains.
create or replace function public.mod_crm_is_public_domain(_domain text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select _domain = any (array[
    'gmail.com', 'googlemail.com', 'outlook.com', 'hotmail.com', 'live.com', 'msn.com',
    'yahoo.com', 'ymail.com', 'icloud.com', 'me.com', 'mac.com', 'aol.com',
    'proton.me', 'protonmail.com', 'gmx.com', 'gmx.net', 'zoho.com', 'yandex.com', 'mail.com',
    'fastmail.com', 'hey.com', 'example.com'
  ]);
$$;

-- Is this email on one of the CRM's employee domains?
create or replace function public.mod_crm_is_employee_email(_scope uuid, _email text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(public.mod_crm_domain_of(_email) = any (w.employee_domains), false)
    from public.mod_crm_settings w where w.scope_id = _scope;
$$;

-- Open the caller's CRM in a scope, creating it on first visit: their own
-- personal CRM (_org null) or the CRM of a workspace they belong to. Seeds
-- the default pipeline and picklists once. Returns the caller's view of it.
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
  s public.mod_crm_settings;
begin
  if me is null or coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) then
    raise exception 'Sign in to use the CRM' using errcode = '42501';
  end if;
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
  select * into s from public.mod_crm_settings w where w.scope_id = scope;
  return jsonb_build_object(
    'scope_id', s.scope_id,
    'org_id', s.org_id,
    'personal', s.org_id is null,
    'role', public.mod_crm_role(scope),
    'receives_signups', s.receives_signups,
    'created', created,
    'is_staff', coalesce((select p.is_staff from public.profiles p where p.id = me), false)
  );
end;
$$;

-- Staff mark one CRM (a workspace's, or their own personal CRM) as the
-- operator CRM: the only CRM that receives product sign-ups and their
-- activity. The caller must be staff and an admin of that CRM.
create or replace function public.mod_crm_set_operator_crm(
  _scope uuid, _on boolean default true, _sync_existing boolean default true
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  dom text;
begin
  if not coalesce((select p.is_staff from public.profiles p where p.id = me), false)
     or not public.mod_crm_can(_scope, 'workspace', 'admin', null) then
    raise exception 'Only staff who administer this CRM can choose the operator CRM' using errcode = '42501';
  end if;
  if not _on then
    update public.mod_crm_settings set receives_signups = false where scope_id = _scope;
    perform public.mod_crm_audit(_scope, 'operator.off', null, null, '{}');
    return;
  end if;
  update public.mod_crm_settings set receives_signups = false
   where receives_signups and scope_id <> _scope;
  dom := public.mod_crm_domain_of((select p.email from public.profiles p where p.id = me));
  update public.mod_crm_settings
     set receives_signups = true,
         employee_domains = case
           when cardinality(employee_domains) = 0 and dom is not null and not public.mod_crm_is_public_domain(dom)
             then array[dom] else employee_domains end
   where scope_id = _scope;
  perform public.mod_crm_audit(_scope, 'operator.on', null, null, '{}');
  if _sync_existing then
    perform set_config('mod_crm.internal', 'on', true);
    perform public.mod_crm_backfill_signups();
    perform set_config('mod_crm.internal', '', true);
  end if;
end;
$$;

-- ============================================================================
-- Sample data (tagged is_sample; removable)
-- ============================================================================

create or replace function public.mod_crm_load_sample_data(_scope uuid)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  org uuid := _scope;
  me uuid := (select auth.uid());
  a1 uuid; a2 uuid; a3 uuid; a4 uuid;
  c1 uuid; c2 uuid; c3 uuid; c4 uuid;
  o1 uuid;
begin
  if org is null or not public.mod_crm_can(org, 'workspace', 'admin', null) then
    raise exception 'Only CRM admins can load sample data' using errcode = '42501';
  end if;
  if exists (select 1 from public.mod_crm_accounts where scope_id = org and is_sample and deleted_at is null) then
    return jsonb_build_object('loaded', false);
  end if;

  insert into public.mod_crm_accounts (scope_id, owner_id, name, type, industry, website, phone, billing_city, billing_state, billing_country, annual_revenue, number_of_employees, is_sample)
  values (org, me, 'Northwind Traders', 'Customer - Direct', 'Retail', 'northwind.example', '(415) 555-0134', 'San Francisco', 'CA', 'United States', 12000000, 140, true)
  returning id into a1;
  insert into public.mod_crm_accounts (scope_id, owner_id, name, type, industry, website, phone, billing_city, billing_state, billing_country, annual_revenue, number_of_employees, is_sample)
  values (org, me, 'Acme Logistics', 'Prospect', 'Transportation', 'acme-logistics.example', '(312) 555-0188', 'Chicago', 'IL', 'United States', 48000000, 620, true)
  returning id into a2;
  insert into public.mod_crm_accounts (scope_id, owner_id, name, type, industry, website, billing_city, billing_state, billing_country, number_of_employees, is_sample)
  values (org, me, 'Bluebird Health', 'Prospect', 'Healthcare', 'bluebird.example', 'Austin', 'TX', 'United States', 85, true)
  returning id into a3;
  insert into public.mod_crm_accounts (scope_id, owner_id, name, type, industry, website, billing_city, billing_country, number_of_employees, is_sample)
  values (org, me, 'Lumen Studio', 'Customer - Channel', 'Media', 'lumen.example', 'London', 'United Kingdom', 32, true)
  returning id into a4;

  insert into public.mod_crm_contacts (scope_id, owner_id, account_id, first_name, last_name, title, email, phone, lead_source, is_sample)
  values (org, me, a1, 'Maya', 'Chen', 'VP Operations', 'maya.chen@northwind.example', '(415) 555-0101', 'Web', true) returning id into c1;
  insert into public.mod_crm_contacts (scope_id, owner_id, account_id, first_name, last_name, title, email, lead_source, is_sample)
  values (org, me, a2, 'Daniel', 'Okafor', 'Head of Procurement', 'daniel@acme-logistics.example', 'Trade Show', true) returning id into c2;
  insert into public.mod_crm_contacts (scope_id, owner_id, account_id, first_name, last_name, title, email, lead_source, is_sample)
  values (org, me, a3, 'Priya', 'Raman', 'COO', 'priya@bluebird.example', 'Partner', true) returning id into c3;
  insert into public.mod_crm_contacts (scope_id, owner_id, account_id, first_name, last_name, title, email, lead_source, is_sample)
  values (org, me, a4, 'Tom', 'Fletcher', 'Founder', 'tom@lumen.example', 'Employee Referral', true) returning id into c4;

  insert into public.mod_crm_opportunities (scope_id, owner_id, name, account_id, contact_id, amount, close_date, stage_name, type, lead_source, next_step, is_sample)
  values
    (org, me, 'Northwind — Annual renewal', a1, c1, 48000, current_date + 21, 'Negotiate', 'Existing Business', 'Web', 'Send revised order form', true),
    (org, me, 'Acme — Fleet rollout', a2, c2, 120000, current_date + 45, 'Propose', 'New Business', 'Trade Show', 'Proposal review call', true),
    (org, me, 'Bluebird — Pilot', a3, c3, 18000, current_date + 30, 'Qualify', 'New Business', 'Partner', 'Discovery call', true),
    (org, me, 'Lumen — Expansion', a4, c4, 9600, current_date - 10, 'Closed Won', 'Existing Business', 'Employee Referral', null, true),
    (org, me, 'Acme — Warehouse add-on', a2, c2, 22000, current_date - 20, 'Closed Lost', 'New Business', 'Trade Show', null, true);
  select id into o1 from public.mod_crm_opportunities where scope_id = org and is_sample and name = 'Acme — Fleet rollout';

  insert into public.mod_crm_leads (scope_id, owner_id, first_name, last_name, company, title, email, status, lead_source, industry, is_sample)
  values
    (org, me, 'Sofia', 'Alvarez', 'Harbor Dental Group', 'Practice Manager', 'sofia@harbordental.example', 'New', 'Web', 'Healthcare', true),
    (org, me, 'James', 'Whitaker', 'Pinecrest Property', 'Director', 'james@pinecrest.example', 'Contacted', 'Advertisement', 'Other', true),
    (org, me, 'Aiko', 'Tanaka', 'Kite Analytics', 'CTO', 'aiko@kite.example', 'Qualified', 'Partner', 'Technology', true),
    (org, me, 'Liam', 'O''Brien', 'Greenway Services', 'Owner', 'liam@greenway.example', 'New', 'Word of mouth', 'Other', true);

  insert into public.mod_crm_tasks (scope_id, owner_id, subject, activity_date, status, priority, contact_id, opportunity_id, is_sample)
  values
    (org, me, 'Call Daniel about the proposal', current_date, 'Not Started', 'High', c2, o1, true),
    (org, me, 'Send case study to Priya', current_date + 2, 'Not Started', 'Normal', c3, null, true),
    (org, me, 'Follow up on renewal paperwork', current_date - 1, 'In Progress', 'High', c1, null, true);
  insert into public.mod_crm_notes (scope_id, owner_id, title, body, account_id, is_sample)
  values (org, me, 'Kickoff notes', 'Decision by end of quarter. **Budget approved** for phase one.', a2, true);

  perform public.mod_crm_audit(org, 'sample_data.load', null, null, '{}');
  return jsonb_build_object('loaded', true);
end;
$$;

create or replace function public.mod_crm_remove_sample_data(_scope uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  org uuid := _scope;
begin
  if org is null or not public.mod_crm_can(org, 'workspace', 'admin', null) then
    raise exception 'Only CRM admins can remove sample data' using errcode = '42501';
  end if;
  delete from public.mod_crm_tasks where scope_id = org and is_sample;
  delete from public.mod_crm_events where scope_id = org and is_sample;
  delete from public.mod_crm_notes where scope_id = org and is_sample;
  delete from public.mod_crm_opportunities where scope_id = org and is_sample;
  delete from public.mod_crm_leads where scope_id = org and is_sample;
  delete from public.mod_crm_contacts where scope_id = org and is_sample;
  delete from public.mod_crm_accounts where scope_id = org and is_sample;
  perform public.mod_crm_audit(org, 'sample_data.remove', null, null, '{}');
end;
$$;

-- ============================================================================
-- Report views (security_invoker: the caller's RLS applies)
-- ============================================================================

create or replace view public.mod_crm_pipeline_by_stage
with (security_invoker = true) as
select o.scope_id, o.pipeline_id, o.stage_name, o.owner_id,
       count(*) as deals,
       coalesce(sum(o.amount), 0) as amount,
       coalesce(sum(o.expected_revenue), 0) as expected_revenue
  from public.mod_crm_opportunities o
 where o.deleted_at is null and not o.is_closed
 group by o.scope_id, o.pipeline_id, o.stage_name, o.owner_id;

create or replace view public.mod_crm_leads_by_source
with (security_invoker = true) as
select l.scope_id, coalesce(l.lead_source, 'Unknown') as lead_source, l.status,
       date_trunc('month', l.created_at)::date as month, count(*) as leads
  from public.mod_crm_leads l
 where l.deleted_at is null
 group by l.scope_id, 2, l.status, 4;

create or replace view public.mod_crm_closed_won_by_period
with (security_invoker = true) as
select o.scope_id, o.owner_id, date_trunc('month', o.close_date)::date as month,
       count(*) as deals, coalesce(sum(o.amount), 0) as amount
  from public.mod_crm_opportunities o
 where o.deleted_at is null and o.is_won
 group by o.scope_id, o.owner_id, 3;

-- Set a workspace member's CRM role override (manager / rep / read_only;
-- null resets to the default from their workspace role) and their
-- delegated-mailbox switch. Workspace owners and admins are always CRM
-- admins; adding or removing people is the kit's workspace invitations.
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
  if s.org_id is null then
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
