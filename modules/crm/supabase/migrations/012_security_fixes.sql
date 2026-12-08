-- ============================================================================
-- 1.5.1 — security fixes before the CRM is driven by tools that act as the
-- signed-in staff member under RLS (issues #19–#25).
--
--   #19 settings: clients never change receives_signups (only
--       mod_crm_set_operator_crm does), nor the scope ids or the case
--       counter; only staff change the company CRM's settings; and every
--       settings / configuration write needs the CRM admin role.
--   #20 member_roles: no direct client writes at all — the 001 "admins
--       write" and 006 "staff admins write" policies are dropped, so a
--       demoted member can't clear or delete their own override. All writes
--       go through mod_crm_set_member().
--   #21 mod_crm_merge: needs at least one duplicate; `_values` is applied as
--       the caller (RLS, mod_crm_protect, picklist and custom-field
--       validation all run) with system columns refused. The definer part
--       (re-parenting children, binning the duplicates) moves to
--       mod_crm_merge_records().
--   #22 field_history, activity_events and email_messages are readable only
--       when the record(s) they belong to are readable (private visibility,
--       is_private, Recycle Bin); mod_crm_timeline returns nothing for a
--       record the caller can't read.
--   #23 setting or clearing deleted_at (bin / restore) on a record needs the
--       `delete` permission, not just `write`.
--   #24 merge moves cases; privacy delete removes the person's cases;
--       the purge empties the Recycle Bin of cases too.
--   #25 read_only members can't call mod_crm_log_event or record arbitrary
--       audit actions; direct calls to mod_crm_audit may only record the
--       actions the browser records itself (import, export).
--   mod_crm_search escapes LIKE wildcards in the query and caps the result.
--
-- Expand/contract: no table or column changes; policies are dropped and
-- created by name, functions replaced with the same signatures (plus one new
-- definer helper). The 1.5.0 client keeps working: it writes settings with
-- direct updates (still allowed for CRM admins, minus the guarded columns),
-- member roles through mod_crm_set_member, and records the same audit
-- actions.
-- ============================================================================

-- ============================================================================
-- #19 Settings: staff-only columns and the company CRM
-- ============================================================================

-- Client sessions (direct table updates) can't move a CRM, pick the company
-- CRM or touch the case counter. Definer code (mod_crm_set_operator_crm,
-- mod_crm_case_logic, …) runs as the owner and is unaffected.
create or replace function public.mod_crm_settings_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not public.mod_crm_is_client() then
    return new;
  end if;
  if new.receives_signups is distinct from old.receives_signups then
    raise exception 'Only staff choose the company CRM (mod_crm_set_operator_crm)'
      using errcode = '42501';
  end if;
  if new.scope_id is distinct from old.scope_id
     or new.org_id is distinct from old.org_id
     or new.user_id is distinct from old.user_id then
    raise exception 'A CRM can''t move to another workspace or person' using errcode = '42501';
  end if;
  -- The company CRM decides what happens to every product sign-up: only
  -- staff change its settings, whoever else administers its workspace.
  if old.receives_signups and not public.mod_crm_is_staff() then
    raise exception 'Only staff change the company CRM''s settings' using errcode = '42501';
  end if;
  new.next_case_number := old.next_case_number;
  new.created_at := old.created_at;
  return new;
end;
$$;

drop trigger if exists mod_crm_settings_b_guard on public.mod_crm_settings;
create trigger mod_crm_settings_b_guard
  before update on public.mod_crm_settings
  for each row execute function public.mod_crm_settings_guard();

-- The 001 permissive "admins update" policy also matches a workspace admin
-- (or personal owner) whose CRM role is lower, e.g. staff given a narrower
-- role in the company CRM who also administer its workspace. Writes need
-- the CRM admin role on top of whichever permissive policy matched.
drop policy if exists "mod_crm_settings: role admin update" on public.mod_crm_settings;
create policy "mod_crm_settings: role admin update" on public.mod_crm_settings
  as restrictive for update to authenticated
  using (public.mod_crm_role(scope_id) = 'admin')
  with check (public.mod_crm_role(scope_id) = 'admin');

-- Configuration and secrets: the same CRM-admin requirement for writes
-- (reads keep their 001/006 rules).
drop policy if exists "mod_crm_pipelines: role admin insert" on public.mod_crm_pipelines;
create policy "mod_crm_pipelines: role admin insert" on public.mod_crm_pipelines
  as restrictive for insert to authenticated
  with check (public.mod_crm_role(scope_id) = 'admin');
drop policy if exists "mod_crm_pipelines: role admin update" on public.mod_crm_pipelines;
create policy "mod_crm_pipelines: role admin update" on public.mod_crm_pipelines
  as restrictive for update to authenticated
  using (public.mod_crm_role(scope_id) = 'admin')
  with check (public.mod_crm_role(scope_id) = 'admin');
drop policy if exists "mod_crm_pipelines: role admin delete" on public.mod_crm_pipelines;
create policy "mod_crm_pipelines: role admin delete" on public.mod_crm_pipelines
  as restrictive for delete to authenticated
  using (public.mod_crm_role(scope_id) = 'admin');

drop policy if exists "mod_crm_picklist_values: role admin insert" on public.mod_crm_picklist_values;
create policy "mod_crm_picklist_values: role admin insert" on public.mod_crm_picklist_values
  as restrictive for insert to authenticated
  with check (public.mod_crm_role(scope_id) = 'admin');
drop policy if exists "mod_crm_picklist_values: role admin update" on public.mod_crm_picklist_values;
create policy "mod_crm_picklist_values: role admin update" on public.mod_crm_picklist_values
  as restrictive for update to authenticated
  using (public.mod_crm_role(scope_id) = 'admin')
  with check (public.mod_crm_role(scope_id) = 'admin');
drop policy if exists "mod_crm_picklist_values: role admin delete" on public.mod_crm_picklist_values;
create policy "mod_crm_picklist_values: role admin delete" on public.mod_crm_picklist_values
  as restrictive for delete to authenticated
  using (public.mod_crm_role(scope_id) = 'admin');

drop policy if exists "mod_crm_field_definitions: role admin insert" on public.mod_crm_field_definitions;
create policy "mod_crm_field_definitions: role admin insert" on public.mod_crm_field_definitions
  as restrictive for insert to authenticated
  with check (public.mod_crm_role(scope_id) = 'admin');
drop policy if exists "mod_crm_field_definitions: role admin update" on public.mod_crm_field_definitions;
create policy "mod_crm_field_definitions: role admin update" on public.mod_crm_field_definitions
  as restrictive for update to authenticated
  using (public.mod_crm_role(scope_id) = 'admin')
  with check (public.mod_crm_role(scope_id) = 'admin');
drop policy if exists "mod_crm_field_definitions: role admin delete" on public.mod_crm_field_definitions;
create policy "mod_crm_field_definitions: role admin delete" on public.mod_crm_field_definitions
  as restrictive for delete to authenticated
  using (public.mod_crm_role(scope_id) = 'admin');

drop policy if exists "mod_crm_rules: role admin insert" on public.mod_crm_rules;
create policy "mod_crm_rules: role admin insert" on public.mod_crm_rules
  as restrictive for insert to authenticated
  with check (public.mod_crm_role(scope_id) = 'admin');
drop policy if exists "mod_crm_rules: role admin update" on public.mod_crm_rules;
create policy "mod_crm_rules: role admin update" on public.mod_crm_rules
  as restrictive for update to authenticated
  using (public.mod_crm_role(scope_id) = 'admin')
  with check (public.mod_crm_role(scope_id) = 'admin');
drop policy if exists "mod_crm_rules: role admin delete" on public.mod_crm_rules;
create policy "mod_crm_rules: role admin delete" on public.mod_crm_rules
  as restrictive for delete to authenticated
  using (public.mod_crm_role(scope_id) = 'admin');

-- Webhook secrets and API key hashes: CRM admins only, reads included.
drop policy if exists "mod_crm_webhooks: role admin" on public.mod_crm_webhooks;
create policy "mod_crm_webhooks: role admin" on public.mod_crm_webhooks
  as restrictive for all to authenticated
  using (public.mod_crm_role(scope_id) = 'admin')
  with check (public.mod_crm_role(scope_id) = 'admin');
drop policy if exists "mod_crm_api_keys: role admin" on public.mod_crm_api_keys;
create policy "mod_crm_api_keys: role admin" on public.mod_crm_api_keys
  as restrictive for all to authenticated
  using (public.mod_crm_role(scope_id) = 'admin')
  with check (public.mod_crm_role(scope_id) = 'admin');

-- ============================================================================
-- #20 Member roles: written only by mod_crm_set_member()
-- ============================================================================

-- "admins write" (001) matched `org_id is null and user_id = auth.uid()`,
-- which in a personal company CRM is every staff member's own row; and
-- "staff admins write" (006) let staff admins bypass mod_crm_set_member's
-- rules (the CRM owner stays admin, workspace admins stay admin). Reads stay.
drop policy if exists "mod_crm_member_roles: admins write" on public.mod_crm_member_roles;
drop policy if exists "mod_crm_member_roles: staff admins write" on public.mod_crm_member_roles;

-- ============================================================================
-- #22 Record visibility on history, timeline events and email
-- ============================================================================
--
-- Each row is readable only when the record(s) it belongs to are readable
-- by the caller. The subqueries run under the caller's RLS, so they apply
-- exactly the record tables' rules: mod_crm_can(read) with the object's
-- visibility, is_private on opportunities and events, and Recycle Bin rows
-- only for their owner and admins/managers.

drop policy if exists "mod_crm_field_history: record visible" on public.mod_crm_field_history;
create policy "mod_crm_field_history: record visible" on public.mod_crm_field_history
  as restrictive for select to authenticated using (
    case mod_crm_field_history.object
      when 'account' then exists (select 1 from public.mod_crm_accounts r
        where r.scope_id = mod_crm_field_history.scope_id and r.id = mod_crm_field_history.record_id)
      when 'contact' then exists (select 1 from public.mod_crm_contacts r
        where r.scope_id = mod_crm_field_history.scope_id and r.id = mod_crm_field_history.record_id)
      when 'lead' then exists (select 1 from public.mod_crm_leads r
        where r.scope_id = mod_crm_field_history.scope_id and r.id = mod_crm_field_history.record_id)
      when 'opportunity' then exists (select 1 from public.mod_crm_opportunities r
        where r.scope_id = mod_crm_field_history.scope_id and r.id = mod_crm_field_history.record_id)
      when 'task' then exists (select 1 from public.mod_crm_tasks r
        where r.scope_id = mod_crm_field_history.scope_id and r.id = mod_crm_field_history.record_id)
      when 'event' then exists (select 1 from public.mod_crm_events r
        where r.scope_id = mod_crm_field_history.scope_id and r.id = mod_crm_field_history.record_id)
      when 'note' then exists (select 1 from public.mod_crm_notes r
        where r.scope_id = mod_crm_field_history.scope_id and r.id = mod_crm_field_history.record_id)
      when 'case' then exists (select 1 from public.mod_crm_cases r
        where r.scope_id = mod_crm_field_history.scope_id and r.id = mod_crm_field_history.record_id)
      else public.mod_crm_role(mod_crm_field_history.scope_id) in ('admin', 'manager')
    end);

drop policy if exists "mod_crm_activity_events: records visible" on public.mod_crm_activity_events;
create policy "mod_crm_activity_events: records visible" on public.mod_crm_activity_events
  as restrictive for select to authenticated using (
    (mod_crm_activity_events.contact_id is null or exists (select 1 from public.mod_crm_contacts r
      where r.scope_id = mod_crm_activity_events.scope_id and r.id = mod_crm_activity_events.contact_id))
    and (mod_crm_activity_events.account_id is null or exists (select 1 from public.mod_crm_accounts r
      where r.scope_id = mod_crm_activity_events.scope_id and r.id = mod_crm_activity_events.account_id))
    and (mod_crm_activity_events.lead_id is null or exists (select 1 from public.mod_crm_leads r
      where r.scope_id = mod_crm_activity_events.scope_id and r.id = mod_crm_activity_events.lead_id))
    and (mod_crm_activity_events.opportunity_id is null or exists (select 1 from public.mod_crm_opportunities r
      where r.scope_id = mod_crm_activity_events.scope_id and r.id = mod_crm_activity_events.opportunity_id))
    and (mod_crm_activity_events.case_id is null or exists (select 1 from public.mod_crm_cases r
      where r.scope_id = mod_crm_activity_events.scope_id and r.id = mod_crm_activity_events.case_id)));

drop policy if exists "mod_crm_email_messages: records visible" on public.mod_crm_email_messages;
create policy "mod_crm_email_messages: records visible" on public.mod_crm_email_messages
  as restrictive for select to authenticated using (
    (mod_crm_email_messages.contact_id is null or exists (select 1 from public.mod_crm_contacts r
      where r.scope_id = mod_crm_email_messages.scope_id and r.id = mod_crm_email_messages.contact_id))
    and (mod_crm_email_messages.account_id is null or exists (select 1 from public.mod_crm_accounts r
      where r.scope_id = mod_crm_email_messages.scope_id and r.id = mod_crm_email_messages.account_id))
    and (mod_crm_email_messages.lead_id is null or exists (select 1 from public.mod_crm_leads r
      where r.scope_id = mod_crm_email_messages.scope_id and r.id = mod_crm_email_messages.lead_id))
    and (mod_crm_email_messages.opportunity_id is null or exists (select 1 from public.mod_crm_opportunities r
      where r.scope_id = mod_crm_email_messages.scope_id and r.id = mod_crm_email_messages.opportunity_id))
    and (mod_crm_email_messages.case_id is null or exists (select 1 from public.mod_crm_cases r
      where r.scope_id = mod_crm_email_messages.scope_id and r.id = mod_crm_email_messages.case_id)));

-- The timeline (an invoker function, so the policies above apply to every
-- part of it) also returns nothing for a record the caller can't read.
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
  with visible as (
    select case _object
      when 'account' then exists (select 1 from public.mod_crm_accounts r where r.id = _id)
      when 'contact' then exists (select 1 from public.mod_crm_contacts r where r.id = _id)
      when 'lead' then exists (select 1 from public.mod_crm_leads r where r.id = _id)
      when 'opportunity' then exists (select 1 from public.mod_crm_opportunities r where r.id = _id)
      when 'case' then exists (select 1 from public.mod_crm_cases r where r.id = _id)
      when 'task' then exists (select 1 from public.mod_crm_tasks r where r.id = _id)
      when 'event' then exists (select 1 from public.mod_crm_events r where r.id = _id)
      when 'note' then exists (select 1 from public.mod_crm_notes r where r.id = _id)
      else false
    end as ok
  ),
  targets as (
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
  where (select v.ok from visible v)
    and (_before is null or x.occurred_at < _before)
  order by x.occurred_at desc
  limit greatest(1, least(coalesce(_limit, 50), 200));
$$;

-- ============================================================================
-- #23 Bin and restore need the delete permission
-- ============================================================================

-- Record owners in a personal company CRM. 002's stamp made a personal
-- CRM's owner own every record, which is right for a one-person CRM but not
-- for the company CRM, which is a personal CRM by default (the first staff
-- member's) and is shared by all staff: there every record ended up owned
-- by that one person, so "delete = owner only", private visibility and
-- "My …" views treated every other staff member as a stranger, and
-- mod_crm_set_owner's change was overwritten. Records keep the owner they
-- are given there, like in a workspace CRM.
create or replace function public.mod_crm_stamp()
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
    if new.owner_id is null then
      select coalesce(me, w.default_owner_id) into new.owner_id
        from public.mod_crm_settings w where w.scope_id = new.scope_id;
    end if;
  else
    new.created_by := old.created_by;
    new.created_at := old.created_at;
  end if;
  -- A personal CRM has one person: its owner owns every record (not the
  -- company CRM, which all staff share).
  if new.user_id is not null
     and not exists (select 1 from public.mod_crm_settings w
                      where w.scope_id = new.scope_id and w.receives_signups) then
    new.owner_id := new.user_id;
  end if;
  new.updated_at := now();
  new.updated_by := coalesce(me, new.updated_by);
  return new;
end;
$$;

-- Soft delete is an UPDATE of deleted_at, which RLS checks as `write`.
-- Setting or clearing it from a client session needs `delete` on the record
-- (reps: their own records; admins and managers: any). TG_ARGV[0] = object.
create or replace function public.mod_crm_guard_soft_delete()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not public.mod_crm_is_client() or new.deleted_at is not distinct from old.deleted_at then
    return new;
  end if;
  if not coalesce(public.mod_crm_can(old.scope_id, tg_argv[0], 'delete', old.owner_id), false) then
    raise exception 'You can''t delete or restore this record' using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists mod_crm_accounts_b_soft_delete on public.mod_crm_accounts;
create trigger mod_crm_accounts_b_soft_delete
  before update of deleted_at on public.mod_crm_accounts
  for each row execute function public.mod_crm_guard_soft_delete('account');
drop trigger if exists mod_crm_contacts_b_soft_delete on public.mod_crm_contacts;
create trigger mod_crm_contacts_b_soft_delete
  before update of deleted_at on public.mod_crm_contacts
  for each row execute function public.mod_crm_guard_soft_delete('contact');
drop trigger if exists mod_crm_leads_b_soft_delete on public.mod_crm_leads;
create trigger mod_crm_leads_b_soft_delete
  before update of deleted_at on public.mod_crm_leads
  for each row execute function public.mod_crm_guard_soft_delete('lead');
drop trigger if exists mod_crm_opportunities_b_soft_delete on public.mod_crm_opportunities;
create trigger mod_crm_opportunities_b_soft_delete
  before update of deleted_at on public.mod_crm_opportunities
  for each row execute function public.mod_crm_guard_soft_delete('opportunity');
drop trigger if exists mod_crm_tasks_b_soft_delete on public.mod_crm_tasks;
create trigger mod_crm_tasks_b_soft_delete
  before update of deleted_at on public.mod_crm_tasks
  for each row execute function public.mod_crm_guard_soft_delete('task');
drop trigger if exists mod_crm_events_b_soft_delete on public.mod_crm_events;
create trigger mod_crm_events_b_soft_delete
  before update of deleted_at on public.mod_crm_events
  for each row execute function public.mod_crm_guard_soft_delete('event');
drop trigger if exists mod_crm_notes_b_soft_delete on public.mod_crm_notes;
create trigger mod_crm_notes_b_soft_delete
  before update of deleted_at on public.mod_crm_notes
  for each row execute function public.mod_crm_guard_soft_delete('note');
drop trigger if exists mod_crm_cases_b_soft_delete on public.mod_crm_cases;
create trigger mod_crm_cases_b_soft_delete
  before update of deleted_at on public.mod_crm_cases
  for each row execute function public.mod_crm_guard_soft_delete('case');

-- ============================================================================
-- #25 Timeline items and audit entries
-- ============================================================================

-- Writing a timeline item is a write: reps and up (or system code), and only
-- on records the caller can read.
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
declare
  r text;
  me uuid := (select auth.uid());
begin
  if not public.mod_crm_internal() then
    r := public.mod_crm_role(_scope);
    if r is null then
      return;
    end if;
    if r not in ('admin', 'manager', 'rep') then
      raise exception 'Read-only members can''t add timeline items' using errcode = '42501';
    end if;
    if (_contact is not null and not exists (
          select 1 from public.mod_crm_contacts x
           where x.scope_id = _scope and x.id = _contact
             and public.mod_crm_can(_scope, 'contact', 'read', x.owner_id)))
       or (_account is not null and not exists (
          select 1 from public.mod_crm_accounts x
           where x.scope_id = _scope and x.id = _account
             and public.mod_crm_can(_scope, 'account', 'read', x.owner_id)))
       or (_lead is not null and not exists (
          select 1 from public.mod_crm_leads x
           where x.scope_id = _scope and x.id = _lead
             and public.mod_crm_can(_scope, 'lead', 'read', x.owner_id)))
       or (_opportunity is not null and not exists (
          select 1 from public.mod_crm_opportunities x
           where x.scope_id = _scope and x.id = _opportunity
             and public.mod_crm_can(_scope, 'opportunity', 'read', x.owner_id)
             and (not x.is_private or x.owner_id = me or r in ('admin', 'manager'))))
       or (_case is not null and not exists (
          select 1 from public.mod_crm_cases x
           where x.scope_id = _scope and x.id = _case
             and public.mod_crm_can(_scope, 'case', 'read', x.owner_id))) then
      raise exception 'You can''t add to that record''s timeline' using errcode = '42501';
    end if;
  end if;
  insert into public.mod_crm_activity_events
    (scope_id, kind, title, body, url, occurred_at, contact_id, account_id, lead_id, opportunity_id,
     case_id, source, source_id, data)
  values (_scope, _kind, _title, _body, _url, coalesce(_at, now()), _contact, _account, _lead, _opportunity,
          _case, _source, _source_id, coalesce(_data, '{}'))
  on conflict (scope_id, source, source_id) do nothing;
end;
$$;

-- Audit entries are written by CRM code (definer RPCs, bulk edits) with
-- fixed actions. Called straight from the API (no calling function on the
-- PL/pgSQL stack), only the actions the browser itself records are taken:
-- `import` (reps and up) and `export.all` (anyone with a role, so read-only
-- exports stay on record).
create or replace function public.mod_crm_audit(
  _scope uuid, _action text, _object text default null, _record uuid default null, _details jsonb default '{}'
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r text;
  stack text;
begin
  if not public.mod_crm_internal() then
    r := public.mod_crm_role(_scope);
    if r is null then
      return;
    end if;
    get diagnostics stack = pg_context;
    if position(E'\n' in stack) = 0
       and not (_action = 'export.all'
                or (_action = 'import' and r in ('admin', 'manager', 'rep'))) then
      raise exception 'The CRM records this action itself' using errcode = '42501';
    end if;
  end if;
  insert into public.mod_crm_audit_log (scope_id, actor_id, action, object, record_id, details)
  values (_scope, (select auth.uid()), _action, _object, _record, coalesce(_details, '{}'));
end;
$$;

-- ============================================================================
-- #21 / #24 Merge
-- ============================================================================

-- The system part of a merge: checks the caller may edit the master and
-- delete (or, as admin/manager, absorb) each duplicate; moves children,
-- cases, activity, relations and associations to the master; bins the
-- duplicates. Applies no field values.
create or replace function public.mod_crm_merge_records(_object text, _master uuid, _losers uuid[])
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  tbl text := public.mod_crm_table_for(_object);
  org uuid;
  owner_m uuid;
  loser uuid;
  owner_l uuid;
  found_l boolean;
  ids jsonb := '[]';
  linked uuid;
  n int := 0;
begin
  if _object not in ('account', 'contact', 'lead') then
    raise exception 'Merge supports accounts, contacts and leads';
  end if;
  execute format('select scope_id, owner_id from public.%I where id = $1 and deleted_at is null', tbl)
    into org, owner_m using _master;
  if org is null or not coalesce(public.mod_crm_can(org, _object, 'write', owner_m), false) then
    raise exception 'You can''t edit the master record' using errcode = '42501';
  end if;
  if not exists (select 1 from unnest(coalesce(_losers, '{}')) l where l is not null and l <> _master) then
    raise exception 'Choose at least one duplicate to merge into the master' using errcode = '22023';
  end if;

  foreach loser in array _losers loop
    continue when loser is null or loser = _master;
    found_l := false;
    execute format('select owner_id, true from public.%I where id = $1 and scope_id = $2 and deleted_at is null', tbl)
      into owner_l, found_l using loser, org;
    if not coalesce(found_l, false)
       or (not coalesce(public.mod_crm_can(org, _object, 'delete', owner_l), false)
           and public.mod_crm_role(org) not in ('admin', 'manager')) then
      raise exception 'You can''t merge one of the selected records' using errcode = '42501';
    end if;
    n := n + 1;

    execute format('select jsonb_build_object(''id'', id, ''sf_id'', sf_id, ''hs_object_id'', hs_object_id) from public.%I where id = $1', tbl)
      into ids using loser;

    if _object = 'contact' then
      update public.mod_crm_opportunities set contact_id = _master where contact_id = loser;
      update public.mod_crm_tasks set contact_id = _master where contact_id = loser;
      update public.mod_crm_events set contact_id = _master where contact_id = loser;
      update public.mod_crm_notes set contact_id = _master where contact_id = loser;
      update public.mod_crm_email_messages set contact_id = _master where contact_id = loser;
      update public.mod_crm_activity_events set contact_id = _master where contact_id = loser;
      update public.mod_crm_cases set contact_id = _master where contact_id = loser;
      update public.mod_crm_contacts set reports_to_id = _master where reports_to_id = loser;
      select linked_user_id into linked from public.mod_crm_contacts where id = loser;
      if linked is not null then
        update public.mod_crm_contacts set linked_user_id = null where id = loser;
        update public.mod_crm_contacts set linked_user_id = coalesce(linked_user_id, linked) where id = _master;
      end if;
    elsif _object = 'account' then
      update public.mod_crm_contacts set account_id = _master where account_id = loser;
      update public.mod_crm_opportunities set account_id = _master where account_id = loser;
      update public.mod_crm_tasks set account_id = _master where account_id = loser;
      update public.mod_crm_events set account_id = _master where account_id = loser;
      update public.mod_crm_notes set account_id = _master where account_id = loser;
      update public.mod_crm_email_messages set account_id = _master where account_id = loser;
      update public.mod_crm_activity_events set account_id = _master where account_id = loser;
      -- After the opportunities, so a case's opportunity still matches its
      -- account (mod_crm_case_opportunity).
      update public.mod_crm_cases set account_id = _master where account_id = loser;
      update public.mod_crm_accounts set parent_id = _master where parent_id = loser and id <> _master;
      select linked_org_id into linked from public.mod_crm_accounts where id = loser;
      if linked is not null then
        update public.mod_crm_accounts set linked_org_id = null where id = loser;
        update public.mod_crm_accounts set linked_org_id = coalesce(linked_org_id, linked) where id = _master;
      end if;
    else
      update public.mod_crm_tasks set lead_id = _master where lead_id = loser;
      update public.mod_crm_events set lead_id = _master where lead_id = loser;
      update public.mod_crm_notes set lead_id = _master where lead_id = loser;
      update public.mod_crm_email_messages set lead_id = _master where lead_id = loser;
      update public.mod_crm_activity_events set lead_id = _master where lead_id = loser;
    end if;

    update public.mod_crm_activity_relations set record_id = _master
     where record_object = _object and record_id = loser
       and not exists (select 1 from public.mod_crm_activity_relations r2
                        where r2.activity_type = mod_crm_activity_relations.activity_type
                          and r2.activity_id = mod_crm_activity_relations.activity_id
                          and r2.record_object = _object and r2.record_id = _master);
    delete from public.mod_crm_activity_relations where record_object = _object and record_id = loser;
    update public.mod_crm_associations set from_id = _master where from_object = _object and from_id = loser
      and not (to_object = _object and to_id = _master);
    update public.mod_crm_associations set to_id = _master where to_object = _object and to_id = loser
      and not (from_object = _object and from_id = _master);
    delete from public.mod_crm_associations where (from_object = _object and from_id = loser) or (to_object = _object and to_id = loser);

    execute format('update public.%I set deleted_at = now() where id = $1', tbl) using loser;
    perform public.mod_crm_log_event(org, 'merged', 'Merged a duplicate into this record', null, null,
      case when _object = 'contact' then _master end, case when _object = 'account' then _master end,
      case when _object = 'lead' then _master end, 'merge', loser::text, now(), ids);
  end loop;

  perform public.mod_crm_audit(org, 'record.merge', _object, _master,
    jsonb_build_object('losers', to_jsonb(_losers), 'merged', n));
  return _master;
end;
$$;

-- Merge duplicates into a master, then apply the chosen field values to the
-- master AS THE CALLER: RLS (write), mod_crm_protect (system fields) and
-- the picklist / custom-field validators all apply, as for an edit in the
-- record form. Ownership changes go through mod_crm_set_owner.
create or replace function public.mod_crm_merge(_object text, _master uuid, _losers uuid[], _values jsonb default '{}')
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  tbl text := public.mod_crm_table_for(_object);
  bad text;
  cols text;
  n int;
begin
  if _object not in ('account', 'contact', 'lead') then
    raise exception 'Merge supports accounts, contacts and leads';
  end if;
  if _values is not null and jsonb_typeof(_values) <> 'object' then
    raise exception 'Merge values must be an object of field: value' using errcode = '22023';
  end if;

  perform public.mod_crm_merge_records(_object, _master, _losers);

  if _values is null or _values = '{}'::jsonb then
    return _master;
  end if;
  select k into bad
    from jsonb_object_keys(_values) k
   where k in ('id', 'scope_id', 'org_id', 'user_id', 'owner_id', 'name',
               'created_at', 'created_by', 'updated_at', 'updated_by', 'deleted_at',
               'linked_user_id', 'linked_org_id', 'is_sample', 'sync_locked_fields',
               'sf_id', 'sf_system_modstamp', 'hs_object_id', 'hs_lastmodifieddate', 'hs_properties')
      or not exists (select 1 from pg_catalog.pg_attribute a
                      where a.attrelid = ('public.' || tbl)::regclass and a.attname = k
                        and a.attnum > 0 and not a.attisdropped and a.attgenerated = '')
   limit 1;
  if bad is not null then
    raise exception 'A merge can''t set %', bad using errcode = '42501';
  end if;
  select string_agg(format('%I', k), ', ') into cols from jsonb_object_keys(_values) k;
  execute format('update public.%I t set (%s) = (select %s from jsonb_populate_record(null::public.%I, $1)) where id = $2 and deleted_at is null',
    tbl, cols, cols, tbl)
    using _values, _master;
  get diagnostics n = row_count;
  if n = 0 then
    raise exception 'You can''t edit the master record' using errcode = '42501';
  end if;
  return _master;
end;
$$;

-- ============================================================================
-- #24 Privacy delete removes the person's cases
-- ============================================================================

create or replace function public.mod_crm_delete_person(_object text, _id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  org uuid;
  addr text;
  cases uuid[];
begin
  if _object not in ('contact', 'lead') then
    raise exception 'Only contacts and leads hold personal data';
  end if;
  if _object = 'contact' then
    select scope_id, lower(email) into org, addr from public.mod_crm_contacts where id = _id;
  else
    select scope_id, lower(email) into org, addr from public.mod_crm_leads where id = _id;
  end if;
  if org is null then
    raise exception 'Record not found' using errcode = 'P0002';
  end if;
  if not public.mod_crm_can(org, 'workspace', 'admin', null) then
    raise exception 'Only CRM admins can delete personal data' using errcode = '42501';
  end if;

  -- Cases the person raised (their contact, or their address as the
  -- supplied email): comments, case email and case events cascade.
  select coalesce(array_agg(k.id), '{}') into cases
    from public.mod_crm_cases k
   where k.scope_id = org
     and ((_object = 'contact' and k.contact_id = _id)
          or (addr is not null and lower(k.supplied_email) = addr));
  if cardinality(cases) > 0 then
    delete from public.mod_crm_activity_relations where record_object = 'case' and record_id = any(cases);
    delete from public.mod_crm_associations
     where (from_object = 'case' and from_id = any(cases)) or (to_object = 'case' and to_id = any(cases));
    delete from public.mod_crm_field_history where object = 'case' and record_id = any(cases);
    delete from public.mod_crm_recent_items where object = 'case' and record_id = any(cases);
    delete from public.mod_crm_cases where id = any(cases);
  end if;

  -- Activities primarily about this person go; shared ones just lose the link.
  if _object = 'contact' then
    delete from public.mod_crm_email_messages where contact_id = _id;
    delete from public.mod_crm_tasks where contact_id = _id and account_id is null and opportunity_id is null;
    delete from public.mod_crm_events where contact_id = _id and account_id is null and opportunity_id is null;
    delete from public.mod_crm_notes where contact_id = _id and account_id is null and opportunity_id is null;
    delete from public.mod_crm_activity_events where contact_id = _id;
    delete from public.mod_crm_contacts where id = _id;
  else
    delete from public.mod_crm_email_messages where lead_id = _id;
    delete from public.mod_crm_tasks where lead_id = _id;
    delete from public.mod_crm_events where lead_id = _id;
    delete from public.mod_crm_notes where lead_id = _id;
    delete from public.mod_crm_activity_events where lead_id = _id;
    delete from public.mod_crm_leads where id = _id;
  end if;
  delete from public.mod_crm_activity_relations where record_object = _object and record_id = _id;
  delete from public.mod_crm_associations
   where (from_object = _object and from_id = _id) or (to_object = _object and to_id = _id);
  delete from public.mod_crm_field_history where object = _object and record_id = _id;
  delete from public.mod_crm_recent_items where object = _object and record_id = _id;
  if addr is not null then
    insert into public.mod_crm_tombstones (scope_id, email) values (org, addr) on conflict do nothing;
  end if;
  perform public.mod_crm_audit(org, 'privacy.delete_person', _object, _id,
    jsonb_build_object('cases', cardinality(cases)));
end;
$$;

-- ============================================================================
-- #24 The purge empties soft-deleted cases and case comments too
-- ============================================================================

create or replace function public.mod_crm_purge(_scope uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  w public.mod_crm_settings;
  a int := 0; b int := 0; c int := 0; k int := 0; n int;
begin
  if _scope is null and not public.mod_crm_internal() then
    raise exception 'Choose a CRM' using errcode = '42501';
  end if;
  if _scope is not null and not public.mod_crm_internal()
     and not public.mod_crm_can(_scope, 'workspace', 'admin', null) then
    raise exception 'Admins only' using errcode = '42501';
  end if;
  for w in select * from public.mod_crm_settings where _scope is null or scope_id = _scope loop
    delete from public.mod_crm_email_messages
     where scope_id = w.scope_id and source = 'auth' and message_date < now() - make_interval(days => w.retention_days);
    get diagnostics n = row_count; a := a + n;
    delete from public.mod_crm_activity_events
     where scope_id = w.scope_id and kind = 'signed_in' and occurred_at < now() - make_interval(days => w.retention_days);
    get diagnostics n = row_count; b := b + n;
    -- Recycle Bin: 30 days.
    delete from public.mod_crm_case_comments where scope_id = w.scope_id and deleted_at < now() - interval '30 days';
    delete from public.mod_crm_cases where scope_id = w.scope_id and deleted_at < now() - interval '30 days';
    get diagnostics n = row_count; k := k + n;
    delete from public.mod_crm_tasks where scope_id = w.scope_id and deleted_at < now() - interval '30 days';
    delete from public.mod_crm_events where scope_id = w.scope_id and deleted_at < now() - interval '30 days';
    delete from public.mod_crm_notes where scope_id = w.scope_id and deleted_at < now() - interval '30 days';
    delete from public.mod_crm_opportunities where scope_id = w.scope_id and deleted_at < now() - interval '30 days';
    delete from public.mod_crm_leads where scope_id = w.scope_id and deleted_at < now() - interval '30 days';
    delete from public.mod_crm_contacts where scope_id = w.scope_id and deleted_at < now() - interval '30 days';
    delete from public.mod_crm_accounts where scope_id = w.scope_id and deleted_at < now() - interval '30 days';
    get diagnostics n = row_count; c := c + n;
    delete from public.mod_crm_outbox where scope_id = w.scope_id and processed_at < now() - interval '7 days';
  end loop;
  return jsonb_build_object('auth_emails', a, 'sign_ins', b, 'recycle_bin_accounts', c, 'recycle_bin_cases', k);
end;
$$;

-- ============================================================================
-- Search: LIKE wildcards in the query are literal; one overall cap
-- ============================================================================

-- `_limit` is per object (1–10, default 5); at most 50 rows in all, best
-- matches first (the UI groups them by object).
create or replace function public.mod_crm_search(_scope uuid, _q text, _limit int default 5)
returns table (object text, id uuid, title text, subtitle text, badge text, score real)
language sql
stable
set search_path = ''
as $$
  with q as (
    select t,
           '%' || replace(replace(replace(t, '\', '\\'), '%', '\%'), '_', '\_') || '%' as p,
           '%' || replace(replace(replace(ltrim(t, '#'), '\', '\\'), '%', '\%'), '_', '\_') || '%' as pn,
           least(greatest(coalesce(_limit, 5), 1), 10) as lim
      from (select lower(trim(coalesce(_q, ''))) as t) s
  )
  select * from (
    (select 'account'::text, a.id, a.name, concat_ws(' · ', a.type, a.billing_city), null::text,
            extensions.similarity(lower(a.name), q.t)
       from public.mod_crm_accounts a, q
      where a.scope_id = _scope and a.deleted_at is null and (a.name ilike q.p or a.website ilike q.p)
      order by 6 desc limit (select lim from q))
    union all
    (select 'contact', c.id, c.name, concat_ws(' · ', c.title, c.email), null,
            greatest(extensions.similarity(lower(c.name), q.t), extensions.similarity(lower(coalesce(c.email, '')), q.t))
       from public.mod_crm_contacts c, q
      where c.scope_id = _scope and c.deleted_at is null and (c.name ilike q.p or c.email ilike q.p)
      order by 6 desc limit (select lim from q))
    union all
    (select 'lead', l.id, l.name, concat_ws(' · ', l.company, l.lead_source), l.status,
            greatest(extensions.similarity(lower(l.name), q.t), extensions.similarity(lower(l.company), q.t))
       from public.mod_crm_leads l, q
      where l.scope_id = _scope and l.deleted_at is null and not l.is_converted
        and (l.name ilike q.p or l.company ilike q.p or l.email ilike q.p)
      order by 6 desc limit (select lim from q))
    union all
    (select 'opportunity', o.id, o.name, concat_ws(' · ', '$' || to_char(o.amount, 'FM999,999,999'), 'Close ' || to_char(o.close_date, 'Mon DD')),
            o.stage_name, extensions.similarity(lower(o.name), q.t)
       from public.mod_crm_opportunities o, q
      where o.scope_id = _scope and o.deleted_at is null and o.name ilike q.p
      order by 6 desc limit (select lim from q))
    union all
    (select 'case', k.id, concat_ws(' ', '#' || k.case_number, k.subject), concat_ws(' · ', k.type, k.priority),
            k.status, greatest(extensions.similarity(lower(coalesce(k.subject, '')), q.t),
                               case when k.case_number = q.t or ltrim(k.case_number, '0') = ltrim(q.t, '#0') then 1 else 0 end)
       from public.mod_crm_cases k, q
      where k.scope_id = _scope and k.deleted_at is null
        and (k.subject ilike q.p or k.case_number like q.pn)
      order by 6 desc limit (select lim from q))
  ) x (object, id, title, subtitle, badge, score)
  order by x.score desc, x.object, x.title
  limit 50;
$$;
