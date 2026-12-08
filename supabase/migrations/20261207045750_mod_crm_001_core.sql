-- Dream CRM — core schema (docs/FIELDS.md is the field reference).
--
-- Every CRM lives in a *scope*: a kit workspace (organizations) or, in
-- Individuals mode or for anyone without a workspace, the user's own personal
-- CRM. Each scope has one mod_crm_settings row; scope_id is the
-- organization's id or the user's id. Every scoped table carries
--   scope_id  the CRM the row belongs to (set by the client/RPC),
--   org_id    the workspace (null for a personal CRM),
--   user_id   the personal CRM's owner (null for a workspace CRM),
-- with org_id/user_id filled from the settings row by mod_crm_fill_scope().
-- RLS follows the kit ERD's org-scoped pattern:
--   (org_id is null and user_id = auth.uid()) or is_org_member(org_id)
-- with is_org_admin(org_id) for admin-only writes. CRM roles and per-object
-- visibility are RESTRICTIVE policies on top, and anonymous sessions are
-- blocked everywhere. Same-scope composite foreign keys keep a record from
-- pointing into another CRM.
--
-- Salesforce-first: columns are snake_case(Salesforce API name); sf_* and
-- hs_* columns hold external record ids so connectors never need a schema
-- change.

create extension if not exists pg_trgm with schema extensions;

-- ============================================================================
-- Scopes (one settings row per CRM), member roles
-- ============================================================================

create table if not exists public.mod_crm_settings (
  scope_id uuid primary key,
  org_id uuid unique references public.organizations (id) on delete cascade,
  user_id uuid unique references public.profiles (id) on delete cascade,
  constraint mod_crm_settings_one_scope check (
    (org_id is not null and user_id is null and scope_id = org_id)
    or (org_id is null and user_id is not null and scope_id = user_id)
  ),
  -- The operator CRM: the one CRM (chosen by staff) that receives product
  -- sign-ups and their activity. At most one per deployment.
  receives_signups boolean not null default false,
  -- Email domains of the operator's own people: never synced in as contacts.
  employee_domains text[] not null default '{}',
  default_owner_id uuid references public.profiles (id) on delete set null,
  currency_iso_code text not null default 'USD',
  fiscal_year_start_month int not null default 1 check (fiscal_year_start_month between 1 and 12),
  quarterly_target numeric(18, 2),
  tab_config jsonb not null default '[]',
  -- Per-object record visibility: public_rw (default) | public_ro | private.
  visibility jsonb not null default '{}',
  log_email_bodies boolean not null default false,
  retention_days int not null default 365 check (retention_days between 30 and 3650),
  round_robin_user_ids uuid[] not null default '{}',
  round_robin_cursor int not null default 0,
  form_capture jsonb not null default '{"enabled": true}',
  google_sync_mode text not null default 'auto' check (google_sync_mode in ('auto', 'oauth', 'delegated')),
  ai_enabled boolean not null default true,
  template text not null default 'generic',
  hs_portal_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists mod_crm_settings_one_operator
  on public.mod_crm_settings ((true)) where receives_signups;

-- Per-person CRM settings in a scope. In a workspace CRM the role defaults
-- from memberships.role (owner/admin → admin, member → rep); `role` here is
-- an optional admin-set override for members (manager / read_only).
create table if not exists public.mod_crm_member_roles (
  scope_id uuid not null references public.mod_crm_settings (scope_id) on delete cascade,
  org_id uuid references public.organizations (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role text check (role in ('manager', 'rep', 'read_only')),
  -- Domain-wide-delegation Google sync is per member, opt-in.
  sync_mailbox boolean not null default false,
  notification_prefs jsonb not null default '{}',
  created_at timestamptz not null default now(),
  primary key (scope_id, user_id)
);
create index if not exists mod_crm_member_roles_user_idx on public.mod_crm_member_roles (user_id);
create index if not exists mod_crm_member_roles_org_idx on public.mod_crm_member_roles (org_id);

-- The caller's CRM role in a scope, or null when they have no access:
-- a personal CRM's owner is its admin; in a workspace, owners and admins are
-- CRM admins and members are reps unless an admin set an override.
create or replace function public.mod_crm_role(_scope uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) then null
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

-- Can the caller perform `_action` (read | create | write | delete | admin)
-- on a record of `_object` owned by `_owner`? Visibility per object:
-- public_rw (everyone reads and edits), public_ro (everyone reads, owners
-- edit), private (owners only). Admins and managers see and edit everything.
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
begin
  if r is null then
    return false;
  end if;
  if _action = 'admin' then
    return r = 'admin';
  end if;
  if r in ('admin', 'manager') then
    return true;
  end if;
  select coalesce(w.visibility ->> _object, 'public_rw') into vis
    from public.mod_crm_settings w where w.scope_id = _scope;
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

-- Fill org_id / user_id from the row's scope (before RLS checks the row) and
-- keep rows from moving between CRMs. Tables whose user_id names a person
-- (recent items, sync connections, member settings) pass 'keep_user': their
-- user_id is kept, and in a personal CRM it must be the CRM's owner.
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
    if s.org_id is null and new.user_id is distinct from s.user_id then
      raise exception 'Not your CRM' using errcode = '42501';
    end if;
  else
    new.user_id := s.user_id;
  end if;
  return new;
end;
$$;

-- ============================================================================
-- Configuration: pipelines, picklists, custom fields
-- ============================================================================

create table if not exists public.mod_crm_pipelines (
  id uuid primary key default gen_random_uuid(),
  scope_id uuid not null references public.mod_crm_settings (scope_id) on delete cascade,
  org_id uuid references public.organizations (id) on delete cascade,
  user_id uuid references public.profiles (id) on delete cascade,
  object text not null default 'opportunity',
  name text not null,
  is_default boolean not null default false,
  sort_order int not null default 0,
  hs_pipeline_id text,
  created_at timestamptz not null default now(),
  unique (scope_id, id)
);
create unique index if not exists mod_crm_pipelines_one_default
  on public.mod_crm_pipelines (scope_id, object) where is_default;

create table if not exists public.mod_crm_picklist_values (
  id uuid primary key default gen_random_uuid(),
  scope_id uuid not null references public.mod_crm_settings (scope_id) on delete cascade,
  org_id uuid references public.organizations (id) on delete cascade,
  user_id uuid references public.profiles (id) on delete cascade,
  object text not null,
  field text not null,
  pipeline_id uuid,
  value text not null,
  label text not null,
  sort_order int not null default 0,
  is_active boolean not null default true,
  is_default boolean not null default false,
  tone text not null default 'neutral' check (tone in ('neutral', 'info', 'success', 'warning', 'destructive')),
  probability int check (probability between 0 and 100),
  forecast_category text,
  is_closed boolean not null default false,
  is_won boolean not null default false,
  is_converted boolean not null default false,
  hubspot_value text,
  created_at timestamptz not null default now(),
  foreign key (scope_id, pipeline_id) references public.mod_crm_pipelines (scope_id, id) on delete cascade
);
create unique index if not exists mod_crm_picklist_values_key
  on public.mod_crm_picklist_values (scope_id, object, field, coalesce(pipeline_id, '00000000-0000-0000-0000-000000000000'::uuid), value);

create table if not exists public.mod_crm_field_definitions (
  id uuid primary key default gen_random_uuid(),
  scope_id uuid not null references public.mod_crm_settings (scope_id) on delete cascade,
  org_id uuid references public.organizations (id) on delete cascade,
  user_id uuid references public.profiles (id) on delete cascade,
  object text not null,
  api_name text not null check (api_name ~ '^[A-Za-z][A-Za-z0-9_]*__c$'),
  label text not null,
  type text not null check (type in (
    'text', 'long_text', 'number', 'currency', 'percent', 'date', 'checkbox',
    'picklist', 'multi_picklist', 'email', 'phone', 'url'
  )),
  required boolean not null default false,
  help_text text,
  section text not null default 'Additional Information',
  picklist_values jsonb not null default '[]',
  show_in_list boolean not null default false,
  sort_order int not null default 0,
  is_active boolean not null default true,
  hubspot_property text,
  created_at timestamptz not null default now(),
  unique (scope_id, object, api_name)
);

-- ============================================================================
-- Records (Salesforce standard objects)
-- ============================================================================

create table if not exists public.mod_crm_accounts (
  id uuid primary key default gen_random_uuid(),
  scope_id uuid not null references public.mod_crm_settings (scope_id) on delete cascade,
  org_id uuid references public.organizations (id) on delete cascade,
  user_id uuid references public.profiles (id) on delete cascade,
  owner_id uuid references public.profiles (id) on delete set null default auth.uid(),
  name text not null,
  parent_id uuid,
  account_number text,
  site text,
  type text,
  industry text,
  rating text,
  ownership text,
  account_source text,
  annual_revenue numeric(18, 2),
  number_of_employees int,
  phone text,
  fax text,
  website text,
  ticker_symbol text,
  sic text,
  sic_desc text,
  billing_street text, billing_city text, billing_state text, billing_postal_code text, billing_country text,
  shipping_street text, shipping_city text, shipping_state text, shipping_postal_code text, shipping_country text,
  description text,
  is_person_account boolean not null default false,
  person_contact_id uuid,
  -- Dream: the customer organization this Account represents.
  linked_org_id uuid references public.organizations (id) on delete set null,
  -- Dream: customer billing (billing module, when installed).
  billing_plan text,
  billing_status text,
  billing_mrr numeric(18, 2),
  billing_since timestamptz,
  sync_locked_fields text[] not null default '{}',
  is_sample boolean not null default false,
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id) on delete set null,
  deleted_at timestamptz,
  sf_id text,
  sf_system_modstamp timestamptz,
  custom_fields jsonb not null default '{}',
  hs_object_id text,
  hs_lastmodifieddate timestamptz,
  hs_properties jsonb not null default '{}',
  hs_domain text,
  hs_lifecycle_stage text,
  foreign key (scope_id, parent_id) references public.mod_crm_accounts (scope_id, id) on delete set null (parent_id),
  unique (scope_id, id)
);

create table if not exists public.mod_crm_contacts (
  id uuid primary key default gen_random_uuid(),
  scope_id uuid not null references public.mod_crm_settings (scope_id) on delete cascade,
  org_id uuid references public.organizations (id) on delete cascade,
  user_id uuid references public.profiles (id) on delete cascade,
  owner_id uuid references public.profiles (id) on delete set null default auth.uid(),
  salutation text,
  first_name text,
  middle_name text,
  last_name text not null,
  suffix text,
  name text generated always as (
    trim(coalesce(first_name || ' ', '') || coalesce(middle_name || ' ', '') || last_name || coalesce(' ' || suffix, ''))
  ) stored,
  account_id uuid,
  title text,
  department text,
  reports_to_id uuid,
  email text,
  phone text,
  mobile_phone text,
  home_phone text,
  other_phone text,
  fax text,
  assistant_name text,
  assistant_phone text,
  birthdate date,
  lead_source text,
  mailing_street text, mailing_city text, mailing_state text, mailing_postal_code text, mailing_country text,
  other_street text, other_city text, other_state text, other_postal_code text, other_country text,
  description text,
  do_not_call boolean not null default false,
  has_opted_out_of_email boolean not null default false,
  has_opted_out_of_fax boolean not null default false,
  gender_identity text,
  pronouns text,
  email_bounced_date timestamptz,
  email_bounced_reason text,
  -- Dream: the product user this Contact represents.
  linked_user_id uuid references public.profiles (id) on delete set null,
  account_deleted boolean not null default false,
  signed_up_at timestamptz,
  last_active_at timestamptz,
  billing_plan text,
  billing_status text,
  billing_mrr numeric(18, 2),
  billing_since timestamptz,
  sync_locked_fields text[] not null default '{}',
  is_sample boolean not null default false,
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id) on delete set null,
  deleted_at timestamptz,
  sf_id text,
  sf_system_modstamp timestamptz,
  custom_fields jsonb not null default '{}',
  hs_object_id text,
  hs_lastmodifieddate timestamptz,
  hs_properties jsonb not null default '{}',
  hs_lifecycle_stage text,
  hs_lead_status text,
  foreign key (scope_id, account_id) references public.mod_crm_accounts (scope_id, id) on delete set null (account_id),
  foreign key (scope_id, reports_to_id) references public.mod_crm_contacts (scope_id, id) on delete set null (reports_to_id),
  unique (scope_id, id)
);

alter table public.mod_crm_accounts
  drop constraint if exists mod_crm_accounts_person_contact_fk;
alter table public.mod_crm_accounts
  add constraint mod_crm_accounts_person_contact_fk
  foreign key (scope_id, person_contact_id) references public.mod_crm_contacts (scope_id, id) on delete set null (person_contact_id);

create table if not exists public.mod_crm_leads (
  id uuid primary key default gen_random_uuid(),
  scope_id uuid not null references public.mod_crm_settings (scope_id) on delete cascade,
  org_id uuid references public.organizations (id) on delete cascade,
  user_id uuid references public.profiles (id) on delete cascade,
  owner_id uuid references public.profiles (id) on delete set null default auth.uid(),
  salutation text,
  first_name text,
  middle_name text,
  last_name text not null,
  suffix text,
  name text generated always as (
    trim(coalesce(first_name || ' ', '') || coalesce(middle_name || ' ', '') || last_name || coalesce(' ' || suffix, ''))
  ) stored,
  company text not null,
  title text,
  status text not null default 'New',
  lead_source text,
  industry text,
  rating text,
  annual_revenue numeric(18, 2),
  number_of_employees int,
  email text,
  phone text,
  mobile_phone text,
  fax text,
  website text,
  street text, city text, state text, postal_code text, country text,
  description text,
  has_opted_out_of_email boolean not null default false,
  has_opted_out_of_fax boolean not null default false,
  is_unread_by_owner boolean not null default true,
  gender_identity text,
  pronouns text,
  email_bounced_date timestamptz,
  email_bounced_reason text,
  is_converted boolean not null default false,
  converted_date date,
  converted_account_id uuid,
  converted_contact_id uuid,
  converted_opportunity_id uuid,
  is_sample boolean not null default false,
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id) on delete set null,
  deleted_at timestamptz,
  sf_id text,
  sf_system_modstamp timestamptz,
  custom_fields jsonb not null default '{}',
  hs_object_id text,
  hs_lastmodifieddate timestamptz,
  hs_properties jsonb not null default '{}',
  hs_lifecycle_stage text,
  hs_lead_status text,
  foreign key (scope_id, converted_account_id) references public.mod_crm_accounts (scope_id, id) on delete set null (converted_account_id),
  foreign key (scope_id, converted_contact_id) references public.mod_crm_contacts (scope_id, id) on delete set null (converted_contact_id),
  unique (scope_id, id)
);

create table if not exists public.mod_crm_opportunities (
  id uuid primary key default gen_random_uuid(),
  scope_id uuid not null references public.mod_crm_settings (scope_id) on delete cascade,
  org_id uuid references public.organizations (id) on delete cascade,
  user_id uuid references public.profiles (id) on delete cascade,
  owner_id uuid references public.profiles (id) on delete set null default auth.uid(),
  name text not null,
  account_id uuid,
  contact_id uuid,
  amount numeric(18, 2),
  close_date date not null,
  pipeline_id uuid,
  stage_name text not null,
  probability int check (probability between 0 and 100),
  forecast_category_name text,
  type text,
  lead_source text,
  next_step text,
  description text,
  is_private boolean not null default false,
  total_opportunity_quantity numeric(18, 2),
  expected_revenue numeric(18, 2),
  is_closed boolean not null default false,
  is_won boolean not null default false,
  has_opportunity_line_item boolean not null default false,
  last_stage_change_date timestamptz,
  push_count int not null default 0,
  is_sample boolean not null default false,
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id) on delete set null,
  deleted_at timestamptz,
  sf_id text,
  sf_system_modstamp timestamptz,
  custom_fields jsonb not null default '{}',
  hs_object_id text,
  hs_lastmodifieddate timestamptz,
  hs_properties jsonb not null default '{}',
  hs_pipeline text,
  hs_dealstage text,
  foreign key (scope_id, account_id) references public.mod_crm_accounts (scope_id, id) on delete set null (account_id),
  foreign key (scope_id, contact_id) references public.mod_crm_contacts (scope_id, id) on delete set null (contact_id),
  foreign key (scope_id, pipeline_id) references public.mod_crm_pipelines (scope_id, id) on delete set null (pipeline_id),
  unique (scope_id, id)
);

alter table public.mod_crm_leads
  drop constraint if exists mod_crm_leads_converted_opp_fk;
alter table public.mod_crm_leads
  add constraint mod_crm_leads_converted_opp_fk
  foreign key (scope_id, converted_opportunity_id) references public.mod_crm_opportunities (scope_id, id) on delete set null (converted_opportunity_id);

-- Activities share the Who (lead | contact) / What (account | opportunity)
-- pattern; extra people and records go in mod_crm_activity_relations.
create table if not exists public.mod_crm_tasks (
  id uuid primary key default gen_random_uuid(),
  scope_id uuid not null references public.mod_crm_settings (scope_id) on delete cascade,
  org_id uuid references public.organizations (id) on delete cascade,
  user_id uuid references public.profiles (id) on delete cascade,
  owner_id uuid references public.profiles (id) on delete set null default auth.uid(),
  subject text not null,
  status text not null default 'Not Started',
  priority text not null default 'Normal',
  activity_date date,
  description text,
  type text,
  task_subtype text not null default 'Task' check (task_subtype in ('Task', 'Email', 'ListEmail', 'Call', 'LinkedIn', 'Cadence')),
  is_closed boolean not null default false,
  is_high_priority boolean not null default false,
  completed_date_time timestamptz,
  call_type text check (call_type in ('Inbound', 'Internal', 'Outbound')),
  call_duration_in_seconds int,
  call_disposition text,
  call_object text,
  is_reminder_set boolean not null default false,
  reminder_date_time timestamptz,
  reminder_sent_at timestamptz,
  lead_id uuid,
  contact_id uuid,
  account_id uuid,
  opportunity_id uuid,
  source text not null default 'manual',
  is_sample boolean not null default false,
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id) on delete set null,
  deleted_at timestamptz,
  sf_id text,
  sf_system_modstamp timestamptz,
  custom_fields jsonb not null default '{}',
  hs_object_id text,
  hs_lastmodifieddate timestamptz,
  hs_properties jsonb not null default '{}',
  hs_object_type text check (hs_object_type in ('tasks', 'calls')),
  hs_associations jsonb not null default '[]',
  constraint mod_crm_tasks_one_who check (lead_id is null or contact_id is null),
  constraint mod_crm_tasks_one_what check (account_id is null or opportunity_id is null),
  foreign key (scope_id, lead_id) references public.mod_crm_leads (scope_id, id) on delete cascade,
  foreign key (scope_id, contact_id) references public.mod_crm_contacts (scope_id, id) on delete cascade,
  foreign key (scope_id, account_id) references public.mod_crm_accounts (scope_id, id) on delete cascade,
  foreign key (scope_id, opportunity_id) references public.mod_crm_opportunities (scope_id, id) on delete cascade
);

create table if not exists public.mod_crm_events (
  id uuid primary key default gen_random_uuid(),
  scope_id uuid not null references public.mod_crm_settings (scope_id) on delete cascade,
  org_id uuid references public.organizations (id) on delete cascade,
  user_id uuid references public.profiles (id) on delete cascade,
  owner_id uuid references public.profiles (id) on delete set null default auth.uid(),
  subject text not null,
  start_date_time timestamptz not null,
  end_date_time timestamptz not null,
  is_all_day_event boolean not null default false,
  duration_in_minutes int,
  activity_date date,
  activity_date_time timestamptz,
  location text,
  description text,
  show_as text not null default 'Busy' check (show_as in ('Busy', 'OutOfOffice', 'Free')),
  is_private boolean not null default false,
  type text,
  event_subtype text not null default 'Event',
  is_reminder_set boolean not null default false,
  reminder_date_time timestamptz,
  recurrence_pattern_text text,
  lead_id uuid,
  contact_id uuid,
  account_id uuid,
  opportunity_id uuid,
  source text not null default 'manual',
  is_sample boolean not null default false,
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id) on delete set null,
  deleted_at timestamptz,
  sf_id text,
  sf_system_modstamp timestamptz,
  custom_fields jsonb not null default '{}',
  hs_object_id text,
  hs_lastmodifieddate timestamptz,
  hs_properties jsonb not null default '{}',
  hs_associations jsonb not null default '[]',
  constraint mod_crm_events_one_who check (lead_id is null or contact_id is null),
  constraint mod_crm_events_one_what check (account_id is null or opportunity_id is null),
  constraint mod_crm_events_order check (end_date_time >= start_date_time),
  foreign key (scope_id, lead_id) references public.mod_crm_leads (scope_id, id) on delete cascade,
  foreign key (scope_id, contact_id) references public.mod_crm_contacts (scope_id, id) on delete cascade,
  foreign key (scope_id, account_id) references public.mod_crm_accounts (scope_id, id) on delete cascade,
  foreign key (scope_id, opportunity_id) references public.mod_crm_opportunities (scope_id, id) on delete cascade,
  unique (scope_id, id)
);

create table if not exists public.mod_crm_notes (
  id uuid primary key default gen_random_uuid(),
  scope_id uuid not null references public.mod_crm_settings (scope_id) on delete cascade,
  org_id uuid references public.organizations (id) on delete cascade,
  user_id uuid references public.profiles (id) on delete cascade,
  owner_id uuid references public.profiles (id) on delete set null default auth.uid(),
  title text not null,
  body text,
  lead_id uuid,
  contact_id uuid,
  account_id uuid,
  opportunity_id uuid,
  is_sample boolean not null default false,
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id) on delete set null,
  deleted_at timestamptz,
  sf_id text,
  sf_system_modstamp timestamptz,
  custom_fields jsonb not null default '{}',
  hs_object_id text,
  hs_lastmodifieddate timestamptz,
  hs_properties jsonb not null default '{}',
  hs_associations jsonb not null default '[]',
  foreign key (scope_id, lead_id) references public.mod_crm_leads (scope_id, id) on delete cascade,
  foreign key (scope_id, contact_id) references public.mod_crm_contacts (scope_id, id) on delete cascade,
  foreign key (scope_id, account_id) references public.mod_crm_accounts (scope_id, id) on delete cascade,
  foreign key (scope_id, opportunity_id) references public.mod_crm_opportunities (scope_id, id) on delete cascade
);

-- Salesforce EmailMessage: Gmail-synced mail and the product's auth emails.
create table if not exists public.mod_crm_email_messages (
  id uuid primary key default gen_random_uuid(),
  scope_id uuid not null references public.mod_crm_settings (scope_id) on delete cascade,
  org_id uuid references public.organizations (id) on delete cascade,
  user_id uuid references public.profiles (id) on delete cascade,
  owner_id uuid references public.profiles (id) on delete set null,
  subject text,
  text_body text,
  html_body text,
  from_name text,
  from_address text,
  to_address text,
  cc_address text,
  bcc_address text,
  incoming boolean not null default false,
  status text not null default '3' check (status in ('0', '1', '2', '3', '4', '5')),
  message_date timestamptz not null default now(),
  message_identifier text,
  thread_identifier text,
  has_attachment boolean not null default false,
  source text not null default 'import' check (source in ('auth', 'gmail', 'import')),
  email_kind text,
  lead_id uuid,
  contact_id uuid,
  account_id uuid,
  opportunity_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  sf_id text,
  sf_system_modstamp timestamptz,
  custom_fields jsonb not null default '{}',
  hs_object_id text,
  hs_lastmodifieddate timestamptz,
  hs_properties jsonb not null default '{}',
  hs_associations jsonb not null default '[]',
  foreign key (scope_id, lead_id) references public.mod_crm_leads (scope_id, id) on delete cascade,
  foreign key (scope_id, contact_id) references public.mod_crm_contacts (scope_id, id) on delete cascade,
  foreign key (scope_id, account_id) references public.mod_crm_accounts (scope_id, id) on delete cascade,
  foreign key (scope_id, opportunity_id) references public.mod_crm_opportunities (scope_id, id) on delete cascade,
  unique (scope_id, id)
);

-- ============================================================================
-- Relations, associations, timeline, history
-- ============================================================================

-- Salesforce TaskRelation/EventRelation: every person/record an activity is
-- about (the Who/What columns are mirrored here by trigger).
create table if not exists public.mod_crm_activity_relations (
  id uuid primary key default gen_random_uuid(),
  scope_id uuid not null references public.mod_crm_settings (scope_id) on delete cascade,
  org_id uuid references public.organizations (id) on delete cascade,
  user_id uuid references public.profiles (id) on delete cascade,
  activity_type text not null check (activity_type in ('task', 'event', 'note', 'email')),
  activity_id uuid not null,
  record_object text not null check (record_object in ('account', 'contact', 'lead', 'opportunity')),
  record_id uuid not null,
  created_at timestamptz not null default now(),
  unique (activity_type, activity_id, record_object, record_id)
);
create index if not exists mod_crm_activity_relations_record_idx
  on public.mod_crm_activity_relations (record_object, record_id);

-- Any record ↔ any record, with an optional label.
create table if not exists public.mod_crm_associations (
  id uuid primary key default gen_random_uuid(),
  scope_id uuid not null references public.mod_crm_settings (scope_id) on delete cascade,
  org_id uuid references public.organizations (id) on delete cascade,
  user_id uuid references public.profiles (id) on delete cascade,
  from_object text not null check (from_object in ('account', 'contact', 'lead', 'opportunity')),
  from_id uuid not null,
  to_object text not null check (to_object in ('account', 'contact', 'lead', 'opportunity')),
  to_id uuid not null,
  label text not null default 'Related',
  is_primary boolean not null default false,
  source text not null default 'manual',
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  constraint mod_crm_associations_not_self check (not (from_object = to_object and from_id = to_id)),
  unique (scope_id, from_object, from_id, to_object, to_id, label)
);
create index if not exists mod_crm_associations_from_idx on public.mod_crm_associations (from_object, from_id);
create index if not exists mod_crm_associations_to_idx on public.mod_crm_associations (to_object, to_id);

-- System timeline items with no Salesforce object (sign-ups, sign-ins,
-- notifications, billing changes, form submissions…).
create table if not exists public.mod_crm_activity_events (
  id uuid primary key default gen_random_uuid(),
  scope_id uuid not null references public.mod_crm_settings (scope_id) on delete cascade,
  org_id uuid references public.organizations (id) on delete cascade,
  user_id uuid references public.profiles (id) on delete cascade,
  kind text not null,
  title text not null,
  body text,
  url text,
  occurred_at timestamptz not null default now(),
  contact_id uuid,
  account_id uuid,
  lead_id uuid,
  opportunity_id uuid,
  source text not null,
  source_id text not null,
  data jsonb not null default '{}',
  unique (scope_id, source, source_id),
  foreign key (scope_id, contact_id) references public.mod_crm_contacts (scope_id, id) on delete cascade,
  foreign key (scope_id, account_id) references public.mod_crm_accounts (scope_id, id) on delete cascade,
  foreign key (scope_id, lead_id) references public.mod_crm_leads (scope_id, id) on delete cascade,
  foreign key (scope_id, opportunity_id) references public.mod_crm_opportunities (scope_id, id) on delete cascade
);
create index if not exists mod_crm_activity_events_contact_idx on public.mod_crm_activity_events (contact_id, occurred_at desc);
create index if not exists mod_crm_activity_events_account_idx on public.mod_crm_activity_events (account_id, occurred_at desc);
create index if not exists mod_crm_activity_events_lead_idx on public.mod_crm_activity_events (lead_id, occurred_at desc);

create table if not exists public.mod_crm_field_history (
  id uuid primary key default gen_random_uuid(),
  scope_id uuid not null references public.mod_crm_settings (scope_id) on delete cascade,
  org_id uuid references public.organizations (id) on delete cascade,
  user_id uuid references public.profiles (id) on delete cascade,
  object text not null,
  record_id uuid not null,
  field text not null,
  old_value text,
  new_value text,
  changed_by uuid references public.profiles (id) on delete set null,
  changed_at timestamptz not null default now()
);
create index if not exists mod_crm_field_history_record_idx
  on public.mod_crm_field_history (object, record_id, changed_at desc);

create table if not exists public.mod_crm_recent_items (
  user_id uuid not null references public.profiles (id) on delete cascade,
  scope_id uuid not null references public.mod_crm_settings (scope_id) on delete cascade,
  org_id uuid references public.organizations (id) on delete cascade,
  object text not null,
  record_id uuid not null,
  viewed_at timestamptz not null default now(),
  primary key (user_id, object, record_id)
);

-- ============================================================================
-- Views, reports, automation, integrations, audit
-- ============================================================================

create table if not exists public.mod_crm_list_views (
  id uuid primary key default gen_random_uuid(),
  scope_id uuid not null references public.mod_crm_settings (scope_id) on delete cascade,
  org_id uuid references public.organizations (id) on delete cascade,
  user_id uuid references public.profiles (id) on delete cascade,
  object text not null,
  name text not null,
  filters jsonb not null default '[]',
  columns text[] not null default '{}',
  sort jsonb,
  visibility text not null default 'private' check (visibility in ('private', 'workspace')),
  owner_id uuid references public.profiles (id) on delete cascade default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.mod_crm_reports (
  id uuid primary key default gen_random_uuid(),
  scope_id uuid not null references public.mod_crm_settings (scope_id) on delete cascade,
  org_id uuid references public.organizations (id) on delete cascade,
  user_id uuid references public.profiles (id) on delete cascade,
  name text not null,
  description text,
  object text not null,
  filters jsonb not null default '[]',
  group_by text[] not null default '{}',
  aggregate text not null default 'count' check (aggregate in ('count', 'sum', 'avg')),
  aggregate_field text,
  chart text not null default 'bar' check (chart in ('bar', 'donut', 'table', 'number')),
  date_field text,
  date_range text,
  visibility text not null default 'workspace' check (visibility in ('private', 'workspace')),
  pinned boolean not null default false,
  sort_order int not null default 0,
  is_standard boolean not null default false,
  owner_id uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.mod_crm_rules (
  id uuid primary key default gen_random_uuid(),
  scope_id uuid not null references public.mod_crm_settings (scope_id) on delete cascade,
  org_id uuid references public.organizations (id) on delete cascade,
  user_id uuid references public.profiles (id) on delete cascade,
  name text not null,
  object text not null,
  trigger text not null check (trigger in ('created', 'field_changed', 'task_overdue', 'form_submitted')),
  trigger_field text,
  trigger_value text,
  conditions jsonb not null default '[]',
  actions jsonb not null default '[]',
  is_active boolean not null default true,
  version int not null default 1,
  created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.mod_crm_rule_runs (
  id uuid primary key default gen_random_uuid(),
  scope_id uuid not null references public.mod_crm_settings (scope_id) on delete cascade,
  org_id uuid references public.organizations (id) on delete cascade,
  user_id uuid references public.profiles (id) on delete cascade,
  rule_id uuid references public.mod_crm_rules (id) on delete cascade,
  rule_version int,
  record_object text,
  record_id uuid,
  status text not null check (status in ('success', 'skipped', 'error')),
  error text,
  actions_done jsonb not null default '[]',
  depth int not null default 0,
  started_at timestamptz not null default now(),
  finished_at timestamptz
);
create index if not exists mod_crm_rule_runs_rule_idx on public.mod_crm_rule_runs (rule_id, started_at desc);

-- Change feed for rules and webhooks (processed by the CRM cron/route).
create table if not exists public.mod_crm_outbox (
  id bigint generated always as identity primary key,
  scope_id uuid not null references public.mod_crm_settings (scope_id) on delete cascade,
  org_id uuid references public.organizations (id) on delete cascade,
  user_id uuid references public.profiles (id) on delete cascade,
  object text not null,
  record_id uuid not null,
  op text not null check (op in ('insert', 'update', 'delete')),
  changed_fields text[] not null default '{}',
  depth int not null default 0,
  created_at timestamptz not null default now(),
  processed_at timestamptz,
  attempts int not null default 0,
  locked_until timestamptz
);
create index if not exists mod_crm_outbox_pending_idx on public.mod_crm_outbox (id) where processed_at is null;

create table if not exists public.mod_crm_webhooks (
  id uuid primary key default gen_random_uuid(),
  scope_id uuid not null references public.mod_crm_settings (scope_id) on delete cascade,
  org_id uuid references public.organizations (id) on delete cascade,
  user_id uuid references public.profiles (id) on delete cascade,
  url text not null check (url ~ '^https://'),
  secret text not null default encode(extensions.gen_random_bytes(24), 'hex'),
  events text[] not null default '{record.created,record.updated,record.deleted}',
  objects text[] not null default '{}',
  is_active boolean not null default true,
  created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);

create table if not exists public.mod_crm_webhook_deliveries (
  id uuid primary key default gen_random_uuid(),
  scope_id uuid not null references public.mod_crm_settings (scope_id) on delete cascade,
  org_id uuid references public.organizations (id) on delete cascade,
  user_id uuid references public.profiles (id) on delete cascade,
  webhook_id uuid not null references public.mod_crm_webhooks (id) on delete cascade,
  event text not null,
  payload jsonb not null,
  status text not null default 'pending' check (status in ('pending', 'delivered', 'failed')),
  response_code int,
  attempts int not null default 0,
  next_attempt_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  delivered_at timestamptz
);
create index if not exists mod_crm_webhook_deliveries_pending_idx
  on public.mod_crm_webhook_deliveries (next_attempt_at) where status = 'pending';

create table if not exists public.mod_crm_api_keys (
  id uuid primary key default gen_random_uuid(),
  scope_id uuid not null references public.mod_crm_settings (scope_id) on delete cascade,
  org_id uuid references public.organizations (id) on delete cascade,
  user_id uuid references public.profiles (id) on delete cascade,
  name text not null,
  prefix text not null,
  key_hash text not null unique,
  scopes jsonb not null default '{}',
  created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at timestamptz
);

create table if not exists public.mod_crm_audit_log (
  id uuid primary key default gen_random_uuid(),
  scope_id uuid not null references public.mod_crm_settings (scope_id) on delete cascade,
  org_id uuid references public.organizations (id) on delete cascade,
  user_id uuid references public.profiles (id) on delete cascade,
  actor_id uuid references public.profiles (id) on delete set null,
  action text not null,
  object text,
  record_id uuid,
  details jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index if not exists mod_crm_audit_log_created_idx on public.mod_crm_audit_log (scope_id, created_at desc);

create table if not exists public.mod_crm_import_jobs (
  id uuid primary key default gen_random_uuid(),
  scope_id uuid not null references public.mod_crm_settings (scope_id) on delete cascade,
  org_id uuid references public.organizations (id) on delete cascade,
  user_id uuid references public.profiles (id) on delete cascade,
  created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  format text not null check (format in ('salesforce', 'hubspot', 'dream')),
  kind text not null default 'object' check (kind in ('object', 'bundle')),
  status text not null default 'staged' check (status in ('staged', 'running', 'done', 'failed', 'cancelled')),
  options jsonb not null default '{}',
  totals jsonb not null default '{}',
  report jsonb not null default '{}',
  error text,
  created_at timestamptz not null default now(),
  started_at timestamptz,
  finished_at timestamptz
);

create table if not exists public.mod_crm_import_rows (
  id bigint generated always as identity primary key,
  job_id uuid not null references public.mod_crm_import_jobs (id) on delete cascade,
  scope_id uuid not null references public.mod_crm_settings (scope_id) on delete cascade,
  org_id uuid references public.organizations (id) on delete cascade,
  user_id uuid references public.profiles (id) on delete cascade,
  object text not null,
  seq int not null,
  data jsonb not null,
  status text not null default 'pending' check (status in ('pending', 'created', 'updated', 'skipped', 'error')),
  message text,
  record_id uuid
);
create index if not exists mod_crm_import_rows_job_idx on public.mod_crm_import_rows (job_id, status, seq);

create table if not exists public.mod_crm_job_runs (
  id uuid primary key default gen_random_uuid(),
  scope_id uuid references public.mod_crm_settings (scope_id) on delete cascade,
  org_id uuid references public.organizations (id) on delete cascade,
  user_id uuid references public.profiles (id) on delete cascade,
  job text not null,
  status text not null check (status in ('success', 'error')),
  details jsonb not null default '{}',
  started_at timestamptz not null default now(),
  finished_at timestamptz
);

create table if not exists public.mod_crm_sync_errors (
  id uuid primary key default gen_random_uuid(),
  source text not null,
  details text,
  created_at timestamptz not null default now()
);

-- Deleted people (privacy requests): sign-up sync and imports won't recreate them.
create table if not exists public.mod_crm_tombstones (
  scope_id uuid not null references public.mod_crm_settings (scope_id) on delete cascade,
  org_id uuid references public.organizations (id) on delete cascade,
  user_id uuid references public.profiles (id) on delete cascade,
  email text not null,
  created_at timestamptz not null default now(),
  primary key (scope_id, email)
);

-- Connector modules register themselves here for discovery in Settings.
create table if not exists public.mod_crm_connectors (
  slug text primary key,
  name text not null,
  description text,
  settings_href text,
  icon text,
  created_at timestamptz not null default now()
);

-- ============================================================================
-- Google mailbox/calendar sync
-- ============================================================================

create table if not exists public.mod_crm_sync_connections (
  id uuid primary key default gen_random_uuid(),
  scope_id uuid not null references public.mod_crm_settings (scope_id) on delete cascade,
  org_id uuid references public.organizations (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  provider text not null default 'google' check (provider in ('google', 'microsoft')),
  mode text not null default 'oauth' check (mode in ('oauth', 'delegated')),
  account_email text not null,
  scopes text[] not null default '{}',
  sync_email boolean not null default true,
  sync_calendar boolean not null default true,
  backfill_days int not null default 30 check (backfill_days between 0 and 365),
  status text not null default 'active' check (status in ('active', 'paused', 'error', 'revoked')),
  last_error text,
  gmail_history_id text,
  calendar_updated_min timestamptz,
  last_synced_at timestamptz,
  next_sync_at timestamptz not null default now(),
  locked_until timestamptz,
  created_at timestamptz not null default now(),
  unique (scope_id, user_id, provider)
);

create table if not exists public.mod_crm_sync_secrets (
  connection_id uuid primary key references public.mod_crm_sync_connections (id) on delete cascade,
  refresh_token_enc text,
  access_token_enc text,
  access_expires_at timestamptz,
  key_version int not null default 1,
  updated_at timestamptz not null default now()
);

create table if not exists public.mod_crm_sync_items (
  id uuid primary key default gen_random_uuid(),
  scope_id uuid not null references public.mod_crm_settings (scope_id) on delete cascade,
  org_id uuid references public.organizations (id) on delete cascade,
  user_id uuid references public.profiles (id) on delete cascade,
  provider text not null,
  kind text not null check (kind in ('email', 'event')),
  external_key text not null,
  connection_id uuid references public.mod_crm_sync_connections (id) on delete set null,
  email_id uuid,
  event_id uuid,
  external_etag text,
  updated_at timestamptz not null default now(),
  unique (scope_id, kind, external_key),
  foreign key (scope_id, email_id) references public.mod_crm_email_messages (scope_id, id) on delete cascade,
  foreign key (scope_id, event_id) references public.mod_crm_events (scope_id, id) on delete cascade
);

create table if not exists public.mod_crm_sync_runs (
  id uuid primary key default gen_random_uuid(),
  connection_id uuid not null references public.mod_crm_sync_connections (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  status text not null check (status in ('success', 'error')),
  counts jsonb not null default '{}',
  error text,
  started_at timestamptz not null default now(),
  finished_at timestamptz
);

-- ============================================================================
-- Indexes on record tables
-- ============================================================================

do $$
declare
  t text;
begin
  foreach t in array array['accounts', 'contacts', 'leads', 'opportunities', 'tasks', 'events', 'notes', 'email_messages'] loop
    execute format('create index if not exists mod_crm_%1$s_org_idx on public.mod_crm_%1$s (scope_id, created_at desc)', t);
    execute format('create index if not exists mod_crm_%1$s_owner_idx on public.mod_crm_%1$s (owner_id)', t);
    execute format('create unique index if not exists mod_crm_%1$s_sf_idx on public.mod_crm_%1$s (scope_id, sf_id) where sf_id is not null', t);
    execute format('create unique index if not exists mod_crm_%1$s_hs_idx on public.mod_crm_%1$s (scope_id, hs_object_id) where hs_object_id is not null', t);
  end loop;
end;
$$;

create unique index if not exists mod_crm_accounts_linked_org_idx
  on public.mod_crm_accounts (scope_id, linked_org_id) where linked_org_id is not null;
create unique index if not exists mod_crm_contacts_linked_user_idx
  on public.mod_crm_contacts (scope_id, linked_user_id) where linked_user_id is not null;
create index if not exists mod_crm_contacts_email_idx on public.mod_crm_contacts (lower(email));
create index if not exists mod_crm_leads_email_idx on public.mod_crm_leads (lower(email));
create index if not exists mod_crm_contacts_account_idx on public.mod_crm_contacts (account_id);
create index if not exists mod_crm_opportunities_account_idx on public.mod_crm_opportunities (account_id);
create index if not exists mod_crm_opportunities_stage_idx on public.mod_crm_opportunities (scope_id, stage_name) where deleted_at is null;
create index if not exists mod_crm_opportunities_close_idx on public.mod_crm_opportunities (scope_id, close_date);
create index if not exists mod_crm_leads_status_idx on public.mod_crm_leads (scope_id, status) where deleted_at is null;
create index if not exists mod_crm_tasks_due_idx on public.mod_crm_tasks (owner_id, activity_date) where not is_closed and deleted_at is null;
create index if not exists mod_crm_events_start_idx on public.mod_crm_events (scope_id, start_date_time);
create index if not exists mod_crm_accounts_hs_domain_idx on public.mod_crm_accounts (scope_id, hs_domain);
create index if not exists mod_crm_accounts_name_trgm on public.mod_crm_accounts using gin (name extensions.gin_trgm_ops);
create index if not exists mod_crm_contacts_name_trgm on public.mod_crm_contacts using gin (name extensions.gin_trgm_ops);
create index if not exists mod_crm_contacts_email_trgm on public.mod_crm_contacts using gin (email extensions.gin_trgm_ops);
create index if not exists mod_crm_leads_name_trgm on public.mod_crm_leads using gin (name extensions.gin_trgm_ops);
create index if not exists mod_crm_leads_company_trgm on public.mod_crm_leads using gin (company extensions.gin_trgm_ops);
create index if not exists mod_crm_opportunities_name_trgm on public.mod_crm_opportunities using gin (name extensions.gin_trgm_ops);

-- ============================================================================
-- Scope plumbing: org_id/user_id from the settings row, org_id indexes
-- ============================================================================

drop trigger if exists mod_crm_pipelines_0_scope on public.mod_crm_pipelines;
create trigger mod_crm_pipelines_0_scope
  before insert or update on public.mod_crm_pipelines
  for each row execute function public.mod_crm_fill_scope();
drop trigger if exists mod_crm_picklist_values_0_scope on public.mod_crm_picklist_values;
create trigger mod_crm_picklist_values_0_scope
  before insert or update on public.mod_crm_picklist_values
  for each row execute function public.mod_crm_fill_scope();
drop trigger if exists mod_crm_field_definitions_0_scope on public.mod_crm_field_definitions;
create trigger mod_crm_field_definitions_0_scope
  before insert or update on public.mod_crm_field_definitions
  for each row execute function public.mod_crm_fill_scope();
drop trigger if exists mod_crm_accounts_0_scope on public.mod_crm_accounts;
create trigger mod_crm_accounts_0_scope
  before insert or update on public.mod_crm_accounts
  for each row execute function public.mod_crm_fill_scope();
drop trigger if exists mod_crm_contacts_0_scope on public.mod_crm_contacts;
create trigger mod_crm_contacts_0_scope
  before insert or update on public.mod_crm_contacts
  for each row execute function public.mod_crm_fill_scope();
drop trigger if exists mod_crm_leads_0_scope on public.mod_crm_leads;
create trigger mod_crm_leads_0_scope
  before insert or update on public.mod_crm_leads
  for each row execute function public.mod_crm_fill_scope();
drop trigger if exists mod_crm_opportunities_0_scope on public.mod_crm_opportunities;
create trigger mod_crm_opportunities_0_scope
  before insert or update on public.mod_crm_opportunities
  for each row execute function public.mod_crm_fill_scope();
drop trigger if exists mod_crm_tasks_0_scope on public.mod_crm_tasks;
create trigger mod_crm_tasks_0_scope
  before insert or update on public.mod_crm_tasks
  for each row execute function public.mod_crm_fill_scope();
drop trigger if exists mod_crm_events_0_scope on public.mod_crm_events;
create trigger mod_crm_events_0_scope
  before insert or update on public.mod_crm_events
  for each row execute function public.mod_crm_fill_scope();
drop trigger if exists mod_crm_notes_0_scope on public.mod_crm_notes;
create trigger mod_crm_notes_0_scope
  before insert or update on public.mod_crm_notes
  for each row execute function public.mod_crm_fill_scope();
drop trigger if exists mod_crm_email_messages_0_scope on public.mod_crm_email_messages;
create trigger mod_crm_email_messages_0_scope
  before insert or update on public.mod_crm_email_messages
  for each row execute function public.mod_crm_fill_scope();
drop trigger if exists mod_crm_activity_relations_0_scope on public.mod_crm_activity_relations;
create trigger mod_crm_activity_relations_0_scope
  before insert or update on public.mod_crm_activity_relations
  for each row execute function public.mod_crm_fill_scope();
drop trigger if exists mod_crm_associations_0_scope on public.mod_crm_associations;
create trigger mod_crm_associations_0_scope
  before insert or update on public.mod_crm_associations
  for each row execute function public.mod_crm_fill_scope();
drop trigger if exists mod_crm_activity_events_0_scope on public.mod_crm_activity_events;
create trigger mod_crm_activity_events_0_scope
  before insert or update on public.mod_crm_activity_events
  for each row execute function public.mod_crm_fill_scope();
drop trigger if exists mod_crm_field_history_0_scope on public.mod_crm_field_history;
create trigger mod_crm_field_history_0_scope
  before insert or update on public.mod_crm_field_history
  for each row execute function public.mod_crm_fill_scope();
drop trigger if exists mod_crm_list_views_0_scope on public.mod_crm_list_views;
create trigger mod_crm_list_views_0_scope
  before insert or update on public.mod_crm_list_views
  for each row execute function public.mod_crm_fill_scope();
drop trigger if exists mod_crm_reports_0_scope on public.mod_crm_reports;
create trigger mod_crm_reports_0_scope
  before insert or update on public.mod_crm_reports
  for each row execute function public.mod_crm_fill_scope();
drop trigger if exists mod_crm_rules_0_scope on public.mod_crm_rules;
create trigger mod_crm_rules_0_scope
  before insert or update on public.mod_crm_rules
  for each row execute function public.mod_crm_fill_scope();
drop trigger if exists mod_crm_rule_runs_0_scope on public.mod_crm_rule_runs;
create trigger mod_crm_rule_runs_0_scope
  before insert or update on public.mod_crm_rule_runs
  for each row execute function public.mod_crm_fill_scope();
drop trigger if exists mod_crm_outbox_0_scope on public.mod_crm_outbox;
create trigger mod_crm_outbox_0_scope
  before insert or update on public.mod_crm_outbox
  for each row execute function public.mod_crm_fill_scope();
drop trigger if exists mod_crm_webhooks_0_scope on public.mod_crm_webhooks;
create trigger mod_crm_webhooks_0_scope
  before insert or update on public.mod_crm_webhooks
  for each row execute function public.mod_crm_fill_scope();
drop trigger if exists mod_crm_webhook_deliveries_0_scope on public.mod_crm_webhook_deliveries;
create trigger mod_crm_webhook_deliveries_0_scope
  before insert or update on public.mod_crm_webhook_deliveries
  for each row execute function public.mod_crm_fill_scope();
drop trigger if exists mod_crm_api_keys_0_scope on public.mod_crm_api_keys;
create trigger mod_crm_api_keys_0_scope
  before insert or update on public.mod_crm_api_keys
  for each row execute function public.mod_crm_fill_scope();
drop trigger if exists mod_crm_audit_log_0_scope on public.mod_crm_audit_log;
create trigger mod_crm_audit_log_0_scope
  before insert or update on public.mod_crm_audit_log
  for each row execute function public.mod_crm_fill_scope();
drop trigger if exists mod_crm_import_jobs_0_scope on public.mod_crm_import_jobs;
create trigger mod_crm_import_jobs_0_scope
  before insert or update on public.mod_crm_import_jobs
  for each row execute function public.mod_crm_fill_scope();
drop trigger if exists mod_crm_import_rows_0_scope on public.mod_crm_import_rows;
create trigger mod_crm_import_rows_0_scope
  before insert or update on public.mod_crm_import_rows
  for each row execute function public.mod_crm_fill_scope();
drop trigger if exists mod_crm_job_runs_0_scope on public.mod_crm_job_runs;
create trigger mod_crm_job_runs_0_scope
  before insert or update on public.mod_crm_job_runs
  for each row execute function public.mod_crm_fill_scope();
drop trigger if exists mod_crm_tombstones_0_scope on public.mod_crm_tombstones;
create trigger mod_crm_tombstones_0_scope
  before insert or update on public.mod_crm_tombstones
  for each row execute function public.mod_crm_fill_scope();
drop trigger if exists mod_crm_sync_items_0_scope on public.mod_crm_sync_items;
create trigger mod_crm_sync_items_0_scope
  before insert or update on public.mod_crm_sync_items
  for each row execute function public.mod_crm_fill_scope();
drop trigger if exists mod_crm_member_roles_0_scope on public.mod_crm_member_roles;
create trigger mod_crm_member_roles_0_scope
  before insert or update on public.mod_crm_member_roles
  for each row execute function public.mod_crm_fill_scope('keep_user');
drop trigger if exists mod_crm_recent_items_0_scope on public.mod_crm_recent_items;
create trigger mod_crm_recent_items_0_scope
  before insert or update on public.mod_crm_recent_items
  for each row execute function public.mod_crm_fill_scope('keep_user');
drop trigger if exists mod_crm_sync_connections_0_scope on public.mod_crm_sync_connections;
create trigger mod_crm_sync_connections_0_scope
  before insert or update on public.mod_crm_sync_connections
  for each row execute function public.mod_crm_fill_scope('keep_user');

create index if not exists mod_crm_pipelines_org_id_idx on public.mod_crm_pipelines (org_id);
create index if not exists mod_crm_pipelines_user_id_idx on public.mod_crm_pipelines (user_id);
create index if not exists mod_crm_picklist_values_org_id_idx on public.mod_crm_picklist_values (org_id);
create index if not exists mod_crm_picklist_values_user_id_idx on public.mod_crm_picklist_values (user_id);
create index if not exists mod_crm_field_definitions_org_id_idx on public.mod_crm_field_definitions (org_id);
create index if not exists mod_crm_field_definitions_user_id_idx on public.mod_crm_field_definitions (user_id);
create index if not exists mod_crm_accounts_org_id_idx on public.mod_crm_accounts (org_id);
create index if not exists mod_crm_accounts_user_id_idx on public.mod_crm_accounts (user_id);
create index if not exists mod_crm_contacts_org_id_idx on public.mod_crm_contacts (org_id);
create index if not exists mod_crm_contacts_user_id_idx on public.mod_crm_contacts (user_id);
create index if not exists mod_crm_leads_org_id_idx on public.mod_crm_leads (org_id);
create index if not exists mod_crm_leads_user_id_idx on public.mod_crm_leads (user_id);
create index if not exists mod_crm_opportunities_org_id_idx on public.mod_crm_opportunities (org_id);
create index if not exists mod_crm_opportunities_user_id_idx on public.mod_crm_opportunities (user_id);
create index if not exists mod_crm_tasks_org_id_idx on public.mod_crm_tasks (org_id);
create index if not exists mod_crm_tasks_user_id_idx on public.mod_crm_tasks (user_id);
create index if not exists mod_crm_events_org_id_idx on public.mod_crm_events (org_id);
create index if not exists mod_crm_events_user_id_idx on public.mod_crm_events (user_id);
create index if not exists mod_crm_notes_org_id_idx on public.mod_crm_notes (org_id);
create index if not exists mod_crm_notes_user_id_idx on public.mod_crm_notes (user_id);
create index if not exists mod_crm_email_messages_org_id_idx on public.mod_crm_email_messages (org_id);
create index if not exists mod_crm_email_messages_user_id_idx on public.mod_crm_email_messages (user_id);
create index if not exists mod_crm_activity_relations_org_id_idx on public.mod_crm_activity_relations (org_id);
create index if not exists mod_crm_activity_relations_user_id_idx on public.mod_crm_activity_relations (user_id);
create index if not exists mod_crm_associations_org_id_idx on public.mod_crm_associations (org_id);
create index if not exists mod_crm_associations_user_id_idx on public.mod_crm_associations (user_id);
create index if not exists mod_crm_activity_events_org_id_idx on public.mod_crm_activity_events (org_id);
create index if not exists mod_crm_activity_events_user_id_idx on public.mod_crm_activity_events (user_id);
create index if not exists mod_crm_field_history_org_id_idx on public.mod_crm_field_history (org_id);
create index if not exists mod_crm_field_history_user_id_idx on public.mod_crm_field_history (user_id);
create index if not exists mod_crm_list_views_org_id_idx on public.mod_crm_list_views (org_id);
create index if not exists mod_crm_list_views_user_id_idx on public.mod_crm_list_views (user_id);
create index if not exists mod_crm_reports_org_id_idx on public.mod_crm_reports (org_id);
create index if not exists mod_crm_reports_user_id_idx on public.mod_crm_reports (user_id);
create index if not exists mod_crm_rules_org_id_idx on public.mod_crm_rules (org_id);
create index if not exists mod_crm_rules_user_id_idx on public.mod_crm_rules (user_id);
create index if not exists mod_crm_rule_runs_org_id_idx on public.mod_crm_rule_runs (org_id);
create index if not exists mod_crm_rule_runs_user_id_idx on public.mod_crm_rule_runs (user_id);
create index if not exists mod_crm_outbox_org_id_idx on public.mod_crm_outbox (org_id);
create index if not exists mod_crm_outbox_user_id_idx on public.mod_crm_outbox (user_id);
create index if not exists mod_crm_webhooks_org_id_idx on public.mod_crm_webhooks (org_id);
create index if not exists mod_crm_webhooks_user_id_idx on public.mod_crm_webhooks (user_id);
create index if not exists mod_crm_webhook_deliveries_org_id_idx on public.mod_crm_webhook_deliveries (org_id);
create index if not exists mod_crm_webhook_deliveries_user_id_idx on public.mod_crm_webhook_deliveries (user_id);
create index if not exists mod_crm_api_keys_org_id_idx on public.mod_crm_api_keys (org_id);
create index if not exists mod_crm_api_keys_user_id_idx on public.mod_crm_api_keys (user_id);
create index if not exists mod_crm_audit_log_org_id_idx on public.mod_crm_audit_log (org_id);
create index if not exists mod_crm_audit_log_user_id_idx on public.mod_crm_audit_log (user_id);
create index if not exists mod_crm_import_jobs_org_id_idx on public.mod_crm_import_jobs (org_id);
create index if not exists mod_crm_import_jobs_user_id_idx on public.mod_crm_import_jobs (user_id);
create index if not exists mod_crm_import_rows_org_id_idx on public.mod_crm_import_rows (org_id);
create index if not exists mod_crm_import_rows_user_id_idx on public.mod_crm_import_rows (user_id);
create index if not exists mod_crm_job_runs_org_id_idx on public.mod_crm_job_runs (org_id);
create index if not exists mod_crm_job_runs_user_id_idx on public.mod_crm_job_runs (user_id);
create index if not exists mod_crm_tombstones_org_id_idx on public.mod_crm_tombstones (org_id);
create index if not exists mod_crm_tombstones_user_id_idx on public.mod_crm_tombstones (user_id);
create index if not exists mod_crm_sync_items_org_id_idx on public.mod_crm_sync_items (org_id);
create index if not exists mod_crm_sync_items_user_id_idx on public.mod_crm_sync_items (user_id);
create index if not exists mod_crm_member_roles_org_id_idx on public.mod_crm_member_roles (org_id);
create index if not exists mod_crm_recent_items_org_id_idx on public.mod_crm_recent_items (org_id);
create index if not exists mod_crm_sync_connections_org_id_idx on public.mod_crm_sync_connections (org_id);

-- ============================================================================
-- Row-level security
--   member: (org_id is null and user_id = auth.uid()) or is_org_member(org_id)
--   admin:  (org_id is null and user_id = auth.uid()) or is_org_admin(org_id)
-- CRM roles and visibility are RESTRICTIVE policies on top.
-- ============================================================================

alter table public.mod_crm_settings enable row level security;
create policy "mod_crm_settings: members read" on public.mod_crm_settings
  for select to authenticated using (
    (org_id is null and user_id = (select auth.uid())) or public.is_org_member(org_id));
create policy "mod_crm_settings: admins update" on public.mod_crm_settings
  for update to authenticated
  using ((org_id is null and user_id = (select auth.uid())) or public.is_org_admin(org_id))
  with check ((org_id is null and user_id = (select auth.uid())) or public.is_org_admin(org_id));

alter table public.mod_crm_member_roles enable row level security;
create policy "mod_crm_member_roles: members read" on public.mod_crm_member_roles
  for select to authenticated using (
    (org_id is null and user_id = (select auth.uid())) or public.is_org_member(org_id));
create policy "mod_crm_member_roles: admins write" on public.mod_crm_member_roles
  for all to authenticated
  using ((org_id is null and user_id = (select auth.uid())) or public.is_org_admin(org_id))
  with check ((org_id is null and user_id = (select auth.uid())) or public.is_org_admin(org_id));

-- RLS on every table (explicit statements; policies follow).
alter table public.mod_crm_accounts enable row level security;
alter table public.mod_crm_contacts enable row level security;
alter table public.mod_crm_leads enable row level security;
alter table public.mod_crm_opportunities enable row level security;
alter table public.mod_crm_tasks enable row level security;
alter table public.mod_crm_events enable row level security;
alter table public.mod_crm_notes enable row level security;
alter table public.mod_crm_pipelines enable row level security;
alter table public.mod_crm_picklist_values enable row level security;
alter table public.mod_crm_field_definitions enable row level security;
alter table public.mod_crm_rules enable row level security;
alter table public.mod_crm_webhooks enable row level security;
alter table public.mod_crm_api_keys enable row level security;
alter table public.mod_crm_email_messages enable row level security;
alter table public.mod_crm_activity_relations enable row level security;
alter table public.mod_crm_associations enable row level security;
alter table public.mod_crm_activity_events enable row level security;
alter table public.mod_crm_field_history enable row level security;
alter table public.mod_crm_rule_runs enable row level security;
alter table public.mod_crm_webhook_deliveries enable row level security;
alter table public.mod_crm_sync_items enable row level security;
alter table public.mod_crm_audit_log enable row level security;
alter table public.mod_crm_job_runs enable row level security;
alter table public.mod_crm_tombstones enable row level security;
alter table public.mod_crm_outbox enable row level security;
alter table public.mod_crm_list_views enable row level security;
alter table public.mod_crm_reports enable row level security;
alter table public.mod_crm_recent_items enable row level security;
alter table public.mod_crm_import_jobs enable row level security;
alter table public.mod_crm_import_rows enable row level security;
alter table public.mod_crm_connectors enable row level security;
alter table public.mod_crm_sync_connections enable row level security;
alter table public.mod_crm_sync_secrets enable row level security;
alter table public.mod_crm_sync_runs enable row level security;
alter table public.mod_crm_sync_errors enable row level security;

-- Configuration: members read, admins write.
do $$
declare
  t text;
begin
  foreach t in array array['pipelines', 'picklist_values', 'field_definitions', 'rules'] loop
    execute format($p$create policy "mod_crm_%1$s: members read" on public.mod_crm_%1$s
      for select to authenticated using (
        (org_id is null and user_id = (select auth.uid())) or public.is_org_member(org_id))$p$, t);
    execute format($p$create policy "mod_crm_%1$s: admins write" on public.mod_crm_%1$s
      for all to authenticated
      using ((org_id is null and user_id = (select auth.uid())) or public.is_org_admin(org_id))
      with check ((org_id is null and user_id = (select auth.uid())) or public.is_org_admin(org_id))$p$, t);
  end loop;
  -- Webhook secrets and API key hashes are admin-only even to read; audit,
  -- job and change-feed tables likewise.
  foreach t in array array['webhooks', 'api_keys'] loop
    execute format($p$create policy "mod_crm_%1$s: admins" on public.mod_crm_%1$s
      for all to authenticated
      using ((org_id is null and user_id = (select auth.uid())) or public.is_org_admin(org_id))
      with check ((org_id is null and user_id = (select auth.uid())) or public.is_org_admin(org_id))$p$, t);
  end loop;
  foreach t in array array['audit_log', 'job_runs', 'tombstones', 'outbox'] loop
    execute format($p$create policy "mod_crm_%1$s: admins read" on public.mod_crm_%1$s
      for select to authenticated using (
        (org_id is null and user_id = (select auth.uid())) or public.is_org_admin(org_id))$p$, t);
  end loop;
  -- System-written, member-readable.
  foreach t in array array['activity_events', 'field_history', 'rule_runs', 'webhook_deliveries', 'sync_items'] loop
    execute format($p$create policy "mod_crm_%1$s: members read" on public.mod_crm_%1$s
      for select to authenticated using (
        (org_id is null and user_id = (select auth.uid())) or public.is_org_member(org_id))$p$, t);
  end loop;
end;
$$;

-- Records and link tables: members of the scope (permissive), then the CRM
-- role + visibility (restrictive). Soft-deleted rows (the Recycle Bin) are
-- visible to their owner and to admins/managers.
do $$
declare
  t text;
  obj text;
begin
  foreach t in array array['accounts', 'contacts', 'leads', 'opportunities', 'tasks', 'events', 'notes',
                           'activity_relations', 'associations'] loop
    execute format($p$create policy "mod_crm_%1$s: members" on public.mod_crm_%1$s
      for all to authenticated
      using ((org_id is null and user_id = (select auth.uid())) or public.is_org_member(org_id))
      with check ((org_id is null and user_id = (select auth.uid())) or public.is_org_member(org_id))$p$, t);
  end loop;
  foreach t in array array['accounts', 'contacts', 'leads', 'opportunities', 'tasks', 'events', 'notes'] loop
    obj := case t
      when 'accounts' then 'account' when 'contacts' then 'contact' when 'leads' then 'lead'
      when 'opportunities' then 'opportunity' when 'tasks' then 'task' when 'events' then 'event'
      else 'note' end;
    execute format($p$create policy "mod_crm_%1$s: role read" on public.mod_crm_%1$s
      as restrictive for select to authenticated using (
        public.mod_crm_can(scope_id, %2$L, 'read', owner_id)
        and (deleted_at is null or owner_id = (select auth.uid())
             or public.mod_crm_role(scope_id) in ('admin', 'manager')))$p$, t, obj);
    execute format($p$create policy "mod_crm_%1$s: role create" on public.mod_crm_%1$s
      as restrictive for insert to authenticated with check (public.mod_crm_can(scope_id, %2$L, 'create', owner_id))$p$, t, obj);
    execute format($p$create policy "mod_crm_%1$s: role write" on public.mod_crm_%1$s
      as restrictive for update to authenticated using (public.mod_crm_can(scope_id, %2$L, 'write', owner_id))
      with check (public.mod_crm_can(scope_id, %2$L, 'write', owner_id))$p$, t, obj);
    execute format($p$create policy "mod_crm_%1$s: role delete" on public.mod_crm_%1$s
      as restrictive for delete to authenticated using (public.mod_crm_can(scope_id, %2$L, 'delete', owner_id))$p$, t, obj);
  end loop;
  foreach t in array array['activity_relations', 'associations'] loop
    execute format($p$create policy "mod_crm_%1$s: role insert" on public.mod_crm_%1$s
      as restrictive for insert to authenticated
      with check (public.mod_crm_role(scope_id) in ('admin', 'manager', 'rep'))$p$, t);
    execute format($p$create policy "mod_crm_%1$s: role update" on public.mod_crm_%1$s
      as restrictive for update to authenticated
      using (public.mod_crm_role(scope_id) in ('admin', 'manager', 'rep'))$p$, t);
    execute format($p$create policy "mod_crm_%1$s: role delete" on public.mod_crm_%1$s
      as restrictive for delete to authenticated
      using (public.mod_crm_role(scope_id) in ('admin', 'manager', 'rep'))$p$, t);
  end loop;
end;
$$;

-- Private opportunities and events: only the owner and admins/managers.
create policy "mod_crm_opportunities: private" on public.mod_crm_opportunities
  as restrictive for select to authenticated using (
    not is_private or owner_id = (select auth.uid())
    or public.mod_crm_role(scope_id) in ('admin', 'manager'));
create policy "mod_crm_events: private" on public.mod_crm_events
  as restrictive for select to authenticated using (
    not is_private or owner_id = (select auth.uid())
    or public.mod_crm_role(scope_id) in ('admin', 'manager'));

-- Email messages are written by the system (sync, auth events, imports):
-- members read; nobody writes from a client except deletes by admins.
create policy "mod_crm_email_messages: members read" on public.mod_crm_email_messages
  for select to authenticated using (
    deleted_at is null
    and ((org_id is null and user_id = (select auth.uid())) or public.is_org_member(org_id)));
create policy "mod_crm_email_messages: admins delete" on public.mod_crm_email_messages
  for delete to authenticated using (
    (org_id is null and user_id = (select auth.uid())) or public.is_org_admin(org_id));

create policy "mod_crm_list_views: read" on public.mod_crm_list_views
  for select to authenticated using (
    ((org_id is null and user_id = (select auth.uid())) or public.is_org_member(org_id))
    and (visibility = 'workspace' or owner_id = (select auth.uid())));
create policy "mod_crm_list_views: own write" on public.mod_crm_list_views
  for all to authenticated
  using (
    ((org_id is null and user_id = (select auth.uid())) or public.is_org_member(org_id))
    and (owner_id = (select auth.uid()) or public.is_org_admin(org_id)))
  with check (
    ((org_id is null and user_id = (select auth.uid())) or public.is_org_member(org_id))
    and (owner_id = (select auth.uid()) or public.is_org_admin(org_id)));

create policy "mod_crm_reports: read" on public.mod_crm_reports
  for select to authenticated using (
    ((org_id is null and user_id = (select auth.uid())) or public.is_org_member(org_id))
    and (visibility = 'workspace' or owner_id = (select auth.uid())));
create policy "mod_crm_reports: write" on public.mod_crm_reports
  for all to authenticated
  using (
    ((org_id is null and user_id = (select auth.uid())) or public.is_org_member(org_id))
    and (owner_id = (select auth.uid()) or public.mod_crm_role(scope_id) in ('admin', 'manager')))
  with check (
    ((org_id is null and user_id = (select auth.uid())) or public.is_org_member(org_id))
    and public.mod_crm_role(scope_id) in ('admin', 'manager', 'rep'));

create policy "mod_crm_recent_items: own" on public.mod_crm_recent_items
  for all to authenticated
  using (user_id = (select auth.uid())
         and ((org_id is null and user_id = (select auth.uid())) or public.is_org_member(org_id)))
  with check (user_id = (select auth.uid())
              and ((org_id is null and user_id = (select auth.uid())) or public.is_org_member(org_id)));

create policy "mod_crm_import_jobs: read" on public.mod_crm_import_jobs
  for select to authenticated using (
    ((org_id is null and user_id = (select auth.uid())) or public.is_org_member(org_id))
    and (created_by = (select auth.uid()) or public.is_org_admin(org_id)));
create policy "mod_crm_import_rows: read" on public.mod_crm_import_rows
  for select to authenticated using (exists (
    select 1 from public.mod_crm_import_jobs j where j.id = job_id
      and ((j.org_id is null and j.user_id = (select auth.uid())) or public.is_org_member(j.org_id))
      and (j.created_by = (select auth.uid()) or public.is_org_admin(j.org_id))));

create policy "mod_crm_connectors: read" on public.mod_crm_connectors
  for select to authenticated using (true);

-- Google sync: a member sees their own connection; tokens are service-only.
create policy "mod_crm_sync_connections: own read" on public.mod_crm_sync_connections
  for select to authenticated using (
    ((org_id is null and user_id = (select auth.uid())) or public.is_org_member(org_id))
    and (user_id = (select auth.uid()) or public.is_org_admin(org_id)));
create policy "mod_crm_sync_runs: own read" on public.mod_crm_sync_runs
  for select to authenticated using (user_id = (select auth.uid()));

-- Anonymous sessions never touch CRM data.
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
    'sync_connections', 'sync_items', 'sync_runs'
  ] loop
    execute format($p$create policy "mod_crm_%1$s: no anon" on public.mod_crm_%1$s
      as restrictive for all to authenticated
      using (coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false)
      with check (coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false)$p$, t);
  end loop;
end;
$$;
