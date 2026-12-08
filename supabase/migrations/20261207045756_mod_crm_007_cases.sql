-- Dream CRM 1.2 · upgrade step U1: Cases + Case Comments (docs/FIELDS.md §9),
-- case email, notifications through the notifications 1.1 contract, and the
-- sibling-module contracts (docs/CONNECTORS.md):
--   * mod_crm_customer_identity() — a product user's Contact/Accounts in the
--     company CRM, for customer-facing modules (the client portal);
--   * mod_crm_record_links — buttons sibling modules add to record pages.
-- Additive and idempotent: tables `if not exists`, constraints and policies
-- dropped then created, functions `create or replace`.

-- ============================================================================
-- Case numbers: a per-CRM counter (00001000, 00001001, …)
-- ============================================================================

alter table public.mod_crm_settings
  add column if not exists next_case_number bigint not null default 1000;

-- ============================================================================
-- Case — `Case` → mod_crm_cases
-- ============================================================================

create table if not exists public.mod_crm_cases (
  id uuid primary key default gen_random_uuid(),
  scope_id uuid not null references public.mod_crm_settings (scope_id) on delete cascade,
  org_id uuid references public.organizations (id) on delete cascade,
  user_id uuid references public.profiles (id) on delete cascade,
  owner_id uuid references public.profiles (id) on delete set null default auth.uid(),
  case_number text not null default '',
  status text not null default 'New',
  priority text,
  origin text,
  type text,
  reason text,
  contact_id uuid,
  account_id uuid,
  parent_id uuid,
  subject text check (subject is null or char_length(subject) <= 255),
  description text check (description is null or char_length(description) <= 32000),
  is_escalated boolean not null default false,
  supplied_name text,
  supplied_email text,
  supplied_phone text,
  supplied_company text,
  is_closed boolean not null default false,
  closed_date timestamptz,
  is_closed_on_create boolean not null default false,
  -- Dream: labels, as in GitHub/Linear issues (values from the picklist).
  labels text[] not null default '{}',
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
  hs_pipeline_stage text,
  foreign key (scope_id, contact_id) references public.mod_crm_contacts (scope_id, id) on delete set null (contact_id),
  foreign key (scope_id, account_id) references public.mod_crm_accounts (scope_id, id) on delete set null (account_id),
  unique (scope_id, id)
);

alter table public.mod_crm_cases
  drop constraint if exists mod_crm_cases_parent_fk;
alter table public.mod_crm_cases
  add constraint mod_crm_cases_parent_fk
  foreign key (scope_id, parent_id) references public.mod_crm_cases (scope_id, id) on delete set null (parent_id);
alter table public.mod_crm_cases
  drop constraint if exists mod_crm_cases_not_own_parent;
alter table public.mod_crm_cases
  add constraint mod_crm_cases_not_own_parent check (parent_id is null or parent_id <> id);

create unique index if not exists mod_crm_cases_number_idx
  on public.mod_crm_cases (scope_id, case_number);
create index if not exists mod_crm_cases_org_idx on public.mod_crm_cases (scope_id, created_at desc);
create index if not exists mod_crm_cases_owner_idx on public.mod_crm_cases (owner_id);
create index if not exists mod_crm_cases_status_idx on public.mod_crm_cases (scope_id, status) where deleted_at is null;
create index if not exists mod_crm_cases_contact_idx on public.mod_crm_cases (contact_id);
create index if not exists mod_crm_cases_account_idx on public.mod_crm_cases (account_id);
create index if not exists mod_crm_cases_org_id_idx on public.mod_crm_cases (org_id);
create index if not exists mod_crm_cases_user_id_idx on public.mod_crm_cases (user_id);
create unique index if not exists mod_crm_cases_sf_idx on public.mod_crm_cases (scope_id, sf_id) where sf_id is not null;
create unique index if not exists mod_crm_cases_hs_idx on public.mod_crm_cases (scope_id, hs_object_id) where hs_object_id is not null;
create index if not exists mod_crm_cases_subject_trgm on public.mod_crm_cases using gin (subject extensions.gin_trgm_ops);

-- ============================================================================
-- Case Comment — `CaseComment` → mod_crm_case_comments
-- ============================================================================

create table if not exists public.mod_crm_case_comments (
  id uuid primary key default gen_random_uuid(),
  scope_id uuid not null references public.mod_crm_settings (scope_id) on delete cascade,
  org_id uuid references public.organizations (id) on delete cascade,
  user_id uuid references public.profiles (id) on delete cascade,
  case_id uuid not null,
  comment_body text not null check (char_length(comment_body) between 1 and 4000),
  -- Salesforce IsPublished: true means the customer may see it.
  is_published boolean not null default false,
  -- Dream: where the comment came from. Only system code (a customer-facing
  -- module, email intake, a sync) sets anything but 'crm'.
  origin text not null default 'crm' check (origin in ('crm', 'portal', 'email', 'sync', 'api')),
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id) on delete set null,
  deleted_at timestamptz,
  sf_id text,
  hs_object_id text,
  foreign key (scope_id, case_id) references public.mod_crm_cases (scope_id, id) on delete cascade,
  unique (scope_id, id)
);
create index if not exists mod_crm_case_comments_case_idx
  on public.mod_crm_case_comments (case_id, created_at);
create index if not exists mod_crm_case_comments_org_id_idx on public.mod_crm_case_comments (org_id);
create index if not exists mod_crm_case_comments_user_id_idx on public.mod_crm_case_comments (user_id);
create index if not exists mod_crm_case_comments_created_by_idx on public.mod_crm_case_comments (created_by);

-- ============================================================================
-- Case email (EmailMessage.ParentId) and system timeline items on cases
-- ============================================================================

alter table public.mod_crm_email_messages
  add column if not exists case_id uuid,
  add column if not exists headers text,
  add column if not exists reply_to_email_message_id uuid;
alter table public.mod_crm_email_messages
  drop constraint if exists mod_crm_email_messages_case_fk;
alter table public.mod_crm_email_messages
  add constraint mod_crm_email_messages_case_fk
  foreign key (scope_id, case_id) references public.mod_crm_cases (scope_id, id) on delete cascade;
alter table public.mod_crm_email_messages
  drop constraint if exists mod_crm_email_messages_source_check;
alter table public.mod_crm_email_messages
  add constraint mod_crm_email_messages_source_check
  check (source in ('auth', 'gmail', 'import', 'portal', 'inbound'));
create index if not exists mod_crm_email_messages_case_idx
  on public.mod_crm_email_messages (case_id, message_date);
create index if not exists mod_crm_email_messages_identifier_idx
  on public.mod_crm_email_messages (scope_id, message_identifier) where message_identifier is not null;

alter table public.mod_crm_activity_events
  add column if not exists case_id uuid;
alter table public.mod_crm_activity_events
  drop constraint if exists mod_crm_activity_events_case_fk;
alter table public.mod_crm_activity_events
  add constraint mod_crm_activity_events_case_fk
  foreign key (scope_id, case_id) references public.mod_crm_cases (scope_id, id) on delete cascade;
create index if not exists mod_crm_activity_events_case_idx
  on public.mod_crm_activity_events (case_id, occurred_at desc);

-- ============================================================================
-- Object plumbing
-- ============================================================================

create or replace function public.mod_crm_table_for(_object text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case _object
    when 'account' then 'mod_crm_accounts'
    when 'contact' then 'mod_crm_contacts'
    when 'lead' then 'mod_crm_leads'
    when 'opportunity' then 'mod_crm_opportunities'
    when 'task' then 'mod_crm_tasks'
    when 'event' then 'mod_crm_events'
    when 'note' then 'mod_crm_notes'
    when 'email' then 'mod_crm_email_messages'
    when 'case' then 'mod_crm_cases'
    when 'case_comment' then 'mod_crm_case_comments'
  end;
$$;

-- ============================================================================
-- Case logic: number, derived closed fields, account from the contact
-- ============================================================================

create or replace function public.mod_crm_case_logic()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  n bigint;
  closed boolean;
begin
  if tg_op = 'INSERT' then
    update public.mod_crm_settings
       set next_case_number = next_case_number + 1
     where scope_id = new.scope_id
    returning next_case_number - 1 into n;
    new.case_number := lpad(n::text, 8, '0');
  else
    new.case_number := old.case_number;
  end if;

  if new.status is null or btrim(new.status) = '' then
    select p.value into new.status from public.mod_crm_picklist_values p
     where p.scope_id = new.scope_id and p.object = 'case' and p.field = 'status' and p.is_default
     limit 1;
    new.status := coalesce(new.status, 'New');
  end if;

  select p.is_closed into closed from public.mod_crm_picklist_values p
   where p.scope_id = new.scope_id and p.object = 'case' and p.field = 'status' and p.value = new.status
   limit 1;
  new.is_closed := coalesce(closed, new.status = 'Closed');

  if new.is_closed then
    if tg_op = 'INSERT' or not old.is_closed then
      new.closed_date := now();
    else
      new.closed_date := old.closed_date;
    end if;
  else
    new.closed_date := null;
  end if;

  if tg_op = 'INSERT' then
    new.is_closed_on_create := new.is_closed;
  else
    new.is_closed_on_create := old.is_closed_on_create;
  end if;

  -- Account Name defaults from the contact (Salesforce behaviour).
  if new.account_id is null and new.contact_id is not null
     and (tg_op = 'INSERT' or new.contact_id is distinct from old.contact_id) then
    select c.account_id into new.account_id from public.mod_crm_contacts c
     where c.scope_id = new.scope_id and c.id = new.contact_id;
  end if;

  new.labels := coalesce((select array_agg(distinct l order by l) from unnest(new.labels) l
                           where l is not null and btrim(l) <> ''), '{}');
  return new;
end;
$$;

-- Comments: stamp authorship; only system code sets origin, and nobody
-- moves a comment to another case.
create or replace function public.mod_crm_case_comment_logic()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
begin
  if tg_op = 'INSERT' then
    new.created_by := coalesce(new.created_by, me);
    if not public.mod_crm_internal() then
      new.origin := 'crm';
    end if;
  else
    new.case_id := old.case_id;
    new.created_by := old.created_by;
    new.created_at := old.created_at;
    new.origin := old.origin;
  end if;
  new.updated_at := now();
  new.updated_by := coalesce(me, new.updated_by);
  return new;
end;
$$;

-- ============================================================================
-- Trigger attachments
-- ============================================================================

drop trigger if exists mod_crm_cases_0_scope on public.mod_crm_cases;
create trigger mod_crm_cases_0_scope
  before insert or update on public.mod_crm_cases
  for each row execute function public.mod_crm_fill_scope();
drop trigger if exists mod_crm_cases_a_stamp on public.mod_crm_cases;
create trigger mod_crm_cases_a_stamp
  before insert or update on public.mod_crm_cases
  for each row execute function public.mod_crm_stamp();
drop trigger if exists mod_crm_cases_b_protect on public.mod_crm_cases;
create trigger mod_crm_cases_b_protect
  before insert or update on public.mod_crm_cases
  for each row execute function public.mod_crm_protect();
drop trigger if exists mod_crm_cases_c_picklists on public.mod_crm_cases;
create trigger mod_crm_cases_c_picklists
  before insert or update on public.mod_crm_cases
  for each row execute function public.mod_crm_validate_picklists('case', 'status', 'priority', 'origin', 'type', 'reason');
drop trigger if exists mod_crm_cases_d_custom_fields on public.mod_crm_cases;
create trigger mod_crm_cases_d_custom_fields
  before insert or update on public.mod_crm_cases
  for each row execute function public.mod_crm_validate_custom_fields('case');
drop trigger if exists mod_crm_cases_e_logic on public.mod_crm_cases;
create trigger mod_crm_cases_e_logic
  before insert or update on public.mod_crm_cases
  for each row execute function public.mod_crm_case_logic();
drop trigger if exists mod_crm_cases_history on public.mod_crm_cases;
create trigger mod_crm_cases_history
  after update on public.mod_crm_cases
  for each row execute function public.mod_crm_track_history('case', 'status', 'priority', 'owner_id', 'type', 'is_escalated');
drop trigger if exists mod_crm_cases_outbox on public.mod_crm_cases;
create trigger mod_crm_cases_outbox
  after insert or update or delete on public.mod_crm_cases
  for each row execute function public.mod_crm_enqueue_change('case');
drop trigger if exists mod_crm_cases_assigned on public.mod_crm_cases;
create trigger mod_crm_cases_assigned
  after insert or update on public.mod_crm_cases
  for each row execute function public.mod_crm_notify_assignment('case');

drop trigger if exists mod_crm_case_comments_0_scope on public.mod_crm_case_comments;
create trigger mod_crm_case_comments_0_scope
  before insert or update on public.mod_crm_case_comments
  for each row execute function public.mod_crm_fill_scope();
drop trigger if exists mod_crm_case_comments_a_logic on public.mod_crm_case_comments;
create trigger mod_crm_case_comments_a_logic
  before insert or update on public.mod_crm_case_comments
  for each row execute function public.mod_crm_case_comment_logic();
drop trigger if exists mod_crm_case_comments_outbox on public.mod_crm_case_comments;
create trigger mod_crm_case_comments_outbox
  after insert or update or delete on public.mod_crm_case_comments
  for each row execute function public.mod_crm_enqueue_change('case_comment');

-- ============================================================================
-- RLS (the same layers as every record table: members/staff, then the CRM
-- role + visibility, the access setting, and no anonymous sessions)
-- ============================================================================

alter table public.mod_crm_cases enable row level security;
alter table public.mod_crm_case_comments enable row level security;

do $$
declare
  t text;
begin
  foreach t in array array['cases', 'case_comments'] loop
    execute format('drop policy if exists "mod_crm_%1$s: members" on public.mod_crm_%1$s', t);
    execute format($p$create policy "mod_crm_%1$s: members" on public.mod_crm_%1$s
      for all to authenticated
      using ((org_id is null and user_id = (select auth.uid())) or public.is_org_member(org_id))
      with check ((org_id is null and user_id = (select auth.uid())) or public.is_org_member(org_id))$p$, t);
    execute format('drop policy if exists "mod_crm_%1$s: staff" on public.mod_crm_%1$s', t);
    execute format($p$create policy "mod_crm_%1$s: staff" on public.mod_crm_%1$s
      for all to authenticated
      using (public.mod_crm_staff_member(scope_id)) with check (public.mod_crm_staff_member(scope_id))$p$, t);
    execute format('drop policy if exists "mod_crm_%1$s: access" on public.mod_crm_%1$s', t);
    execute format($p$create policy "mod_crm_%1$s: access" on public.mod_crm_%1$s
      as restrictive for all to authenticated
      using (public.mod_crm_role(scope_id) is not null)
      with check (public.mod_crm_role(scope_id) is not null)$p$, t);
    execute format('drop policy if exists "mod_crm_%1$s: no anon" on public.mod_crm_%1$s', t);
    execute format($p$create policy "mod_crm_%1$s: no anon" on public.mod_crm_%1$s
      as restrictive for all to authenticated
      using (coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false)
      with check (coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false)$p$, t);
  end loop;
end;
$$;

drop policy if exists "mod_crm_cases: role read" on public.mod_crm_cases;
create policy "mod_crm_cases: role read" on public.mod_crm_cases
  as restrictive for select to authenticated using (
    public.mod_crm_can(scope_id, 'case', 'read', owner_id)
    and (deleted_at is null or owner_id = (select auth.uid())
         or public.mod_crm_role(scope_id) in ('admin', 'manager')));
drop policy if exists "mod_crm_cases: role create" on public.mod_crm_cases;
create policy "mod_crm_cases: role create" on public.mod_crm_cases
  as restrictive for insert to authenticated
  with check (public.mod_crm_can(scope_id, 'case', 'create', owner_id));
drop policy if exists "mod_crm_cases: role write" on public.mod_crm_cases;
create policy "mod_crm_cases: role write" on public.mod_crm_cases
  as restrictive for update to authenticated
  using (public.mod_crm_can(scope_id, 'case', 'write', owner_id))
  with check (public.mod_crm_can(scope_id, 'case', 'write', owner_id));
drop policy if exists "mod_crm_cases: role delete" on public.mod_crm_cases;
create policy "mod_crm_cases: role delete" on public.mod_crm_cases
  as restrictive for delete to authenticated
  using (public.mod_crm_can(scope_id, 'case', 'delete', owner_id));

-- Comments follow their case: readable when the case is; writable by reps
-- and above. Only the author (or an admin/manager) edits or deletes one.
drop policy if exists "mod_crm_case_comments: role read" on public.mod_crm_case_comments;
create policy "mod_crm_case_comments: role read" on public.mod_crm_case_comments
  as restrictive for select to authenticated using (
    deleted_at is null
    and exists (select 1 from public.mod_crm_cases c
                 where c.scope_id = mod_crm_case_comments.scope_id and c.id = mod_crm_case_comments.case_id));
drop policy if exists "mod_crm_case_comments: role create" on public.mod_crm_case_comments;
create policy "mod_crm_case_comments: role create" on public.mod_crm_case_comments
  as restrictive for insert to authenticated
  with check (
    public.mod_crm_role(scope_id) in ('admin', 'manager', 'rep')
    and exists (select 1 from public.mod_crm_cases c
                 where c.scope_id = mod_crm_case_comments.scope_id and c.id = mod_crm_case_comments.case_id));
drop policy if exists "mod_crm_case_comments: role write" on public.mod_crm_case_comments;
create policy "mod_crm_case_comments: role write" on public.mod_crm_case_comments
  as restrictive for update to authenticated
  using (created_by = (select auth.uid()) or public.mod_crm_role(scope_id) in ('admin', 'manager'))
  with check (created_by = (select auth.uid()) or public.mod_crm_role(scope_id) in ('admin', 'manager'));
drop policy if exists "mod_crm_case_comments: role delete" on public.mod_crm_case_comments;
create policy "mod_crm_case_comments: role delete" on public.mod_crm_case_comments
  as restrictive for delete to authenticated
  using (created_by = (select auth.uid()) or public.mod_crm_role(scope_id) in ('admin', 'manager'));

-- ============================================================================
-- Case picklists (seeded for new CRMs by trigger; backfilled below)
-- ============================================================================

create or replace function public.mod_crm_seed_case_picklists(_scope uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.mod_crm_internal() then
    raise exception 'internal CRM function' using errcode = '42501';
  end if;
  insert into public.mod_crm_picklist_values
    (scope_id, object, field, value, label, sort_order, tone, is_default, is_closed, hubspot_value)
  values
    (_scope, 'case', 'status', 'New', 'New', 1, 'info', true, false, '1'),
    (_scope, 'case', 'status', 'Working', 'Working', 2, 'warning', false, false, '2'),
    (_scope, 'case', 'status', 'Waiting on Customer', 'Waiting on Customer', 3, 'neutral', false, false, '3'),
    (_scope, 'case', 'status', 'Escalated', 'Escalated', 4, 'destructive', false, false, null),
    (_scope, 'case', 'status', 'Closed', 'Closed', 5, 'success', false, true, '4'),
    (_scope, 'case', 'priority', 'High', 'High', 1, 'destructive', false, false, 'HIGH'),
    (_scope, 'case', 'priority', 'Medium', 'Medium', 2, 'warning', true, false, 'MEDIUM'),
    (_scope, 'case', 'priority', 'Low', 'Low', 3, 'neutral', false, false, 'LOW')
  on conflict do nothing;

  insert into public.mod_crm_picklist_values (scope_id, object, field, value, label, sort_order)
  select _scope, x.object, x.field, v.value, v.value, v.ord
    from (values
      ('case', 'origin', array['Phone', 'Email', 'Web', 'Portal']),
      ('case', 'type', array['Problem', 'Feature Request', 'Question', 'Task']),
      ('case', 'reason', array['User didn''t attend training', 'Complex functionality', 'Existing problem',
                               'Instructions not clear', 'New problem']),
      ('case', 'labels', array['bug', 'documentation', 'duplicate', 'enhancement', 'question', 'wontfix'])
    ) as x(object, field, vals)
    cross join lateral unnest(x.vals) with ordinality as v(value, ord)
  on conflict do nothing;
end;
$$;

create or replace function public.mod_crm_settings_seed_cases()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  prev text := coalesce(current_setting('mod_crm.internal', true), '');
begin
  -- Internal only for this call; restore the caller's setting afterwards.
  perform set_config('mod_crm.internal', 'on', true);
  perform public.mod_crm_seed_case_picklists(new.scope_id);
  perform set_config('mod_crm.internal', prev, true);
  return null;
end;
$$;

drop trigger if exists mod_crm_settings_seed_cases on public.mod_crm_settings;
create trigger mod_crm_settings_seed_cases
  after insert on public.mod_crm_settings
  for each row execute function public.mod_crm_settings_seed_cases();

-- Idempotent backfill for CRMs created before 1.2.
create or replace function public.mod_crm_backfill_cases()
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  s record;
  n int := 0;
begin
  if not public.mod_crm_internal() then
    raise exception 'internal CRM function' using errcode = '42501';
  end if;
  for s in select scope_id from public.mod_crm_settings loop
    perform public.mod_crm_seed_case_picklists(s.scope_id);
    n := n + 1;
  end loop;
  return n;
end;
$$;

select public.mod_crm_backfill_cases();

-- ============================================================================
-- Notifications through the notifications 1.1 contract
-- ============================================================================

select public.mod_notifications_register_category(
  'crm.record.assigned', 'crm', 'CRM records assigned to you',
  'A lead, contact, account, opportunity or task was assigned to you.',
  'staff', array['in_app', 'push', 'email'], false);
select public.mod_notifications_register_category(
  'crm.case.assigned', 'crm', 'Cases assigned to you',
  'A support case was assigned to you.',
  'staff', array['in_app', 'push', 'email'], false);

create or replace function public.mod_crm_notify_assignment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  obj text := tg_argv[0];
  label text;
  slug text;
  url text;
  me uuid := (select auth.uid());
  prefs jsonb;
begin
  if new.owner_id is null or new.owner_id = me
     or (tg_op = 'UPDATE' and new.owner_id is not distinct from old.owner_id)
     or public.mod_crm_setting_on('mod_crm.import') then
    return null;
  end if;
  -- No member_roles row (most people) means the default: notified. (1.1
  -- returned early here, so assignees without a role override were never
  -- told.)
  select r.notification_prefs into prefs from public.mod_crm_member_roles r
   where r.scope_id = new.scope_id and r.user_id = new.owner_id;
  if coalesce((prefs ->> 'assigned')::boolean, true) = false then
    return null;
  end if;
  slug := case obj when 'opportunity' then 'opportunities' else obj || 's' end;
  url := '/a/crm/' || slug || '/' || new.id;
  if obj = 'case' then
    label := concat_ws(' ', '#' || (to_jsonb(new) ->> 'case_number'), to_jsonb(new) ->> 'subject');
  else
    label := coalesce(to_jsonb(new) ->> 'name', to_jsonb(new) ->> 'subject', 'a record');
  end if;
  perform public.mod_notifications_emit(
    _user => new.owner_id,
    _category => case when obj = 'case' then 'crm.case.assigned' else 'crm.record.assigned' end,
    _title => initcap(obj) || ' assigned to you',
    _body => label,
    _url => url,
    _entity_type => obj,
    _entity_id => new.id::text,
    _actor => me,
    _dedupe_key => 'crm-assigned:' || obj || ':' || new.id || ':' || new.owner_id || ':'
                   || extract(epoch from now())::bigint,
    _source_module => 'crm',
    _data => jsonb_build_object('object', obj, 'id', new.id));
  return null;
exception when others then
  return null;
end;
$$;

-- ============================================================================
-- System timeline items may point at a case
-- ============================================================================

drop function if exists public.mod_crm_log_event(
  uuid, text, text, text, text, uuid, uuid, uuid, text, text, timestamptz, jsonb, uuid);

create or replace function public.mod_crm_log_event(
  _scope uuid, _kind text, _title text, _body text, _url text,
  _contact uuid, _account uuid, _lead uuid, _source text, _source_id text,
  _at timestamptz default now(), _data jsonb default '{}', _opportunity uuid default null,
  _case uuid default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.mod_crm_internal() and public.mod_crm_role(_scope) is null then
    return;
  end if;
  insert into public.mod_crm_activity_events
    (scope_id, kind, title, body, url, occurred_at, contact_id, account_id, lead_id, opportunity_id,
     case_id, source, source_id, data)
  values (_scope, _kind, _title, _body, _url, coalesce(_at, now()), _contact, _account, _lead, _opportunity,
          _case, _source, _source_id, coalesce(_data, '{}'))
  on conflict (scope_id, source, source_id) do nothing;
end;
$$;

-- ============================================================================
-- Timeline: cases show their comments, emails, events and field history
-- ============================================================================

create or replace function public.mod_crm_timeline(
  _object text, _id uuid, _limit int default 50, _before timestamptz default null
)
returns table (
  kind text, id uuid, occurred_at timestamptz, title text, body text,
  actor_id uuid, status text, meta jsonb
)
language sql
stable
set search_path = ''
as $$
  with targets as (
    select _object as obj, _id as rid
    union
    select 'contact', c.id from public.mod_crm_contacts c
     where _object = 'account' and c.account_id = _id and c.deleted_at is null
  ),
  acts as (
    select distinct r.activity_type, r.activity_id
      from public.mod_crm_activity_relations r
      join targets t on t.obj = r.record_object and t.rid = r.record_id
  )
  select * from (
    select 'task'::text, t.id, coalesce(t.completed_date_time, t.activity_date::timestamptz, t.created_at),
           t.subject, t.description, t.owner_id, t.status,
           jsonb_build_object('due', t.activity_date, 'priority', t.priority, 'subtype', t.task_subtype,
                              'closed', t.is_closed, 'source', t.source)
      from public.mod_crm_tasks t join acts a on a.activity_type = 'task' and a.activity_id = t.id
     where t.deleted_at is null
    union all
    select 'event', e.id, e.start_date_time, e.subject, e.description, e.owner_id, null,
           jsonb_build_object('end', e.end_date_time, 'location', e.location, 'all_day', e.is_all_day_event, 'source', e.source)
      from public.mod_crm_events e join acts a on a.activity_type = 'event' and a.activity_id = e.id
     where e.deleted_at is null
    union all
    select 'note', n.id, n.created_at, n.title, n.body, n.owner_id, null, '{}'::jsonb
      from public.mod_crm_notes n join acts a on a.activity_type = 'note' and a.activity_id = n.id
     where n.deleted_at is null
    union all
    select 'email', m.id, m.message_date, m.subject, left(m.text_body, 500), m.owner_id, m.status,
           jsonb_build_object('from', m.from_address, 'to', m.to_address, 'incoming', m.incoming,
                              'source', m.source, 'kind', m.email_kind, 'case_id', m.case_id)
      from public.mod_crm_email_messages m
     where m.deleted_at is null
       and (exists (select 1 from acts a where a.activity_type = 'email' and a.activity_id = m.id)
            or (_object = 'case' and m.case_id = _id))
    union all
    select 'case_comment', cc.id, cc.created_at, null, cc.comment_body, cc.created_by, null,
           jsonb_build_object('published', cc.is_published, 'origin', cc.origin)
      from public.mod_crm_case_comments cc
     where _object = 'case' and cc.case_id = _id and cc.deleted_at is null
    union all
    select ev.kind, ev.id, ev.occurred_at, ev.title, ev.body, null, null,
           jsonb_build_object('url', ev.url, 'source', ev.source) || ev.data
      from public.mod_crm_activity_events ev
     where (ev.contact_id in (select rid from targets where obj = 'contact'))
        or (_object = 'account' and ev.account_id = _id)
        or (_object = 'lead' and ev.lead_id = _id)
        or (_object = 'opportunity' and ev.opportunity_id = _id)
        or (_object = 'case' and ev.case_id = _id)
    union all
    select 'history', h.id, h.changed_at, h.field, null, h.changed_by, null,
           jsonb_build_object('field', h.field, 'old', h.old_value, 'new', h.new_value)
      from public.mod_crm_field_history h
     where h.object = _object and h.record_id = _id
  ) x (kind, id, occurred_at, title, body, actor_id, status, meta)
  where _before is null or x.occurred_at < _before
  order by x.occurred_at desc
  limit greatest(1, least(_limit, 200));
$$;

-- ============================================================================
-- Search, owner change and bulk edit know about cases
-- ============================================================================

create or replace function public.mod_crm_search(_scope uuid, _q text, _limit int default 5)
returns table (object text, id uuid, title text, subtitle text, badge text, score real)
language sql
stable
set search_path = ''
as $$
  with q as (select lower(trim(_q)) as t)
  (select 'account', a.id, a.name, concat_ws(' · ', a.type, a.billing_city), null,
          extensions.similarity(lower(a.name), q.t)
     from public.mod_crm_accounts a, q
    where a.scope_id = _scope and a.deleted_at is null and (a.name ilike '%' || q.t || '%' or a.website ilike '%' || q.t || '%')
    order by 6 desc limit _limit)
  union all
  (select 'contact', c.id, c.name, concat_ws(' · ', c.title, c.email), null,
          greatest(extensions.similarity(lower(c.name), q.t), extensions.similarity(lower(coalesce(c.email, '')), q.t))
     from public.mod_crm_contacts c, q
    where c.scope_id = _scope and c.deleted_at is null and (c.name ilike '%' || q.t || '%' or c.email ilike '%' || q.t || '%')
    order by 6 desc limit _limit)
  union all
  (select 'lead', l.id, l.name, concat_ws(' · ', l.company, l.lead_source), l.status,
          greatest(extensions.similarity(lower(l.name), q.t), extensions.similarity(lower(l.company), q.t))
     from public.mod_crm_leads l, q
    where l.scope_id = _scope and l.deleted_at is null and not l.is_converted
      and (l.name ilike '%' || q.t || '%' or l.company ilike '%' || q.t || '%' or l.email ilike '%' || q.t || '%')
    order by 6 desc limit _limit)
  union all
  (select 'opportunity', o.id, o.name, concat_ws(' · ', '$' || to_char(o.amount, 'FM999,999,999'), 'Close ' || to_char(o.close_date, 'Mon DD')),
          o.stage_name, extensions.similarity(lower(o.name), q.t)
     from public.mod_crm_opportunities o, q
    where o.scope_id = _scope and o.deleted_at is null and o.name ilike '%' || q.t || '%'
    order by 6 desc limit _limit)
  union all
  (select 'case', k.id, concat_ws(' ', '#' || k.case_number, k.subject), concat_ws(' · ', k.type, k.priority),
          k.status, greatest(extensions.similarity(lower(coalesce(k.subject, '')), q.t),
                             case when k.case_number = q.t or ltrim(k.case_number, '0') = ltrim(q.t, '#0') then 1 else 0 end)
     from public.mod_crm_cases k, q
    where k.scope_id = _scope and k.deleted_at is null
      and (k.subject ilike '%' || q.t || '%' or k.case_number like '%' || ltrim(q.t, '#') || '%')
    order by 6 desc limit _limit);
$$;

create or replace function public.mod_crm_set_owner(_scope uuid, _object text, _ids uuid[], _owner uuid)
returns int
language plpgsql
set search_path = ''
as $$
declare
  n int;
  org uuid := case when public.mod_crm_role(_scope) is not null then _scope end;
begin
  if _object not in ('account', 'contact', 'lead', 'opportunity', 'task', 'event', 'note', 'case') then
    raise exception 'Unsupported object %', _object;
  end if;
  if org is null then
    raise exception 'Not a CRM member' using errcode = '42501';
  end if;
  if not public.mod_crm_scope_has_member(org, _owner) then
    raise exception 'The new owner must be a CRM member' using errcode = '23514';
  end if;
  execute format('update public.%I set owner_id = $1 where id = any($2) and scope_id = $3', public.mod_crm_table_for(_object))
    using _owner, _ids, org;
  get diagnostics n = row_count;
  perform public.mod_crm_audit(org, 'bulk.change_owner', _object, null,
    jsonb_build_object('count', n, 'owner_id', _owner));
  return n;
end;
$$;

create or replace function public.mod_crm_bulk_update(_scope uuid, _object text, _ids uuid[], _field text, _value text)
returns int
language plpgsql
set search_path = ''
as $$
declare
  n int;
  org uuid := case when public.mod_crm_role(_scope) is not null then _scope end;
  allowed text[] := case _object
    when 'account' then array['type', 'industry', 'rating', 'ownership', 'account_source']
    when 'contact' then array['lead_source', 'salutation']
    when 'lead' then array['status', 'lead_source', 'rating', 'industry']
    when 'opportunity' then array['stage_name', 'type', 'lead_source', 'forecast_category_name']
    when 'task' then array['status', 'priority', 'type']
    when 'case' then array['status', 'priority', 'type', 'origin', 'reason']
    else array[]::text[] end;
begin
  if not (_field = any(allowed)) then
    raise exception 'Field % can''t be bulk edited on %', _field, _object using errcode = '23514';
  end if;
  if org is null then
    raise exception 'Not a CRM member' using errcode = '42501';
  end if;
  execute format('update public.%I set %I = $1 where id = any($2) and scope_id = $3', public.mod_crm_table_for(_object), _field)
    using _value, _ids, org;
  get diagnostics n = row_count;
  perform public.mod_crm_audit(org, 'bulk.edit', _object, null,
    jsonb_build_object('count', n, 'field', _field, 'value', _value));
  return n;
end;
$$;

-- ============================================================================
-- Sibling contract 1: who a product user is in the company CRM
-- ============================================================================
--
-- For customer-facing modules (the client portal): the caller's Contact in
-- the company CRM (linked by the sign-up sync) and the Accounts they belong
-- to (their workspaces' linked Accounts, plus the Contact's own Account).
-- Returns no row when there is no company CRM or the caller has no Contact.
-- Callers must still filter everything they return by these ids.
create or replace function public.mod_crm_customer_identity()
returns table (scope_id uuid, contact_id uuid, account_ids uuid[])
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  s uuid := public.mod_crm_company_scope();
  c record;
begin
  if me is null or s is null
     or coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) then
    return;
  end if;
  select k.id, k.account_id into c from public.mod_crm_contacts k
   where k.scope_id = s and k.linked_user_id = me and k.deleted_at is null
   limit 1;
  if not found then
    return;
  end if;
  scope_id := s;
  contact_id := c.id;
  select coalesce(array_agg(distinct x), '{}') into account_ids from (
    select a.id as x from public.mod_crm_accounts a
      join public.memberships m on m.org_id = a.linked_org_id and m.user_id = me
     where a.scope_id = s and a.deleted_at is null
    union
    select c.account_id where c.account_id is not null
  ) ids;
  return next;
end;
$$;

-- ============================================================================
-- Sibling contract 2: record links (buttons other modules add to records)
-- ============================================================================

create table if not exists public.mod_crm_record_links (
  id uuid primary key default gen_random_uuid(),
  module text not null,
  object text not null check (object in ('account', 'contact', 'lead', 'opportunity', 'case')),
  label text not null,
  -- An app path with {id} (and optionally {object}) placeholders.
  href_template text not null check (href_template ~ '^/[^/\\]'),
  icon text,
  sort_order int not null default 100,
  created_at timestamptz not null default now(),
  unique (module, object, label)
);

alter table public.mod_crm_record_links enable row level security;

drop policy if exists "mod_crm_record_links: read" on public.mod_crm_record_links;
create policy "mod_crm_record_links: read" on public.mod_crm_record_links
  for select to authenticated using (public.mod_crm_access_ok());
drop policy if exists "mod_crm_record_links: no anon" on public.mod_crm_record_links;
create policy "mod_crm_record_links: no anon" on public.mod_crm_record_links
  as restrictive for all to authenticated
  using (coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false);

create or replace function public.mod_crm_register_record_link(
  _module text, _object text, _label text, _href_template text,
  _icon text default null, _sort_order int default 100
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.mod_crm_internal() then
    raise exception 'internal CRM function' using errcode = '42501';
  end if;
  insert into public.mod_crm_record_links (module, object, label, href_template, icon, sort_order)
  values (_module, _object, _label, _href_template, _icon, coalesce(_sort_order, 100))
  on conflict (module, object, label) do update
    set href_template = excluded.href_template, icon = excluded.icon, sort_order = excluded.sort_order;
end;
$$;

create or replace function public.mod_crm_unregister_module(_module text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.mod_crm_internal() then
    raise exception 'internal CRM function' using errcode = '42501';
  end if;
  delete from public.mod_crm_record_links where module = _module;
  delete from public.mod_crm_connectors where slug = _module;
end;
$$;

create or replace function public.mod_crm_register_connector(
  _slug text, _name text, _description text default null,
  _settings_href text default null, _icon text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.mod_crm_internal() then
    raise exception 'internal CRM function' using errcode = '42501';
  end if;
  insert into public.mod_crm_connectors (slug, name, description, settings_href, icon)
  values (_slug, _name, _description, _settings_href, _icon)
  on conflict (slug) do update
    set name = excluded.name, description = excluded.description,
        settings_href = excluded.settings_href, icon = excluded.icon;
end;
$$;
