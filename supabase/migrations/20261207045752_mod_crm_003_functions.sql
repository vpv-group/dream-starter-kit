-- Dream CRM — RPCs. Invoker functions run under the caller's RLS; definer
-- functions check permissions explicitly with mod_crm_role()/mod_crm_can().

-- ============================================================================
-- Workspace helpers
-- ============================================================================

-- Is `_user` a person of this CRM (the personal CRM's owner, or a member of
-- the workspace)?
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
            or exists (select 1 from public.memberships m where m.org_id = s.org_id and m.user_id = _user))
  );
$$;

-- The people of a CRM with their CRM role: the owner of a personal CRM, or
-- the workspace's members (the kit's workspace_members()) with any CRM role
-- override an admin set.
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

create or replace function public.mod_crm_audit(
  _scope uuid, _action text, _object text default null, _record uuid default null, _details jsonb default '{}'
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if public.mod_crm_role(_scope) is null and not public.mod_crm_internal() then
    return;
  end if;
  insert into public.mod_crm_audit_log (scope_id, actor_id, action, object, record_id, details)
  values (_scope, (select auth.uid()), _action, _object, _record, coalesce(_details, '{}'));
end;
$$;

-- Insert a system timeline item once per (source, source_id).
create or replace function public.mod_crm_log_event(
  _scope uuid, _kind text, _title text, _body text, _url text,
  _contact uuid, _account uuid, _lead uuid, _source text, _source_id text,
  _at timestamptz default now(), _data jsonb default '{}', _opportunity uuid default null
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
    (scope_id, kind, title, body, url, occurred_at, contact_id, account_id, lead_id, opportunity_id, source, source_id, data)
  values (_scope, _kind, _title, _body, _url, coalesce(_at, now()), _contact, _account, _lead, _opportunity,
          _source, _source_id, coalesce(_data, '{}'))
  on conflict (scope_id, source, source_id) do nothing;
end;
$$;

-- Next owner for round-robin assignment (advances the cursor).
create or replace function public.mod_crm_round_robin_next(_scope uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  ids uuid[];
  cur int;
  pick uuid;
begin
  if not public.mod_crm_internal() and public.mod_crm_role(_scope) is null then
    raise exception 'Not a CRM member' using errcode = '42501';
  end if;
  select w.round_robin_user_ids, w.round_robin_cursor into ids, cur
    from public.mod_crm_settings w where w.scope_id = _scope for update;
  if ids is null or coalesce(array_length(ids, 1), 0) = 0 then
    select w.default_owner_id into pick from public.mod_crm_settings w where w.scope_id = _scope;
    return pick;
  end if;
  pick := ids[(cur % array_length(ids, 1)) + 1];
  update public.mod_crm_settings set round_robin_cursor = cur + 1 where scope_id = _scope;
  return pick;
end;
$$;

-- ============================================================================
-- Lead conversion (Salesforce default field mapping)
-- ============================================================================

create or replace function public.mod_crm_convert_lead(
  _lead uuid,
  _account_id uuid default null,
  _account_name text default null,
  _contact_id uuid default null,
  _create_opportunity boolean default true,
  _opportunity_name text default null,
  _owner uuid default null,
  _converted_status text default null
)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  l public.mod_crm_leads;
  acc uuid := _account_id;
  con uuid := _contact_id;
  opp uuid;
  own uuid;
  stage text;
  conv_status text;
begin
  select * into l from public.mod_crm_leads where id = _lead for update;
  if not found then
    raise exception 'Lead not found' using errcode = 'P0002';
  end if;
  if l.is_converted then
    raise exception 'This lead is already converted' using errcode = '23514';
  end if;
  own := coalesce(_owner, l.owner_id, (select auth.uid()));
  perform set_config('mod_crm.converting', 'on', true);

  if acc is null then
    insert into public.mod_crm_accounts (scope_id, owner_id, name, website, phone, industry,
      annual_revenue, number_of_employees, account_source, description,
      billing_street, billing_city, billing_state, billing_postal_code, billing_country, is_sample)
    values (l.scope_id, own, coalesce(nullif(_account_name, ''), l.company), l.website, l.phone, l.industry,
      l.annual_revenue, l.number_of_employees, l.lead_source, null,
      l.street, l.city, l.state, l.postal_code, l.country, l.is_sample)
    returning id into acc;
  end if;

  if con is null then
    insert into public.mod_crm_contacts (scope_id, owner_id, account_id, salutation, first_name,
      middle_name, last_name, suffix, title, email, phone, mobile_phone, fax, lead_source,
      description, has_opted_out_of_email, has_opted_out_of_fax,
      mailing_street, mailing_city, mailing_state, mailing_postal_code, mailing_country, is_sample)
    values (l.scope_id, own, acc, l.salutation, l.first_name, l.middle_name, l.last_name, l.suffix,
      l.title, l.email, l.phone, l.mobile_phone, l.fax, l.lead_source, l.description,
      l.has_opted_out_of_email, l.has_opted_out_of_fax,
      l.street, l.city, l.state, l.postal_code, l.country, l.is_sample)
    returning id into con;
  else
    update public.mod_crm_contacts set account_id = coalesce(account_id, acc) where id = con;
  end if;

  if _create_opportunity then
    select p.value into stage from public.mod_crm_picklist_values p
      join public.mod_crm_pipelines pl on pl.id = p.pipeline_id and pl.is_default
     where p.scope_id = l.scope_id and p.object = 'opportunity' and p.field = 'stage_name'
       and p.is_active and not p.is_closed
     order by p.sort_order limit 1;
    if stage is null then
      select p.value into stage from public.mod_crm_picklist_values p
       where p.scope_id = l.scope_id and p.object = 'opportunity' and p.field = 'stage_name'
         and p.is_active and not p.is_closed
       order by p.sort_order limit 1;
    end if;
    insert into public.mod_crm_opportunities (scope_id, owner_id, name, account_id, contact_id,
      close_date, stage_name, lead_source, is_sample)
    values (l.scope_id, own, coalesce(nullif(_opportunity_name, ''), l.company), acc, con,
      current_date + 30, coalesce(stage, 'Qualify'), l.lead_source, l.is_sample)
    returning id into opp;
  end if;

  -- Move the lead's activity to the contact.
  update public.mod_crm_tasks set lead_id = null, contact_id = con where lead_id = l.id;
  update public.mod_crm_events set lead_id = null, contact_id = con where lead_id = l.id;
  update public.mod_crm_notes set lead_id = null, contact_id = con where lead_id = l.id;
  update public.mod_crm_email_messages set lead_id = null, contact_id = con where lead_id = l.id;
  insert into public.mod_crm_activity_relations (scope_id, activity_type, activity_id, record_object, record_id)
  select r.scope_id, r.activity_type, r.activity_id, 'contact', con
    from public.mod_crm_activity_relations r
   where r.record_object = 'lead' and r.record_id = l.id
  on conflict do nothing;
  update public.mod_crm_activity_events set contact_id = con, account_id = coalesce(account_id, acc)
   where lead_id = l.id;
  update public.mod_crm_associations set from_object = 'contact', from_id = con
   where from_object = 'lead' and from_id = l.id
     and not (to_object = 'contact' and to_id = con);
  update public.mod_crm_associations set to_object = 'contact', to_id = con
   where to_object = 'lead' and to_id = l.id
     and not (from_object = 'contact' and from_id = con);

  select p.value into conv_status from public.mod_crm_picklist_values p
   where p.scope_id = l.scope_id and p.object = 'lead' and p.field = 'status' and p.is_converted and p.is_active
   order by (p.value = _converted_status) desc, p.sort_order limit 1;

  update public.mod_crm_leads
     set is_converted = true,
         converted_date = current_date,
         converted_account_id = acc,
         converted_contact_id = con,
         converted_opportunity_id = opp,
         status = coalesce(conv_status, 'Qualified')
   where id = l.id;

  perform public.mod_crm_log_event(l.scope_id, 'lead_converted', 'Lead converted',
    l.name || ' → contact' || case when opp is not null then ', account and opportunity' else ' and account' end,
    '/a/crm/contacts/' || con, con, acc, l.id, 'convert', l.id::text);
  perform set_config('mod_crm.converting', 'off', true);
  return jsonb_build_object('account_id', acc, 'contact_id', con, 'opportunity_id', opp);
end;
$$;

-- ============================================================================
-- Search (⌘K), recently viewed
-- ============================================================================

create or replace function public.mod_crm_search(_scope uuid, _q text, _limit int default 5)
returns table (object text, id uuid, title text, subtitle text, badge text, score real)
language sql
stable
set search_path = ''
as $$
  with q as (select lower(trim(_q)) as t)
  (select 'account', a.id, a.name, concat_ws(' · ', a.type, a.billing_city),
          case when a.linked_org_id is not null then 'Signed up' end,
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
    order by 6 desc limit _limit);
$$;

create or replace function public.mod_crm_mark_viewed(_scope uuid, _object text, _id uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  org uuid := case when public.mod_crm_role(_scope) is not null then _scope end;
begin
  if org is null then
    return;
  end if;
  insert into public.mod_crm_recent_items (user_id, scope_id, object, record_id, viewed_at)
  values ((select auth.uid()), org, _object, _id, now())
  on conflict (user_id, object, record_id) do update set viewed_at = excluded.viewed_at;
  if _object = 'lead' then
    update public.mod_crm_leads set is_unread_by_owner = false
     where id = _id and owner_id = (select auth.uid()) and is_unread_by_owner;
  end if;
end;
$$;

-- ============================================================================
-- Bulk actions
-- ============================================================================

create or replace function public.mod_crm_set_owner(_scope uuid, _object text, _ids uuid[], _owner uuid)
returns int
language plpgsql
set search_path = ''
as $$
declare
  n int;
  org uuid := case when public.mod_crm_role(_scope) is not null then _scope end;
begin
  if _object not in ('account', 'contact', 'lead', 'opportunity', 'task', 'event', 'note') then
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

-- Bulk edit one picklist field (the selection bar's Edit action).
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
-- Timeline (record page activity feed; accounts roll up their contacts)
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
                              'source', m.source, 'kind', m.email_kind)
      from public.mod_crm_email_messages m join acts a on a.activity_type = 'email' and a.activity_id = m.id
     where m.deleted_at is null
    union all
    select ev.kind, ev.id, ev.occurred_at, ev.title, ev.body, null, null,
           jsonb_build_object('url', ev.url, 'source', ev.source) || ev.data
      from public.mod_crm_activity_events ev
     where (ev.contact_id in (select rid from targets where obj = 'contact'))
        or (_object = 'account' and ev.account_id = _id)
        or (_object = 'lead' and ev.lead_id = _id)
        or (_object = 'opportunity' and ev.opportunity_id = _id)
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
-- Dashboard (CRM home) — one round trip
-- ============================================================================

create or replace function public.mod_crm_dashboard(_scope uuid, _from date, _to date)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  org uuid := case when public.mod_crm_role(_scope) is not null then _scope end;
  w public.mod_crm_settings;
  span int := greatest(1, _to - _from + 1);
  pfrom date := _from - span;
  pto date := _from - 1;
  q_start date;
  q_end date;
  m int;
  result jsonb;
begin
  if org is null then
    return null;
  end if;
  select * into w from public.mod_crm_settings where scope_id = org;
  -- Current fiscal quarter.
  m := ((extract(month from current_date)::int - w.fiscal_year_start_month + 12) % 12);
  q_start := (date_trunc('month', current_date) - make_interval(months => m % 3))::date;
  q_end := (q_start + interval '3 months' - interval '1 day')::date;

  select jsonb_build_object(
    'quarter', jsonb_build_object(
      'start', q_start, 'end', q_end, 'target', w.quarterly_target,
      'won', (select coalesce(sum(amount), 0) from public.mod_crm_opportunities
               where scope_id = org and deleted_at is null and is_won and close_date between q_start and q_end)),
    'customers', jsonb_build_object(
      'value', (select count(*) from public.mod_crm_accounts where scope_id = org and deleted_at is null and type like 'Customer%'),
      'previous', (select count(*) from public.mod_crm_accounts where scope_id = org and deleted_at is null and type like 'Customer%'
                    and created_at::date < _from)),
    'signups', jsonb_build_object(
      'value', (select count(*) from public.mod_crm_contacts where scope_id = org and linked_user_id is not null
                 and signed_up_at::date between _from and _to),
      'previous', (select count(*) from public.mod_crm_contacts where scope_id = org and linked_user_id is not null
                    and signed_up_at::date between pfrom and pto)),
    'open_deals', jsonb_build_object(
      'value', (select count(*) from public.mod_crm_opportunities where scope_id = org and deleted_at is null and not is_closed),
      'previous', (select count(*) from public.mod_crm_opportunities where scope_id = org and deleted_at is null
                    and created_at::date <= pto and (not is_closed or last_stage_change_date::date > pto))),
    'revenue_won', jsonb_build_object(
      'value', (select coalesce(sum(amount), 0) from public.mod_crm_opportunities
                 where scope_id = org and deleted_at is null and is_won and close_date between _from and _to),
      'previous', (select coalesce(sum(amount), 0) from public.mod_crm_opportunities
                    where scope_id = org and deleted_at is null and is_won and close_date between pfrom and pto)),
    'pipeline', (select coalesce(jsonb_agg(s order by s.sort_order), '[]') from (
        select p.value as stage, p.label, p.tone, p.sort_order, p.is_closed, p.is_won,
               count(o.id) as deals, coalesce(sum(o.amount), 0) as amount,
               coalesce(sum(o.expected_revenue), 0) as expected
          from public.mod_crm_picklist_values p
          join public.mod_crm_pipelines pl on pl.id = p.pipeline_id and pl.is_default
          left join public.mod_crm_opportunities o
            on o.stage_name = p.value and o.deleted_at is null and o.pipeline_id = pl.id
           and (not o.is_closed or o.close_date between _from and _to)
         where p.scope_id = org and p.object = 'opportunity' and p.field = 'stage_name' and p.is_active
         group by p.value, p.label, p.tone, p.sort_order, p.is_closed, p.is_won) s),
    'leads_by_source', (select coalesce(jsonb_agg(s order by s.n desc), '[]') from (
        select coalesce(lead_source, 'Unknown') as source, count(*) as n
          from public.mod_crm_leads
         where scope_id = org and deleted_at is null and created_at::date between _from and _to
         group by 1) s),
    'tasks', jsonb_build_object(
      'overdue', (select count(*) from public.mod_crm_tasks where scope_id = org and deleted_at is null and not is_closed
                   and owner_id = (select auth.uid()) and activity_date < current_date),
      'today', (select count(*) from public.mod_crm_tasks where scope_id = org and deleted_at is null and not is_closed
                 and owner_id = (select auth.uid()) and activity_date = current_date),
      'week', (select count(*) from public.mod_crm_tasks where scope_id = org and deleted_at is null and not is_closed
                and owner_id = (select auth.uid()) and activity_date between current_date and current_date + 6)),
    'closing_this_week', (select count(*) from public.mod_crm_opportunities where scope_id = org and deleted_at is null
                           and not is_closed and owner_id = (select auth.uid())
                           and close_date between current_date and current_date + 6)
  ) into result;
  return result;
end;
$$;

-- ============================================================================
-- Reports (whitelisted, parameterised aggregation)
-- ============================================================================

-- _filters: [{"field": "stage_name", "op": "eq|neq|in|contains|gt|lt|gte|lte|empty|not_empty", "value": …}]
-- Fields are checked against the table's columns or the workspace's custom
-- field definitions (custom_fields->>'X__c'); values are bound, never inlined.
create or replace function public.mod_crm_run_report(
  _scope uuid,
  _object text,
  _filters jsonb default '[]',
  _group_by text[] default '{}',
  _aggregate text default 'count',
  _aggregate_field text default null,
  _date_field text default null,
  _from date default null,
  _to date default null,
  _limit int default 100
)
returns table (group1 text, group2 text, value numeric, records bigint)
language plpgsql
stable
set search_path = ''
as $$
declare
  tbl text := public.mod_crm_table_for(_object);
  org uuid := case when public.mod_crm_role(_scope) is not null then _scope end;
  where_sql text;
  params text[] := '{}';
  f jsonb;
  col text;
  g1 text := 'null';
  g2 text := 'null';
  agg text;
  i int := 0;
  sql text;
  cols text[];
  function_expr text;
begin
  if org is null then
    raise exception 'Not a CRM member' using errcode = '42501';
  end if;
  where_sql := format('deleted_at is null and scope_id = %L', org);
  if tbl is null or org is null then
    raise exception 'Unknown object %', _object;
  end if;
  if _aggregate not in ('count', 'sum', 'avg') then
    raise exception 'Unsupported aggregate %', _aggregate;
  end if;

  -- Resolve a field name to a safe SQL expression.
  -- Standard column → quoted identifier; custom field → custom_fields->>'X__c'.
  cols := array(select c.column_name::text from information_schema.columns c
                 where c.table_schema = 'public' and c.table_name = tbl);

  for f in select * from jsonb_array_elements(coalesce(_filters, '[]')) loop
    col := f ->> 'field';
    if col = any (cols) then
      function_expr := format('%I::text', col);
    elsif exists (select 1 from public.mod_crm_field_definitions d
                   where d.scope_id = org and d.object = _object and d.api_name = col) then
      function_expr := format('(custom_fields->>%L)', col);
    else
      raise exception 'Unknown field %', col using errcode = '23514';
    end if;
    i := i + 1;
    params := array_append(params, f ->> 'value');
    where_sql := where_sql || ' and ' || case f ->> 'op'
      when 'eq' then format('%s = $1[%s]', function_expr, i)
      when 'neq' then format('%s is distinct from $1[%s]', function_expr, i)
      when 'contains' then format('%s ilike ''%%'' || $1[%s] || ''%%''', function_expr, i)
      when 'in' then format('%s = any(string_to_array($1[%s], ''|''))', function_expr, i)
      when 'gt' then format('%s::numeric > $1[%s]::numeric', function_expr, i)
      when 'lt' then format('%s::numeric < $1[%s]::numeric', function_expr, i)
      when 'gte' then format('%s::numeric >= $1[%s]::numeric', function_expr, i)
      when 'lte' then format('%s::numeric <= $1[%s]::numeric', function_expr, i)
      when 'empty' then format('(%s is null or %s = '''')', function_expr, function_expr)
      when 'not_empty' then format('(%s is not null and %s <> '''')', function_expr, function_expr)
      else 'true' end;
  end loop;

  if _date_field is not null then
    if not (_date_field = any (cols)) then
      raise exception 'Unknown date field %', _date_field;
    end if;
    if _from is not null then
      where_sql := where_sql || format(' and %I::date >= %L::date', _date_field, _from);
    end if;
    if _to is not null then
      where_sql := where_sql || format(' and %I::date <= %L::date', _date_field, _to);
    end if;
  end if;

  if array_length(_group_by, 1) >= 1 then
    if _group_by[1] = any (cols) then
      g1 := format('coalesce(%I::text, ''—'')', _group_by[1]);
    elsif exists (select 1 from public.mod_crm_field_definitions d where d.scope_id = org and d.object = _object and d.api_name = _group_by[1]) then
      g1 := format('coalesce(custom_fields->>%L, ''—'')', _group_by[1]);
    else
      raise exception 'Unknown group field %', _group_by[1];
    end if;
  end if;
  if array_length(_group_by, 1) >= 2 then
    if _group_by[2] = any (cols) then
      g2 := format('coalesce(%I::text, ''—'')', _group_by[2]);
    else
      raise exception 'Unknown group field %', _group_by[2];
    end if;
  end if;

  if _aggregate = 'count' then
    agg := 'count(*)::numeric';
  else
    if _aggregate_field is null or not (_aggregate_field = any (cols)) then
      raise exception 'Unknown aggregate field %', _aggregate_field;
    end if;
    agg := format('coalesce(%s(%I)::numeric, 0)', _aggregate, _aggregate_field);
  end if;

  sql := format('select %s as g1, %s as g2, %s as v, count(*) as n from public.%I where %s group by 1, 2 order by 3 desc limit %s',
                g1, g2, agg, tbl, where_sql, greatest(1, least(_limit, 500)));
  return query execute sql using params;
end;
$$;

-- ============================================================================
-- Merge (pick a master; children move to it; losers go to the Recycle Bin)
-- ============================================================================

create or replace function public.mod_crm_merge(_object text, _master uuid, _losers uuid[], _values jsonb default '{}')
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
begin
  if _object not in ('account', 'contact', 'lead') then
    raise exception 'Merge supports accounts, contacts and leads';
  end if;
  execute format('select scope_id, owner_id from public.%I where id = $1 and deleted_at is null', tbl)
    into org, owner_m using _master;
  if org is null or not public.mod_crm_can(org, _object, 'write', owner_m) then
    raise exception 'You can''t edit the master record' using errcode = '42501';
  end if;

  foreach loser in array _losers loop
    continue when loser = _master;
    found_l := false;
    execute format('select owner_id, true from public.%I where id = $1 and scope_id = $2 and deleted_at is null', tbl)
      into owner_l, found_l using loser, org;
    if not coalesce(found_l, false)
       or (not public.mod_crm_can(org, _object, 'delete', owner_l)
           and public.mod_crm_role(org) not in ('admin', 'manager')) then
      raise exception 'You can''t merge one of the selected records' using errcode = '42501';
    end if;

    execute format('select jsonb_build_object(''id'', id, ''sf_id'', sf_id, ''hs_object_id'', hs_object_id) from public.%I where id = $1', tbl)
      into ids using loser;

    if _object = 'contact' then
      update public.mod_crm_opportunities set contact_id = _master where contact_id = loser;
      update public.mod_crm_tasks set contact_id = _master where contact_id = loser;
      update public.mod_crm_events set contact_id = _master where contact_id = loser;
      update public.mod_crm_notes set contact_id = _master where contact_id = loser;
      update public.mod_crm_email_messages set contact_id = _master where contact_id = loser;
      update public.mod_crm_activity_events set contact_id = _master where contact_id = loser;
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

  if _values is not null and _values <> '{}'::jsonb then
    execute format('update public.%I t set (%s) = (select %s from jsonb_populate_record(null::public.%I, $1)) where id = $2',
      tbl,
      (select string_agg(format('%I', k), ', ') from jsonb_object_keys(_values) k
        where k not in ('id', 'scope_id', 'created_at', 'created_by', 'linked_user_id', 'linked_org_id', 'name', 'deleted_at')),
      (select string_agg(format('%I', k), ', ') from jsonb_object_keys(_values) k
        where k not in ('id', 'scope_id', 'created_at', 'created_by', 'linked_user_id', 'linked_org_id', 'name', 'deleted_at')),
      tbl)
      using _values, _master;
  end if;

  perform public.mod_crm_audit(org, 'record.merge', _object, _master,
    jsonb_build_object('losers', to_jsonb(_losers)));
  return _master;
end;
$$;

-- ============================================================================
-- Privacy: delete a person's data (admins) and remember not to recreate it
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
  perform public.mod_crm_audit(org, 'privacy.delete_person', _object, _id, '{}');
end;
$$;

-- ============================================================================
-- Customer billing (the billing module, when installed)
-- ============================================================================

create or replace function public.mod_crm_refresh_billing(_scope uuid default null)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  org uuid := coalesce(_scope, (select w.scope_id from public.mod_crm_settings w where w.receives_signups));
  n int := 0;
  r record;
  prev text;
begin
  if org is null or to_regclass('public.mod_billing_subscriptions') is null then
    return 0;
  end if;
  if not public.mod_crm_internal() and public.mod_crm_role(org) is null then
    return 0;
  end if;
  for r in execute $q$
    select distinct on (s.user_id) s.user_id, s.status, s.created_at,
           coalesce(pr.name, s.price_id) as plan,
           case when p.unit_amount is null then null
                when p.interval = 'year' then p.unit_amount / 100.0 / 12 * coalesce(s.quantity, 1)
                when p.interval = 'month' then p.unit_amount / 100.0 * coalesce(s.quantity, 1)
                else null end as mrr
      from public.mod_billing_subscriptions s
      left join public.mod_billing_prices p on p.id = s.price_id
      left join public.mod_billing_products pr on pr.id = p.product_id
     order by s.user_id, (s.status in ('active', 'trialing')) desc, s.created_at desc
  $q$ loop
    for prev in
      update public.mod_crm_contacts c
         set billing_plan = r.plan, billing_status = r.status,
             billing_mrr = case when r.status in ('active', 'trialing') then r.mrr else 0 end,
             billing_since = coalesce(c.billing_since, r.created_at)
       where c.scope_id = org and c.linked_user_id = r.user_id
         and (c.billing_status is distinct from r.status or c.billing_plan is distinct from r.plan)
      returning c.id::text
    loop
      n := n + 1;
      perform public.mod_crm_log_event(org,
        case when r.status in ('active', 'trialing') then 'subscribed'
             when r.status in ('past_due', 'unpaid') then 'payment_failed'
             when r.status = 'canceled' then 'cancelled' else 'billing' end,
        case when r.status in ('active', 'trialing') then 'Subscribed to ' || r.plan
             when r.status in ('past_due', 'unpaid') then 'Payment failed'
             when r.status = 'canceled' then 'Subscription cancelled' else 'Billing: ' || r.status end,
        r.plan, null, prev::uuid, null, null, 'billing', prev || ':' || r.status || ':' || r.plan);
    end loop;
  end loop;

  -- Roll subscriptions up to accounts and mark paying customers.
  update public.mod_crm_accounts a
     set billing_mrr = s.mrr, billing_status = s.status, billing_plan = s.plan,
         billing_since = coalesce(a.billing_since, s.since),
         type = case when s.status = 'active' and coalesce(a.type, 'Prospect') in ('Prospect', '') then 'Customer - Direct' else a.type end
    from (
      select c.account_id, sum(coalesce(c.billing_mrr, 0)) as mrr,
             case when bool_or(c.billing_status in ('active', 'trialing')) then 'active' else max(c.billing_status) end as status,
             max(c.billing_plan) as plan, min(c.billing_since) as since
        from public.mod_crm_contacts c
       where c.scope_id = org and c.account_id is not null and c.billing_status is not null
       group by c.account_id
    ) s
   where a.id = s.account_id
     and (a.billing_mrr is distinct from s.mrr or a.billing_status is distinct from s.status);

  -- One Closed Won opportunity per newly paying account.
  insert into public.mod_crm_opportunities (scope_id, owner_id, name, account_id, amount, close_date, stage_name)
  select a.scope_id, coalesce(a.owner_id, w.default_owner_id), a.name || ' — ' || a.billing_plan,
         a.id, round(a.billing_mrr * 12, 2), coalesce(a.billing_since::date, current_date),
         coalesce((select p.value from public.mod_crm_picklist_values p
                    where p.scope_id = a.scope_id and p.object = 'opportunity' and p.field = 'stage_name' and p.is_won
                    order by p.sort_order limit 1), 'Closed Won')
    from public.mod_crm_accounts a
    join public.mod_crm_settings w on w.scope_id = a.scope_id
   where a.scope_id = org and a.billing_status = 'active' and a.billing_plan is not null
     and not exists (select 1 from public.mod_crm_opportunities o
                      where o.account_id = a.id and o.is_won and o.name = a.name || ' — ' || a.billing_plan);
  return n;
end;
$$;

-- ============================================================================
-- Housekeeping (cron, service role)
-- ============================================================================

create or replace function public.mod_crm_purge(_scope uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  w public.mod_crm_settings;
  a int := 0; b int := 0; c int := 0; n int;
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
  return jsonb_build_object('auth_emails', a, 'sign_ins', b, 'recycle_bin_accounts', c);
end;
$$;

-- Lease connections due for Google sync (service role only).
create or replace function public.mod_crm_sync_claim(_limit int default 10)
returns setof public.mod_crm_sync_connections
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.role()) is distinct from 'service_role' then
    raise exception 'service role only' using errcode = '42501';
  end if;
  return query
  update public.mod_crm_sync_connections c
     set locked_until = now() + interval '5 minutes'
   where c.id in (
     select x.id from public.mod_crm_sync_connections x
       where public.mod_crm_scope_has_member(x.scope_id, x.user_id)
        and x.status = 'active' and x.next_sync_at <= now()
        and (x.locked_until is null or x.locked_until < now())
      order by x.next_sync_at
      limit _limit
      for update of x skip locked)
  returning c.*;
end;
$$;
