-- ============================================================================
-- 1.6.0 — SQL behind the CRM's MCP tools (src/server/mcp). The tools act as
-- the signed-in staff member (kit ≥ 2.14 `ctx.asCaller()`), so everything
-- here is SECURITY INVOKER: RLS, mod_crm_can, the protect / validation
-- triggers and the created_by / updated_by stamps apply exactly as in the UI.
--
--   mod_crm_current_scope()        which CRM the caller works in, read-only
--                                  (mod_crm_ensure_scope creates one; this
--                                  never writes)
--   mod_crm_account_overview(id)   everything about one account in one call
--   mod_crm_report(...)            count / sum / avg grouped by a picklist,
--                                  owner or month, with allow-listed fields
--   mod_crm_set_owner_each(...)    mod_crm_set_owner with a result per id
--   mod_crm_bulk_update_each(...)  mod_crm_bulk_update with a result per id
--   mod_crm_delete_case_comment()  soft-delete a case comment (the one
--                                  SECURITY DEFINER function; see below)
--
-- Expand only: new functions, nothing dropped or changed. 1.5.x code keeps
-- calling mod_crm_set_owner / mod_crm_bulk_update.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Which CRM: the same choice as mod_crm_ensure_scope (staff → the company
-- CRM; others → the workspace's or their personal CRM), without creating
-- anything. Null when the caller has no CRM yet or no access.
-- ----------------------------------------------------------------------------
create or replace function public.mod_crm_current_scope(_org uuid default null)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  staff boolean := public.mod_crm_is_staff();
  scope uuid;
  s public.mod_crm_settings;
begin
  if me is null or coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false)
     or not public.mod_crm_access_ok() then
    return null;
  end if;
  if staff then
    scope := public.mod_crm_company_scope();
  else
    if _org is not null and not public.is_org_member(_org) then
      return null;
    end if;
    scope := coalesce(_org, me);
  end if;
  if scope is null then
    return null;
  end if;
  -- Read under RLS: a CRM the caller can't see isn't theirs.
  select * into s from public.mod_crm_settings w where w.scope_id = scope;
  if not found then
    return null;
  end if;
  return jsonb_build_object(
    'scope_id', s.scope_id,
    'org_id', s.org_id,
    'personal', s.org_id is null and not s.receives_signups,
    'company', s.receives_signups,
    'access', public.mod_crm_access_mode(),
    'role', public.mod_crm_role(s.scope_id),
    'is_staff', staff,
    'currency', s.currency_iso_code,
    'fiscal_year_start_month', s.fiscal_year_start_month,
    'quarterly_target', s.quarterly_target,
    'default_owner_id', s.default_owner_id,
    'visibility', s.visibility
  );
end;
$$;

-- ----------------------------------------------------------------------------
-- One account with what surrounds it. Every part is read under the caller's
-- RLS (private records, the Recycle Bin and visibility apply), so the same
-- call is safe for any caller the database lets read the account. Null when
-- the account isn't visible.
-- ----------------------------------------------------------------------------
create or replace function public.mod_crm_account_overview(_account uuid)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  a public.mod_crm_accounts;
  contact_ids uuid[];
  opp_ids uuid[];
begin
  select * into a from public.mod_crm_accounts x where x.id = _account and x.deleted_at is null;
  if not found then
    return null;
  end if;
  select coalesce(array_agg(c.id), '{}') into contact_ids
    from public.mod_crm_contacts c
   where c.scope_id = a.scope_id and c.account_id = a.id and c.deleted_at is null;
  select coalesce(array_agg(o.id), '{}') into opp_ids
    from public.mod_crm_opportunities o
   where o.scope_id = a.scope_id and o.account_id = a.id and o.deleted_at is null;

  return jsonb_build_object(
    'account', to_jsonb(a) - 'hs_properties' - 'org_id' - 'user_id',
    'parent', (
      select jsonb_build_object('id', p.id, 'name', p.name, 'type', p.type)
        from public.mod_crm_accounts p
       where p.scope_id = a.scope_id and p.id = a.parent_id and p.deleted_at is null),
    'children', coalesce((
      select jsonb_agg(jsonb_build_object('id', ch.id, 'name', ch.name, 'type', ch.type) order by ch.name)
        from (select x.id, x.name, x.type from public.mod_crm_accounts x
               where x.scope_id = a.scope_id and x.parent_id = a.id and x.deleted_at is null
               order by x.name limit 50) ch), '[]'),
    'contacts', jsonb_build_object(
      'total', cardinality(contact_ids),
      'items', coalesce((
        select jsonb_agg(to_jsonb(c) order by c.name)
          from (select x.id, x.name, x.title, x.email, x.phone, x.owner_id, x.linked_user_id,
                       x.signed_up_at, x.last_active_at, x.billing_status
                  from public.mod_crm_contacts x
                 where x.id = any(contact_ids)
                 order by x.name limit 50) c), '[]')),
    'opportunities', jsonb_build_object(
      'open', coalesce((
        select jsonb_agg(to_jsonb(o) order by o.close_date nulls last, o.name)
          from (select x.id, x.name, x.stage_name, x.amount, x.probability, x.expected_revenue,
                       x.close_date, x.owner_id, x.next_step
                  from public.mod_crm_opportunities x
                 where x.id = any(opp_ids) and not x.is_closed
                 order by x.close_date nulls last, x.name limit 25) o), '[]'),
      'recent_closed', coalesce((
        select jsonb_agg(to_jsonb(o) order by o.close_date desc nulls last)
          from (select x.id, x.name, x.stage_name, x.amount, x.is_won, x.close_date, x.owner_id
                  from public.mod_crm_opportunities x
                 where x.id = any(opp_ids) and x.is_closed
                 order by x.close_date desc nulls last limit 10) o), '[]'),
      'totals', (
        select jsonb_build_object(
                 'open_count', count(*) filter (where not x.is_closed),
                 'open_amount', coalesce(sum(x.amount) filter (where not x.is_closed), 0),
                 'open_expected', coalesce(sum(x.expected_revenue) filter (where not x.is_closed), 0),
                 'won_count', count(*) filter (where x.is_won),
                 'won_amount', coalesce(sum(x.amount) filter (where x.is_won), 0),
                 'lost_count', count(*) filter (where x.is_closed and not x.is_won))
          from public.mod_crm_opportunities x
         where x.id = any(opp_ids))),
    'cases', jsonb_build_object(
      'open_total', (
        select count(*) from public.mod_crm_cases x
         where x.scope_id = a.scope_id and x.account_id = a.id and x.deleted_at is null and not x.is_closed),
      'open', coalesce((
        select jsonb_agg(to_jsonb(k) order by k.created_at desc)
          from (select x.id, x.case_number, x.subject, x.status, x.priority, x.is_escalated,
                       x.contact_id, x.owner_id, x.created_at
                  from public.mod_crm_cases x
                 where x.scope_id = a.scope_id and x.account_id = a.id
                   and x.deleted_at is null and not x.is_closed
                 order by x.created_at desc limit 25) k), '[]')),
    'tasks', jsonb_build_object(
      'open_total', (
        select count(*) from public.mod_crm_tasks x
         where x.scope_id = a.scope_id and x.deleted_at is null and not x.is_closed
           and (x.account_id = a.id or x.contact_id = any(contact_ids) or x.opportunity_id = any(opp_ids))),
      'open', coalesce((
        select jsonb_agg(to_jsonb(t) order by t.activity_date nulls last)
          from (select x.id, x.subject, x.status, x.priority, x.activity_date, x.owner_id,
                       x.contact_id, x.opportunity_id
                  from public.mod_crm_tasks x
                 where x.scope_id = a.scope_id and x.deleted_at is null and not x.is_closed
                   and (x.account_id = a.id or x.contact_id = any(contact_ids)
                        or x.opportunity_id = any(opp_ids))
                 order by x.activity_date nulls last limit 25) t), '[]')),
    'notes', coalesce((
      select jsonb_agg(to_jsonb(n) order by n.created_at desc)
        from (select x.id, x.title, left(x.body, 500) as body, x.owner_id, x.created_at
                from public.mod_crm_notes x
               where x.scope_id = a.scope_id and x.deleted_at is null
                 and (x.account_id = a.id or x.contact_id = any(contact_ids)
                      or x.opportunity_id = any(opp_ids))
               order by x.created_at desc limit 5) n), '[]'),
    'activity', coalesce((
      select jsonb_agg(to_jsonb(t))
        from public.mod_crm_timeline('account', a.id, 10) t), '[]'),
    'billing', jsonb_build_object(
      'plan', a.billing_plan, 'status', a.billing_status,
      'mrr', a.billing_mrr, 'since', a.billing_since),
    'signup', (
      select jsonb_build_object(
               'signed_up', a.linked_org_id is not null,
               'linked_org_id', a.linked_org_id,
               'product_users', count(*) filter (where c.linked_user_id is not null),
               'last_active_at', max(c.last_active_at))
        from public.mod_crm_contacts c
       where c.id = any(contact_ids)),
    'links', coalesce((
      select jsonb_agg(jsonb_build_object('module', l.module, 'label', l.label,
                                          'href_template', l.href_template) order by l.sort_order)
        from public.mod_crm_record_links l
       where l.object = 'account'), '[]')
  );
end;
$$;

-- ----------------------------------------------------------------------------
-- Reports: one number per group. Objects, measured fields, group-bys and
-- date fields are allow-listed; filters may use any column of the object
-- (looked up in the catalog, values passed as parameters) or an active
-- custom field. Invoker: only rows the caller can read are counted.
-- ----------------------------------------------------------------------------
create or replace function public.mod_crm_report(
  _scope uuid,
  _object text,
  _measure text default 'count',
  _field text default null,
  _group_by text default null,
  _filters jsonb default '[]',
  _date_field text default null,
  _from date default null,
  _to date default null,
  _limit int default 50
)
returns table (group_key text, value numeric, records bigint)
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  org uuid := case when public.mod_crm_role(_scope) is not null then _scope end;
  tbl text;
  numeric_cols text[];
  group_cols text[];
  date_cols text[];
  measure_expr text;
  group_expr text;
  dt text;
  where_sql text;
  order_sql text := '2 desc, 1';
  params text[] := '{}';
  f jsonb;
  col text;
  op text;
  expr text;
  coltype text;
  i int := 0;
begin
  if org is null then
    raise exception 'Not a CRM member' using errcode = '42501';
  end if;
  tbl := case _object
    when 'account' then 'mod_crm_accounts'
    when 'contact' then 'mod_crm_contacts'
    when 'lead' then 'mod_crm_leads'
    when 'opportunity' then 'mod_crm_opportunities'
    when 'case' then 'mod_crm_cases'
    when 'task' then 'mod_crm_tasks'
  end;
  if tbl is null then
    raise exception 'Reports cover accounts, contacts, leads, opportunities, cases and tasks'
      using errcode = '22023';
  end if;
  numeric_cols := case _object
    when 'account' then array['annual_revenue', 'number_of_employees', 'billing_mrr']
    when 'contact' then array['billing_mrr']
    when 'lead' then array['annual_revenue', 'number_of_employees']
    when 'opportunity' then array['amount', 'expected_revenue', 'probability', 'total_opportunity_quantity']
    when 'task' then array['call_duration_in_seconds']
    else array[]::text[] end;
  group_cols := case _object
    when 'account' then array['type', 'industry', 'rating', 'ownership', 'account_source',
                              'billing_status', 'billing_plan', 'billing_country']
    when 'contact' then array['lead_source', 'salutation', 'billing_status', 'mailing_country']
    when 'lead' then array['status', 'lead_source', 'rating', 'industry', 'is_converted', 'country']
    when 'opportunity' then array['stage_name', 'type', 'lead_source', 'forecast_category_name',
                                  'is_closed', 'is_won']
    when 'case' then array['status', 'priority', 'origin', 'type', 'reason', 'is_closed', 'is_escalated']
    else array['status', 'priority', 'type', 'task_subtype', 'is_closed'] end;
  date_cols := array['created_at', 'updated_at'] || case _object
    when 'account' then array['billing_since']
    when 'contact' then array['signed_up_at', 'last_active_at', 'billing_since']
    when 'lead' then array['converted_date']
    when 'opportunity' then array['close_date', 'last_stage_change_date']
    when 'case' then array['closed_date']
    else array['activity_date', 'completed_date_time'] end;

  -- What to measure.
  if coalesce(_measure, 'count') = 'count' then
    measure_expr := 'count(*)::numeric';
  elsif _measure in ('sum', 'avg') then
    if _field = any(numeric_cols) then
      measure_expr := format('coalesce(round(%s(t.%I)::numeric, 2), 0)', _measure, _field);
    elsif exists (select 1 from public.mod_crm_field_definitions d
                   where d.scope_id = org and d.object = _object and d.api_name = _field
                     and d.is_active and d.type in ('number', 'currency', 'percent')) then
      measure_expr := format(
        'coalesce(round(%s(case when jsonb_typeof(t.custom_fields -> %L) = ''number'' then (t.custom_fields ->> %L)::numeric end), 2), 0)',
        _measure, _field, _field);
    else
      raise exception 'Can''t % "%" on %: choose one of %', _measure, coalesce(_field, ''), _object,
        array_to_string(numeric_cols, ', ') using errcode = '22023';
    end if;
  else
    raise exception 'Unknown measure % (count, sum or avg)', _measure using errcode = '22023';
  end if;

  -- The date field (month grouping and the from/to range).
  dt := coalesce(_date_field, case when _object = 'opportunity' then 'close_date' else 'created_at' end);
  if not (dt = any(date_cols)) then
    raise exception 'Unknown date field % for %: choose one of %', dt, _object,
      array_to_string(date_cols, ', ') using errcode = '22023';
  end if;

  -- How to group.
  if _group_by is null or _group_by = '' then
    group_expr := null;
  elsif _group_by = 'owner' then
    group_expr := 't.owner_id::text';
  elsif _group_by = 'month' then
    group_expr := format('to_char(date_trunc(''month'', t.%I), ''YYYY-MM'')', dt);
    order_sql := '1';
  elsif _group_by = any(group_cols) then
    group_expr := format('t.%I::text', _group_by);
  elsif exists (select 1 from public.mod_crm_field_definitions d
                 where d.scope_id = org and d.object = _object and d.api_name = _group_by
                   and d.is_active and d.type in ('picklist', 'checkbox', 'text')) then
    group_expr := format('t.custom_fields ->> %L', _group_by);
  else
    raise exception 'Can''t group % by %: use owner, month or one of %', _object, _group_by,
      array_to_string(group_cols, ', ') using errcode = '22023';
  end if;

  where_sql := format('t.scope_id = %L and t.deleted_at is null', org);
  if _from is not null then
    where_sql := where_sql || format(' and t.%I >= %L::date', dt, _from);
  end if;
  if _to is not null then
    where_sql := where_sql || format(' and t.%I < (%L::date + 1)', dt, _to);
  end if;

  -- Filters: [{ "field", "op", "value" }]; `in` values are joined with "|".
  for f in select * from jsonb_array_elements(coalesce(_filters, '[]')) loop
    col := f ->> 'field';
    op := f ->> 'op';
    coltype := null;
    if col not in ('scope_id', 'org_id', 'user_id', 'custom_fields', 'hs_properties', 'hs_associations') then
      select pg_catalog.format_type(a.atttypid, a.atttypmod) into coltype
        from pg_catalog.pg_attribute a
       where a.attrelid = ('public.' || tbl)::regclass and a.attname = col
         and a.attnum > 0 and not a.attisdropped;
    end if;
    if coltype is not null then
      expr := format('t.%I', col);
    elsif exists (select 1 from public.mod_crm_field_definitions d
                   where d.scope_id = org and d.object = _object and d.api_name = col and d.is_active) then
      expr := format('(t.custom_fields ->> %L)', col);
      coltype := 'text';
    else
      raise exception 'Unknown field % on %', col, _object using errcode = '22023';
    end if;
    i := i + 1;
    params := array_append(params, f ->> 'value');
    where_sql := where_sql || ' and ' || case op
      when 'eq' then format('%s = cast($1[%s] as %s)', expr, i, coltype)
      when 'neq' then format('%s is distinct from cast($1[%s] as %s)', expr, i, coltype)
      when 'in' then format('%s = any(cast(string_to_array($1[%s], ''|'') as %s[]))', expr, i, coltype)
      when 'ilike' then format('%s::text ilike $1[%s]', expr, i)
      when 'gt' then format('%s > cast($1[%s] as %s)', expr, i, coltype)
      when 'gte' then format('%s >= cast($1[%s] as %s)', expr, i, coltype)
      when 'lt' then format('%s < cast($1[%s] as %s)', expr, i, coltype)
      when 'lte' then format('%s <= cast($1[%s] as %s)', expr, i, coltype)
      when 'is_null' then format('%s is null', expr)
      when 'not_null' then format('%s is not null', expr)
    end;
    if op is null or op not in ('eq', 'neq', 'in', 'ilike', 'gt', 'gte', 'lt', 'lte', 'is_null', 'not_null') then
      raise exception 'Unknown filter operator %', op using errcode = '22023';
    end if;
  end loop;

  if group_expr is null then
    return query execute format(
      'select null::text, %s, count(*) from public.%I t where %s', measure_expr, tbl, where_sql)
      using params;
  else
    return query execute format(
      'select %s, %s, count(*) from public.%I t where %s group by 1 order by %s limit %s',
      group_expr, measure_expr, tbl, where_sql, order_sql, greatest(1, least(coalesce(_limit, 50), 200)))
      using params;
  end if;
end;
$$;

-- ----------------------------------------------------------------------------
-- Owner changes and bulk edits with a result per id: `changed`, `unchanged`
-- (already that value) or `skipped` with the reason (not found / in the
-- Recycle Bin / not visible, no permission, or the database's own error).
-- Each row is its own update under the caller's RLS, so one refused row
-- doesn't undo the rest. At most 500 ids.
-- ----------------------------------------------------------------------------
create or replace function public.mod_crm_set_owner_each(_scope uuid, _object text, _ids uuid[], _owner uuid)
returns table (id uuid, result text, reason text)
language plpgsql
set search_path = ''
as $$
declare
  org uuid := case when public.mod_crm_role(_scope) is not null then _scope end;
  tbl text;
  rid uuid;
  n int;
  cur uuid;
  found_row boolean;
  changed int := 0;
begin
  if _object not in ('account', 'contact', 'lead', 'opportunity', 'case', 'task', 'event', 'note') then
    raise exception 'Unsupported object %', _object using errcode = '22023';
  end if;
  if org is null then
    raise exception 'Not a CRM member' using errcode = '42501';
  end if;
  if cardinality(_ids) > 500 then
    raise exception 'At most 500 records at a time' using errcode = '22023';
  end if;
  if _owner is null or not public.mod_crm_scope_has_member(org, _owner) then
    raise exception 'The new owner must be a CRM member' using errcode = '23514';
  end if;
  tbl := public.mod_crm_table_for(_object);
  for rid in select distinct u.x from unnest(coalesce(_ids, '{}')) u(x) where u.x is not null loop
    id := rid;
    reason := null;
    begin
      execute format('update public.%I t set owner_id = $1 where t.id = $2 and t.scope_id = $3 '
                     'and t.deleted_at is null and t.owner_id is distinct from $1', tbl)
        using _owner, rid, org;
      get diagnostics n = row_count;
      if n = 1 then
        result := 'changed';
        changed := changed + 1;
      else
        found_row := false;
        execute format('select t.owner_id, true from public.%I t where t.id = $1 and t.scope_id = $2 '
                       'and t.deleted_at is null', tbl)
          into cur, found_row using rid, org;
        if not coalesce(found_row, false) then
          result := 'skipped';
          reason := 'Not found in this CRM, in the Recycle Bin, or not visible to you';
        elsif cur is not distinct from _owner then
          result := 'unchanged';
        else
          result := 'skipped';
          reason := 'You can''t edit this record';
        end if;
      end if;
    exception when others then
      result := 'skipped';
      reason := sqlerrm;
    end;
    return next;
  end loop;
  if changed > 0 then
    perform public.mod_crm_audit(org, 'bulk.change_owner', _object, null,
      jsonb_build_object('count', changed, 'owner_id', _owner));
  end if;
end;
$$;

create or replace function public.mod_crm_bulk_update_each(
  _scope uuid, _object text, _ids uuid[], _field text, _value text
)
returns table (id uuid, result text, reason text)
language plpgsql
set search_path = ''
as $$
declare
  org uuid := case when public.mod_crm_role(_scope) is not null then _scope end;
  -- The same allow list as mod_crm_bulk_update (007).
  allowed text[] := case _object
    when 'account' then array['type', 'industry', 'rating', 'ownership', 'account_source']
    when 'contact' then array['lead_source', 'salutation']
    when 'lead' then array['status', 'lead_source', 'rating', 'industry']
    when 'opportunity' then array['stage_name', 'type', 'lead_source', 'forecast_category_name']
    when 'task' then array['status', 'priority', 'type']
    when 'case' then array['status', 'priority', 'type', 'origin', 'reason']
    else array[]::text[] end;
  tbl text;
  rid uuid;
  n int;
  cur text;
  found_row boolean;
  changed int := 0;
begin
  if not (_field = any(allowed)) then
    raise exception 'Field % can''t be bulk edited on %', _field, _object using errcode = '23514';
  end if;
  if org is null then
    raise exception 'Not a CRM member' using errcode = '42501';
  end if;
  if cardinality(_ids) > 500 then
    raise exception 'At most 500 records at a time' using errcode = '22023';
  end if;
  tbl := public.mod_crm_table_for(_object);
  for rid in select distinct u.x from unnest(coalesce(_ids, '{}')) u(x) where u.x is not null loop
    id := rid;
    reason := null;
    begin
      execute format('update public.%I t set %I = $1 where t.id = $2 and t.scope_id = $3 '
                     'and t.deleted_at is null and t.%I is distinct from $1', tbl, _field, _field)
        using _value, rid, org;
      get diagnostics n = row_count;
      if n = 1 then
        result := 'changed';
        changed := changed + 1;
      else
        found_row := false;
        execute format('select t.%I::text, true from public.%I t where t.id = $1 and t.scope_id = $2 '
                       'and t.deleted_at is null', _field, tbl)
          into cur, found_row using rid, org;
        if not coalesce(found_row, false) then
          result := 'skipped';
          reason := 'Not found in this CRM, in the Recycle Bin, or not visible to you';
        elsif cur is not distinct from _value then
          result := 'unchanged';
        else
          result := 'skipped';
          reason := 'You can''t edit this record';
        end if;
      end if;
    exception when others then
      result := 'skipped';
      reason := sqlerrm;
    end;
    return next;
  end loop;
  if changed > 0 then
    perform public.mod_crm_audit(org, 'bulk.edit', _object, null,
      jsonb_build_object('count', changed, 'field', _field, 'value', _value));
  end if;
end;
$$;

-- ----------------------------------------------------------------------------
-- Soft-delete a case comment. A plain UPDATE of deleted_at can't do it: the
-- "role read" policy (007) hides deleted comments, and Postgres checks the
-- updated row against SELECT policies when the statement reads the table
-- (PostgREST always does), so the update fails RLS for every caller. This
-- definer function applies the same rules itself: a signed-in caller with
-- a CRM role who can read the case, and who wrote the comment or is a CRM
-- admin or manager. The soft-delete guard and audit stamps still run.
-- Returns false when the comment doesn't exist or is already deleted.
-- ----------------------------------------------------------------------------
create or replace function public.mod_crm_delete_case_comment(_comment uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  cm public.mod_crm_case_comments;
  cs public.mod_crm_cases;
  role text;
begin
  if me is null
     or coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) then
    raise exception 'Sign in to delete comments' using errcode = '42501';
  end if;
  select * into cm from public.mod_crm_case_comments
   where id = _comment and deleted_at is null;
  if not found then
    return false;
  end if;
  role := public.mod_crm_role(cm.scope_id);
  select * into cs from public.mod_crm_cases
   where id = cm.case_id and scope_id = cm.scope_id;
  if role is null
     or not found
     or not public.mod_crm_can(cm.scope_id, 'case', 'read', cs.owner_id)
     or (cs.deleted_at is not null and cs.owner_id is distinct from me
         and role not in ('admin', 'manager')) then
    -- Indistinguishable from a missing comment for callers who can't see it.
    return false;
  end if;
  if cm.created_by is distinct from me and role not in ('admin', 'manager') then
    raise exception 'Only the author, a CRM manager or an admin can delete this comment'
      using errcode = '42501';
  end if;
  update public.mod_crm_case_comments set deleted_at = now() where id = _comment;
  return true;
end;
$$;
