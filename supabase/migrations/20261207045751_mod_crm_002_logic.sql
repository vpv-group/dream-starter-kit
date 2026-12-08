-- Dream CRM — record logic (stamps, protection, picklists, derived fields,
-- relations, field history, outbox, assignment notifications).
--
-- Trigger statements are written out per table (generated) so the kit's SQL
-- lint can see every table they attach to.

-- ============================================================================
-- Helpers
-- ============================================================================

-- True for writes made by an end user's session (PostgREST roles). Only
-- meaningful in invoker functions (record triggers): writes made by
-- definer RPCs/handlers run as the function owner and count as "system".
create or replace function public.mod_crm_is_client()
returns boolean
language sql
stable
set search_path = ''
as $$
  select current_user in ('authenticated', 'anon');
$$;

-- True when CRM system code is running: the service role, a database
-- session with no JWT (GoTrue, migrations, cron), or a CRM trigger handler
-- that set the transaction-local flag. Definer RPCs use this (not
-- mod_crm_is_client, which sees the definer's owner) to tell their own
-- internal calls from a client calling them directly.
create or replace function public.mod_crm_internal()
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce(current_setting('mod_crm.internal', true), '') = 'on'
      or coalesce((select auth.role()), '') not in ('authenticated', 'anon');
$$;

create or replace function public.mod_crm_setting_on(_name text)
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce(current_setting(_name, true), '') = 'on';
$$;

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
  end;
$$;

-- ============================================================================
-- Stamps: owner/created_by/updated_by/updated_at
-- ============================================================================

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
  -- A personal CRM has one person: its owner owns every record.
  if new.user_id is not null then
    new.owner_id := new.user_id;
  end if;
  new.updated_at := now();
  new.updated_by := coalesce(me, new.updated_by);
  return new;
end;
$$;

create or replace function public.mod_crm_touch()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ============================================================================
-- Protection: fields only the system may set from client sessions
-- ============================================================================

create or replace function public.mod_crm_protect()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  keep jsonb := '{}';
  locked text[] := '{}';
  f text;
begin
  if not public.mod_crm_is_client() then
    return new;
  end if;

  -- External ids: settable once (imports), never changed by clients.
  if tg_op = 'UPDATE' then
    if old.sf_id is not null then keep := keep || jsonb_build_object('sf_id', old.sf_id); end if;
    if old.hs_object_id is not null then keep := keep || jsonb_build_object('hs_object_id', old.hs_object_id); end if;
  end if;

  if tg_table_name = 'mod_crm_accounts' then
    if tg_op = 'UPDATE' then
      keep := keep || jsonb_build_object(
        'linked_org_id', old.linked_org_id, 'is_person_account', old.is_person_account,
        'person_contact_id', old.person_contact_id,
        'billing_plan', old.billing_plan, 'billing_status', old.billing_status,
        'billing_mrr', old.billing_mrr, 'billing_since', old.billing_since);
      if old.linked_org_id is not null then
        foreach f in array array['name', 'website'] loop
          if to_jsonb(new) -> f is distinct from to_jsonb(old) -> f then
            locked := array_append(locked, f);
          end if;
        end loop;
      end if;
    else
      keep := keep || jsonb_build_object('linked_org_id', null, 'billing_plan', null,
        'billing_status', null, 'billing_mrr', null, 'billing_since', null);
    end if;
  elsif tg_table_name = 'mod_crm_contacts' then
    if tg_op = 'UPDATE' then
      keep := keep || jsonb_build_object(
        'linked_user_id', old.linked_user_id, 'account_deleted', old.account_deleted,
        'signed_up_at', old.signed_up_at, 'last_active_at', old.last_active_at,
        'billing_plan', old.billing_plan, 'billing_status', old.billing_status,
        'billing_mrr', old.billing_mrr, 'billing_since', old.billing_since);
      if old.linked_user_id is not null then
        foreach f in array array['first_name', 'last_name', 'email'] loop
          if to_jsonb(new) -> f is distinct from to_jsonb(old) -> f then
            locked := array_append(locked, f);
          end if;
        end loop;
      end if;
    else
      keep := keep || jsonb_build_object('linked_user_id', null, 'signed_up_at', null,
        'last_active_at', null, 'billing_plan', null, 'billing_status', null,
        'billing_mrr', null, 'billing_since', null);
    end if;
  elsif tg_table_name = 'mod_crm_leads' and not public.mod_crm_setting_on('mod_crm.converting') then
    if tg_op = 'UPDATE' then
      keep := keep || jsonb_build_object(
        'is_converted', old.is_converted, 'converted_date', old.converted_date,
        'converted_account_id', old.converted_account_id,
        'converted_contact_id', old.converted_contact_id,
        'converted_opportunity_id', old.converted_opportunity_id);
    else
      keep := keep || jsonb_build_object('is_converted', false, 'converted_date', null,
        'converted_account_id', null, 'converted_contact_id', null, 'converted_opportunity_id', null);
    end if;
  end if;

  if keep <> '{}'::jsonb then
    new := jsonb_populate_record(new, keep);
  end if;
  if array_length(locked, 1) > 0 then
    new := jsonb_populate_record(new, jsonb_build_object(
      'sync_locked_fields',
      (select coalesce(array_agg(distinct x), '{}') from unnest(old.sync_locked_fields || locked) x)));
  end if;
  return new;
end;
$$;

-- ============================================================================
-- Picklist + custom field validation (client writes only)
-- ============================================================================

-- TG_ARGV[0] = object; TG_ARGV[1..] = picklist fields. A field with no
-- picklist rows at all accepts any value.
create or replace function public.mod_crm_validate_picklists()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  obj text := tg_argv[0];
  i int;
  f text;
  v text;
  pipe uuid;
begin
  if not public.mod_crm_is_client() or public.mod_crm_setting_on('mod_crm.import') then
    return new;
  end if;
  for i in 1 .. tg_nargs - 1 loop
    f := tg_argv[i];
    v := to_jsonb(new) ->> f;
    if v is null or (tg_op = 'UPDATE' and v is not distinct from to_jsonb(old) ->> f) then
      continue;
    end if;
    pipe := case when f = 'stage_name' then (to_jsonb(new) ->> 'pipeline_id')::uuid end;
    if exists (select 1 from public.mod_crm_picklist_values p
                where p.scope_id = new.scope_id and p.object = obj and p.field = f)
       and not exists (select 1 from public.mod_crm_picklist_values p
                where p.scope_id = new.scope_id and p.object = obj and p.field = f
                  and p.value = v and p.is_active
                  and (pipe is null or p.pipeline_id is null or p.pipeline_id = pipe)) then
      raise exception '"%" is not a valid value for %', v, f using errcode = '23514';
    end if;
  end loop;
  return new;
end;
$$;

create or replace function public.mod_crm_validate_custom_fields()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  obj text := tg_argv[0];
  k text;
  val jsonb;
  def public.mod_crm_field_definitions;
begin
  if not public.mod_crm_is_client() or public.mod_crm_setting_on('mod_crm.import') then
    return new;
  end if;
  if new.custom_fields is null then
    new.custom_fields := '{}';
  end if;
  for k, val in select * from jsonb_each(new.custom_fields) loop
    if tg_op = 'UPDATE' and val is not distinct from (old.custom_fields -> k) then
      continue;
    end if;
    select * into def from public.mod_crm_field_definitions d
     where d.scope_id = new.scope_id and d.object = obj and d.api_name = k;
    if not found then
      raise exception 'Unknown custom field %', k using errcode = '23514';
    end if;
    if val = 'null'::jsonb then
      continue;
    end if;
    if def.type in ('number', 'currency', 'percent') and jsonb_typeof(val) <> 'number' then
      raise exception '% must be a number', def.label using errcode = '23514';
    elsif def.type = 'checkbox' and jsonb_typeof(val) <> 'boolean' then
      raise exception '% must be true or false', def.label using errcode = '23514';
    elsif def.type = 'multi_picklist' and jsonb_typeof(val) <> 'array' then
      raise exception '% must be a list', def.label using errcode = '23514';
    end if;
  end loop;
  return new;
end;
$$;

-- ============================================================================
-- Derived fields
-- ============================================================================

create or replace function public.mod_crm_opportunity_logic()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  st public.mod_crm_picklist_values;
  stage_changed boolean := tg_op = 'INSERT' or new.stage_name is distinct from old.stage_name;
begin
  if new.pipeline_id is null then
    select id into new.pipeline_id from public.mod_crm_pipelines
     where scope_id = new.scope_id and object = 'opportunity' and is_default limit 1;
  end if;
  select * into st from public.mod_crm_picklist_values p
   where p.scope_id = new.scope_id and p.object = 'opportunity' and p.field = 'stage_name'
     and p.value = new.stage_name
   order by (p.pipeline_id = new.pipeline_id) desc nulls last
   limit 1;
  if found then
    new.is_closed := st.is_closed;
    new.is_won := st.is_won;
    if stage_changed then
      if tg_op = 'INSERT' and new.probability is null or tg_op = 'UPDATE' and new.probability is not distinct from old.probability then
        new.probability := coalesce(st.probability, new.probability);
      end if;
      if tg_op = 'INSERT' and new.forecast_category_name is null
         or tg_op = 'UPDATE' and new.forecast_category_name is not distinct from old.forecast_category_name then
        new.forecast_category_name := coalesce(st.forecast_category, new.forecast_category_name);
      end if;
    end if;
  else
    new.is_closed := new.stage_name in ('Closed Won', 'Closed Lost');
    new.is_won := new.stage_name = 'Closed Won';
  end if;
  if stage_changed then
    new.last_stage_change_date := now();
  end if;
  if tg_op = 'UPDATE' and date_trunc('month', new.close_date) > date_trunc('month', old.close_date) then
    new.push_count := old.push_count + 1;
  end if;
  new.expected_revenue := round(coalesce(new.amount, 0) * coalesce(new.probability, 0) / 100.0, 2);
  return new;
end;
$$;

create or replace function public.mod_crm_task_logic()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  closed boolean;
begin
  select p.is_closed into closed from public.mod_crm_picklist_values p
   where p.scope_id = new.scope_id and p.object = 'task' and p.field = 'status' and p.value = new.status
   limit 1;
  new.is_closed := coalesce(closed, new.status = 'Completed');
  if new.is_closed and (tg_op = 'INSERT' or not old.is_closed) then
    new.completed_date_time := coalesce(new.completed_date_time, now());
  elsif not new.is_closed then
    new.completed_date_time := null;
  end if;
  new.is_high_priority := new.priority = 'High';
  if tg_op = 'UPDATE' and new.reminder_date_time is distinct from old.reminder_date_time then
    new.reminder_sent_at := null;
  end if;
  return new;
end;
$$;

create or replace function public.mod_crm_event_logic()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.duration_in_minutes := greatest(0, (extract(epoch from (new.end_date_time - new.start_date_time)) / 60)::int);
  if new.is_all_day_event then
    new.activity_date := new.start_date_time::date;
    new.activity_date_time := null;
  else
    new.activity_date := new.start_date_time::date;
    new.activity_date_time := new.start_date_time;
  end if;
  return new;
end;
$$;

create or replace function public.mod_crm_lead_logic()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.owner_id is distinct from old.owner_id
     and new.owner_id is distinct from (select auth.uid()) then
    new.is_unread_by_owner := true;
  end if;
  return new;
end;
$$;

-- ============================================================================
-- Activity relations (Who/What mirrored into mod_crm_activity_relations)
-- ============================================================================

create or replace function public.mod_crm_activity_relations_sync()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  kind text := tg_argv[0];
  pair record;
begin
  if tg_op = 'UPDATE' then
    for pair in select * from (values
      ('lead', old.lead_id, new.lead_id), ('contact', old.contact_id, new.contact_id),
      ('account', old.account_id, new.account_id), ('opportunity', old.opportunity_id, new.opportunity_id)
    ) as t(obj, o, n) loop
      if pair.o is not null and pair.o is distinct from pair.n then
        delete from public.mod_crm_activity_relations
         where activity_type = kind and activity_id = new.id
           and record_object = pair.obj and record_id = pair.o;
      end if;
    end loop;
  end if;
  insert into public.mod_crm_activity_relations (scope_id, activity_type, activity_id, record_object, record_id)
  select new.scope_id, kind, new.id, t.obj, t.rid
    from (values ('lead', new.lead_id), ('contact', new.contact_id),
                 ('account', new.account_id), ('opportunity', new.opportunity_id)) as t(obj, rid)
   where t.rid is not null
  on conflict do nothing;
  return new;
end;
$$;

-- ============================================================================
-- Associations: both ends must exist in the same workspace
-- ============================================================================

create or replace function public.mod_crm_validate_association()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  ok boolean;
begin
  execute format('select exists (select 1 from public.%I where id = $1 and scope_id = $2)',
                 public.mod_crm_table_for(new.from_object))
    into ok using new.from_id, new.scope_id;
  if not ok then
    raise exception 'Association source not found in this workspace' using errcode = '23503';
  end if;
  execute format('select exists (select 1 from public.%I where id = $1 and scope_id = $2)',
                 public.mod_crm_table_for(new.to_object))
    into ok using new.to_id, new.scope_id;
  if not ok then
    raise exception 'Association target not found in this workspace' using errcode = '23503';
  end if;
  return new;
end;
$$;

-- ============================================================================
-- Field history (TG_ARGV[0] = object; [1..] = tracked fields)
-- ============================================================================

create or replace function public.mod_crm_track_history()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  i int;
  f text;
  o text;
  n text;
begin
  for i in 1 .. tg_nargs - 1 loop
    f := tg_argv[i];
    o := to_jsonb(old) ->> f;
    n := to_jsonb(new) ->> f;
    if o is distinct from n then
      insert into public.mod_crm_field_history (scope_id, object, record_id, field, old_value, new_value, changed_by)
      values (new.scope_id, tg_argv[0], new.id, f, o, n, (select auth.uid()));
    end if;
  end loop;
  return new;
end;
$$;

-- ============================================================================
-- Outbox (rules + webhooks) — only when the workspace uses either
-- ============================================================================

create or replace function public.mod_crm_enqueue_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  rec record := case when tg_op = 'DELETE' then old else new end;
  changed text[] := '{}';
  k text;
begin
  if not exists (select 1 from public.mod_crm_rules r where r.scope_id = rec.scope_id and r.is_active)
     and not exists (select 1 from public.mod_crm_webhooks w where w.scope_id = rec.scope_id and w.is_active) then
    return null;
  end if;
  if tg_op = 'UPDATE' then
    for k in select key from jsonb_each(to_jsonb(new)) loop
      if k not in ('updated_at', 'updated_by') and to_jsonb(new) -> k is distinct from to_jsonb(old) -> k then
        changed := array_append(changed, k);
      end if;
    end loop;
    if array_length(changed, 1) is null then
      return null;
    end if;
  end if;
  insert into public.mod_crm_outbox (scope_id, object, record_id, op, changed_fields, depth)
  values (rec.scope_id, tg_argv[0], rec.id, lower(tg_op), changed,
          coalesce(nullif(current_setting('mod_crm.depth', true), '')::int, 0));
  return null;
end;
$$;

-- ============================================================================
-- Assignment notifications (in-app, via the notifications module's table)
-- ============================================================================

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
  me uuid := (select auth.uid());
  prefs jsonb;
begin
  if new.owner_id is null or new.owner_id = me
     or (tg_op = 'UPDATE' and new.owner_id is not distinct from old.owner_id)
     or public.mod_crm_setting_on('mod_crm.import') then
    return null;
  end if;
  select r.notification_prefs into prefs from public.mod_crm_member_roles r
   where r.scope_id = new.scope_id and r.user_id = new.owner_id;
  if prefs is null or coalesce((prefs ->> 'assigned')::boolean, true) = false then
    return null;
  end if;
  label := coalesce(to_jsonb(new) ->> 'name', to_jsonb(new) ->> 'subject', 'a record');
  slug := case obj when 'opportunity' then 'opportunities' else obj || 's' end;
  insert into public.mod_notifications (user_id, type, title, body, data)
  values (new.owner_id, 'crm.assigned',
          initcap(obj) || ' assigned to you',
          label,
          jsonb_build_object('url', '/a/crm/' || slug || '/' || new.id, 'object', obj, 'id', new.id));
  return null;
exception when others then
  return null;
end;
$$;


-- ============================================================================
-- Trigger attachments
-- ============================================================================

drop trigger if exists mod_crm_accounts_a_stamp on public.mod_crm_accounts;
create trigger mod_crm_accounts_a_stamp
  before insert or update on public.mod_crm_accounts
  for each row execute function public.mod_crm_stamp();
drop trigger if exists mod_crm_accounts_b_protect on public.mod_crm_accounts;
create trigger mod_crm_accounts_b_protect
  before insert or update on public.mod_crm_accounts
  for each row execute function public.mod_crm_protect();
drop trigger if exists mod_crm_accounts_c_picklists on public.mod_crm_accounts;
create trigger mod_crm_accounts_c_picklists
  before insert or update on public.mod_crm_accounts
  for each row execute function public.mod_crm_validate_picklists('account', 'type', 'industry', 'rating', 'ownership', 'account_source');
drop trigger if exists mod_crm_accounts_d_custom_fields on public.mod_crm_accounts;
create trigger mod_crm_accounts_d_custom_fields
  before insert or update on public.mod_crm_accounts
  for each row execute function public.mod_crm_validate_custom_fields('account');
drop trigger if exists mod_crm_accounts_history on public.mod_crm_accounts;
create trigger mod_crm_accounts_history
  after update on public.mod_crm_accounts
  for each row execute function public.mod_crm_track_history('account', 'name', 'type', 'owner_id', 'industry');
drop trigger if exists mod_crm_accounts_outbox on public.mod_crm_accounts;
create trigger mod_crm_accounts_outbox
  after insert or update or delete on public.mod_crm_accounts
  for each row execute function public.mod_crm_enqueue_change('account');
drop trigger if exists mod_crm_accounts_assigned on public.mod_crm_accounts;
create trigger mod_crm_accounts_assigned
  after insert or update on public.mod_crm_accounts
  for each row execute function public.mod_crm_notify_assignment('account');
drop trigger if exists mod_crm_contacts_a_stamp on public.mod_crm_contacts;
create trigger mod_crm_contacts_a_stamp
  before insert or update on public.mod_crm_contacts
  for each row execute function public.mod_crm_stamp();
drop trigger if exists mod_crm_contacts_b_protect on public.mod_crm_contacts;
create trigger mod_crm_contacts_b_protect
  before insert or update on public.mod_crm_contacts
  for each row execute function public.mod_crm_protect();
drop trigger if exists mod_crm_contacts_c_picklists on public.mod_crm_contacts;
create trigger mod_crm_contacts_c_picklists
  before insert or update on public.mod_crm_contacts
  for each row execute function public.mod_crm_validate_picklists('contact', 'salutation', 'lead_source');
drop trigger if exists mod_crm_contacts_d_custom_fields on public.mod_crm_contacts;
create trigger mod_crm_contacts_d_custom_fields
  before insert or update on public.mod_crm_contacts
  for each row execute function public.mod_crm_validate_custom_fields('contact');
drop trigger if exists mod_crm_contacts_history on public.mod_crm_contacts;
create trigger mod_crm_contacts_history
  after update on public.mod_crm_contacts
  for each row execute function public.mod_crm_track_history('contact', 'owner_id', 'account_id', 'email', 'title');
drop trigger if exists mod_crm_contacts_outbox on public.mod_crm_contacts;
create trigger mod_crm_contacts_outbox
  after insert or update or delete on public.mod_crm_contacts
  for each row execute function public.mod_crm_enqueue_change('contact');
drop trigger if exists mod_crm_contacts_assigned on public.mod_crm_contacts;
create trigger mod_crm_contacts_assigned
  after insert or update on public.mod_crm_contacts
  for each row execute function public.mod_crm_notify_assignment('contact');
drop trigger if exists mod_crm_leads_a_stamp on public.mod_crm_leads;
create trigger mod_crm_leads_a_stamp
  before insert or update on public.mod_crm_leads
  for each row execute function public.mod_crm_stamp();
drop trigger if exists mod_crm_leads_b_protect on public.mod_crm_leads;
create trigger mod_crm_leads_b_protect
  before insert or update on public.mod_crm_leads
  for each row execute function public.mod_crm_protect();
drop trigger if exists mod_crm_leads_c_picklists on public.mod_crm_leads;
create trigger mod_crm_leads_c_picklists
  before insert or update on public.mod_crm_leads
  for each row execute function public.mod_crm_validate_picklists('lead', 'salutation', 'status', 'lead_source', 'industry', 'rating');
drop trigger if exists mod_crm_leads_d_custom_fields on public.mod_crm_leads;
create trigger mod_crm_leads_d_custom_fields
  before insert or update on public.mod_crm_leads
  for each row execute function public.mod_crm_validate_custom_fields('lead');
drop trigger if exists mod_crm_leads_e_logic on public.mod_crm_leads;
create trigger mod_crm_leads_e_logic
  before update on public.mod_crm_leads
  for each row execute function public.mod_crm_lead_logic();
drop trigger if exists mod_crm_leads_history on public.mod_crm_leads;
create trigger mod_crm_leads_history
  after update on public.mod_crm_leads
  for each row execute function public.mod_crm_track_history('lead', 'status', 'owner_id', 'company', 'rating');
drop trigger if exists mod_crm_leads_outbox on public.mod_crm_leads;
create trigger mod_crm_leads_outbox
  after insert or update or delete on public.mod_crm_leads
  for each row execute function public.mod_crm_enqueue_change('lead');
drop trigger if exists mod_crm_leads_assigned on public.mod_crm_leads;
create trigger mod_crm_leads_assigned
  after insert or update on public.mod_crm_leads
  for each row execute function public.mod_crm_notify_assignment('lead');
drop trigger if exists mod_crm_opportunities_a_stamp on public.mod_crm_opportunities;
create trigger mod_crm_opportunities_a_stamp
  before insert or update on public.mod_crm_opportunities
  for each row execute function public.mod_crm_stamp();
drop trigger if exists mod_crm_opportunities_b_protect on public.mod_crm_opportunities;
create trigger mod_crm_opportunities_b_protect
  before insert or update on public.mod_crm_opportunities
  for each row execute function public.mod_crm_protect();
drop trigger if exists mod_crm_opportunities_c_picklists on public.mod_crm_opportunities;
create trigger mod_crm_opportunities_c_picklists
  before insert or update on public.mod_crm_opportunities
  for each row execute function public.mod_crm_validate_picklists('opportunity', 'stage_name', 'type', 'lead_source', 'forecast_category_name');
drop trigger if exists mod_crm_opportunities_d_custom_fields on public.mod_crm_opportunities;
create trigger mod_crm_opportunities_d_custom_fields
  before insert or update on public.mod_crm_opportunities
  for each row execute function public.mod_crm_validate_custom_fields('opportunity');
drop trigger if exists mod_crm_opportunities_e_logic on public.mod_crm_opportunities;
create trigger mod_crm_opportunities_e_logic
  before insert or update on public.mod_crm_opportunities
  for each row execute function public.mod_crm_opportunity_logic();
drop trigger if exists mod_crm_opportunities_history on public.mod_crm_opportunities;
create trigger mod_crm_opportunities_history
  after update on public.mod_crm_opportunities
  for each row execute function public.mod_crm_track_history('opportunity', 'stage_name', 'amount', 'close_date', 'owner_id', 'probability', 'next_step');
drop trigger if exists mod_crm_opportunities_outbox on public.mod_crm_opportunities;
create trigger mod_crm_opportunities_outbox
  after insert or update or delete on public.mod_crm_opportunities
  for each row execute function public.mod_crm_enqueue_change('opportunity');
drop trigger if exists mod_crm_opportunities_assigned on public.mod_crm_opportunities;
create trigger mod_crm_opportunities_assigned
  after insert or update on public.mod_crm_opportunities
  for each row execute function public.mod_crm_notify_assignment('opportunity');
drop trigger if exists mod_crm_tasks_a_stamp on public.mod_crm_tasks;
create trigger mod_crm_tasks_a_stamp
  before insert or update on public.mod_crm_tasks
  for each row execute function public.mod_crm_stamp();
drop trigger if exists mod_crm_tasks_b_protect on public.mod_crm_tasks;
create trigger mod_crm_tasks_b_protect
  before insert or update on public.mod_crm_tasks
  for each row execute function public.mod_crm_protect();
drop trigger if exists mod_crm_tasks_c_picklists on public.mod_crm_tasks;
create trigger mod_crm_tasks_c_picklists
  before insert or update on public.mod_crm_tasks
  for each row execute function public.mod_crm_validate_picklists('task', 'status', 'priority', 'type');
drop trigger if exists mod_crm_tasks_d_custom_fields on public.mod_crm_tasks;
create trigger mod_crm_tasks_d_custom_fields
  before insert or update on public.mod_crm_tasks
  for each row execute function public.mod_crm_validate_custom_fields('task');
drop trigger if exists mod_crm_tasks_e_logic on public.mod_crm_tasks;
create trigger mod_crm_tasks_e_logic
  before insert or update on public.mod_crm_tasks
  for each row execute function public.mod_crm_task_logic();
drop trigger if exists mod_crm_tasks_history on public.mod_crm_tasks;
create trigger mod_crm_tasks_history
  after update on public.mod_crm_tasks
  for each row execute function public.mod_crm_track_history('task', 'status', 'owner_id', 'activity_date');
drop trigger if exists mod_crm_tasks_outbox on public.mod_crm_tasks;
create trigger mod_crm_tasks_outbox
  after insert or update or delete on public.mod_crm_tasks
  for each row execute function public.mod_crm_enqueue_change('task');
drop trigger if exists mod_crm_tasks_assigned on public.mod_crm_tasks;
create trigger mod_crm_tasks_assigned
  after insert or update on public.mod_crm_tasks
  for each row execute function public.mod_crm_notify_assignment('task');
drop trigger if exists mod_crm_events_a_stamp on public.mod_crm_events;
create trigger mod_crm_events_a_stamp
  before insert or update on public.mod_crm_events
  for each row execute function public.mod_crm_stamp();
drop trigger if exists mod_crm_events_b_protect on public.mod_crm_events;
create trigger mod_crm_events_b_protect
  before insert or update on public.mod_crm_events
  for each row execute function public.mod_crm_protect();
drop trigger if exists mod_crm_events_c_picklists on public.mod_crm_events;
create trigger mod_crm_events_c_picklists
  before insert or update on public.mod_crm_events
  for each row execute function public.mod_crm_validate_picklists('event', 'type');
drop trigger if exists mod_crm_events_d_custom_fields on public.mod_crm_events;
create trigger mod_crm_events_d_custom_fields
  before insert or update on public.mod_crm_events
  for each row execute function public.mod_crm_validate_custom_fields('event');
drop trigger if exists mod_crm_events_e_logic on public.mod_crm_events;
create trigger mod_crm_events_e_logic
  before insert or update on public.mod_crm_events
  for each row execute function public.mod_crm_event_logic();
drop trigger if exists mod_crm_events_outbox on public.mod_crm_events;
create trigger mod_crm_events_outbox
  after insert or update or delete on public.mod_crm_events
  for each row execute function public.mod_crm_enqueue_change('event');
drop trigger if exists mod_crm_notes_a_stamp on public.mod_crm_notes;
create trigger mod_crm_notes_a_stamp
  before insert or update on public.mod_crm_notes
  for each row execute function public.mod_crm_stamp();
drop trigger if exists mod_crm_notes_b_protect on public.mod_crm_notes;
create trigger mod_crm_notes_b_protect
  before insert or update on public.mod_crm_notes
  for each row execute function public.mod_crm_protect();
drop trigger if exists mod_crm_notes_d_custom_fields on public.mod_crm_notes;
create trigger mod_crm_notes_d_custom_fields
  before insert or update on public.mod_crm_notes
  for each row execute function public.mod_crm_validate_custom_fields('note');
drop trigger if exists mod_crm_notes_outbox on public.mod_crm_notes;
create trigger mod_crm_notes_outbox
  after insert or update or delete on public.mod_crm_notes
  for each row execute function public.mod_crm_enqueue_change('note');
drop trigger if exists mod_crm_tasks_relations on public.mod_crm_tasks;
create trigger mod_crm_tasks_relations
  after insert or update on public.mod_crm_tasks
  for each row execute function public.mod_crm_activity_relations_sync('task');
drop trigger if exists mod_crm_events_relations on public.mod_crm_events;
create trigger mod_crm_events_relations
  after insert or update on public.mod_crm_events
  for each row execute function public.mod_crm_activity_relations_sync('event');
drop trigger if exists mod_crm_notes_relations on public.mod_crm_notes;
create trigger mod_crm_notes_relations
  after insert or update on public.mod_crm_notes
  for each row execute function public.mod_crm_activity_relations_sync('note');
drop trigger if exists mod_crm_email_messages_relations on public.mod_crm_email_messages;
create trigger mod_crm_email_messages_relations
  after insert or update on public.mod_crm_email_messages
  for each row execute function public.mod_crm_activity_relations_sync('email');
drop trigger if exists mod_crm_email_messages_touch on public.mod_crm_email_messages;
create trigger mod_crm_email_messages_touch
  before update on public.mod_crm_email_messages
  for each row execute function public.mod_crm_touch();
drop trigger if exists mod_crm_associations_validate on public.mod_crm_associations;
create trigger mod_crm_associations_validate
  before insert or update on public.mod_crm_associations
  for each row execute function public.mod_crm_validate_association();
drop trigger if exists mod_crm_settings_touch on public.mod_crm_settings;
create trigger mod_crm_settings_touch
  before update on public.mod_crm_settings
  for each row execute function public.mod_crm_touch();
