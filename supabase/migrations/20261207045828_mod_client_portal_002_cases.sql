-- Client portal · tickets: the client's window onto CRM Cases.
--
-- Clients never read mod_crm_* tables. These SECURITY DEFINER functions
-- resolve the caller (mod_client_portal_identity), return only client-safe
-- fields of the cases they may see, only PUBLISHED comments, and write cases
-- and comments as system code (the CRM's documented mod_crm.internal flag),
-- so every CRM trigger (numbering, validation, history, assignment) still
-- runs. Notifications go through the notifications module's contract.

-- ============================================================================
-- Small helpers
-- ============================================================================

-- Run the rest of the transaction's CRM writes as system code, returning the
-- previous value so the caller can restore it.
create or replace function public.mod_client_portal_crm_internal(_on boolean)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  prev text := coalesce(current_setting('mod_crm.internal', true), '');
begin
  if not public.mod_client_portal_internal() and pg_trigger_depth() = 0
     and coalesce(current_setting('mod_client_portal.internal', true), '') <> 'on' then
    -- Only the portal's own definer functions (which set the portal flag)
    -- may switch the CRM into system mode.
    raise exception 'internal client portal function' using errcode = '42501';
  end if;
  perform set_config('mod_crm.internal', case when _on then 'on' else '' end, true);
  return prev;
end;
$$;

-- What clients see for a CRM case status.
create or replace function public.mod_client_portal_status_view(_status text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'value', _status,
    'label', coalesce(s.status_labels -> _status ->> 'label', p.label, _status),
    'tone', coalesce(s.status_labels -> _status ->> 'tone', p.tone, 'neutral'),
    'waiting', coalesce((s.status_labels -> _status ->> 'waiting')::boolean, false),
    'closed', coalesce(p.is_closed, _status = 'Closed'))
  from public.mod_client_portal_site s
  left join public.mod_crm_picklist_values p
    on p.scope_id = public.mod_crm_company_scope() and p.object = 'case'
   and p.field = 'status' and p.value = _status
  where s.id;
$$;

-- Signed reply-by-email address for a case ('c') or message thread ('t'),
-- or null when reply by email is off. <local>+<kind>.<id>.<sig>@<domain>
create or replace function public.mod_client_portal_reply_address(_kind text, _id uuid)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  s public.mod_client_portal_site;
  k text;
begin
  if _kind not in ('c', 't') or _id is null then
    return null;
  end if;
  select * into s from public.mod_client_portal_site where id;
  if not s.reply_by_email or s.inbound_domain is null then
    return null;
  end if;
  select reply_key into k from public.mod_client_portal_site_secrets where id;
  return s.reply_local || '+' || _kind || '.' || _id || '.'
    || left(encode(extensions.hmac(_kind || '.' || _id, k, 'sha256'), 'hex'), 16)
    || '@' || s.inbound_domain;
end;
$$;

-- Parse and verify a reply address. Returns (kind, id) or no row.
create or replace function public.mod_client_portal_parse_reply_address(_address text)
returns table (kind text, id uuid)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  m text[];
  s public.mod_client_portal_site;
  k text;
begin
  m := regexp_match(lower(btrim(coalesce(_address, ''))),
    '^([a-z0-9._-]+)\+([ct])\.([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.([0-9a-f]{16})@([a-z0-9.-]+)$');
  if m is null then
    return;
  end if;
  select x.* into s from public.mod_client_portal_site x where x.id;
  if s.inbound_domain is null or m[5] <> s.inbound_domain or m[1] <> s.reply_local then
    return;
  end if;
  select x.reply_key into k from public.mod_client_portal_site_secrets x where x.id;
  if left(encode(extensions.hmac(m[2] || '.' || m[3], k, 'sha256'), 'hex'), 16) <> m[4] then
    return;
  end if;
  kind := m[2];
  id := m[3]::uuid;
  return next;
end;
$$;

-- A display name for a profile (staff names are shown to clients).
create or replace function public.mod_client_portal_person_name(_user uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(nullif(btrim(p.display_name), ''), split_part(p.email, '@', 1), 'Support')
    from public.profiles p where p.id = _user;
$$;

-- Owner for a new portal case: round-robin, the CRM's default owner, else
-- the longest-serving staff member (never the client).
create or replace function public.mod_client_portal_pick_owner(_scope uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  pick uuid;
begin
  if (select assign_round_robin from public.mod_client_portal_site where id) then
    pick := public.mod_crm_round_robin_next(_scope);
  end if;
  if pick is null then
    select w.default_owner_id into pick from public.mod_crm_settings w where w.scope_id = _scope;
  end if;
  if pick is null then
    select p.id into pick from public.profiles p where p.is_staff order by p.created_at limit 1;
  end if;
  return pick;
end;
$$;

-- ============================================================================
-- Who am I (the portal's bootstrap call)
-- ============================================================================

create or replace function public.mod_client_portal_me()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me record;
  s public.mod_client_portal_site;
  scope uuid := public.mod_crm_company_scope();
  staff boolean := public.mod_client_portal_is_staff();
  result jsonb;
begin
  select * into s from public.mod_client_portal_site where id;
  result := jsonb_build_object(
    'is_staff', staff,
    'has_company_crm', scope is not null,
    'features', jsonb_build_object(
      'messaging', s.messaging_enabled, 'forms', s.forms_enabled,
      'quotes', s.quotes_enabled, 'reply_by_email', s.reply_by_email and s.inbound_domain is not null),
    'types', to_jsonb(s.client_types),
    'priorities', to_jsonb(s.client_priorities),
    'labels', coalesce((
      select jsonb_agg(jsonb_build_object('value', p.value, 'label', p.label, 'tone', p.tone) order by p.sort_order)
        from public.mod_crm_picklist_values p
       where p.scope_id = scope and p.object = 'case' and p.field = 'labels' and p.is_active), '[]'::jsonb),
    'statuses', coalesce((
      select jsonb_agg(public.mod_client_portal_status_view(p.value) order by p.sort_order)
        from public.mod_crm_picklist_values p
       where p.scope_id = scope and p.object = 'case' and p.field = 'status' and p.is_active), '[]'::jsonb),
    'client', null);

  select * into me from public.mod_client_portal_identity();
  if not found then
    return result;
  end if;

  -- First visit activates an invitation; remember when they were last here.
  insert into public.mod_client_portal_contacts (contact_id, scope_id, status, invited_by, activated_at, last_seen_at)
  values (me.contact_id, me.scope_id, 'active', null, now(), now())
  on conflict (contact_id) do update
    set status = case when public.mod_client_portal_contacts.status = 'invited' then 'active'
                      else public.mod_client_portal_contacts.status end,
        activated_at = coalesce(public.mod_client_portal_contacts.activated_at, now()),
        last_seen_at = now();

  return result || jsonb_build_object('client', (
    select jsonb_build_object(
      'contact_id', c.id,
      'name', c.name,
      'first_name', c.first_name,
      'email', c.email,
      'visibility', me.visibility,
      'accounts', coalesce((
        select jsonb_agg(jsonb_build_object('id', a.id, 'name', a.name) order by a.name)
          from public.mod_crm_accounts a
         where a.id = any(me.account_ids) and a.deleted_at is null), '[]'::jsonb))
      from public.mod_crm_contacts c where c.id = me.contact_id));
end;
$$;

-- ============================================================================
-- Reading cases
-- ============================================================================

-- A case as a client sees it (no internal fields).
create or replace function public.mod_client_portal_case_json(_c public.mod_crm_cases, _me uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', _c.id,
    'case_number', _c.case_number,
    'subject', _c.subject,
    'status', public.mod_client_portal_status_view(_c.status),
    'priority', _c.priority,
    'type', _c.type,
    'labels', to_jsonb(_c.labels),
    'is_closed', _c.is_closed,
    'created_at', _c.created_at,
    'updated_at', _c.updated_at,
    'closed_date', _c.closed_date,
    'mine', _c.contact_id = _me,
    'contact_name', (select k.name from public.mod_crm_contacts k where k.id = _c.contact_id),
    'owner_name', public.mod_client_portal_person_name(_c.owner_id),
    'reply_count', (select count(*) from public.mod_crm_case_comments cc
                     where cc.case_id = _c.id and cc.is_published and cc.deleted_at is null),
    'last_activity_at', greatest(_c.updated_at, (
      select max(cc.created_at) from public.mod_crm_case_comments cc
       where cc.case_id = _c.id and cc.is_published and cc.deleted_at is null)));
$$;

create or replace function public.mod_client_portal_cases(
  _filter text default 'open',
  _q text default null,
  _limit int default 25,
  _offset int default 0
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me record;
  waiting text[];
  q text := nullif(lower(btrim(coalesce(_q, ''))), '');
  total int;
  rows jsonb;
begin
  perform public.mod_client_portal_assert_client();
  select * into me from public.mod_client_portal_identity();
  select coalesce(array_agg(k), '{}') into waiting
    from public.mod_client_portal_site s, jsonb_each(s.status_labels) e(k, v)
   where s.id and coalesce((v ->> 'waiting')::boolean, false);

  with visible as (
    select c.* from public.mod_crm_cases c
     where c.scope_id = me.scope_id and c.deleted_at is null
       and (c.contact_id = me.contact_id
            or (me.visibility = 'account' and c.account_id = any(me.account_ids)))
       and case coalesce(_filter, 'open')
             when 'open' then not c.is_closed
             when 'waiting' then not c.is_closed and c.status = any(waiting)
             when 'closed' then c.is_closed
             else true end
       and (q is null or lower(c.subject) like '%' || q || '%'
            or ltrim(c.case_number, '0') = ltrim(q, '#0'))
  )
  select (select count(*) from visible),
         coalesce((select jsonb_agg(public.mod_client_portal_case_json(v, me.contact_id) order by v.updated_at desc)
                     from (select * from visible order by updated_at desc
                           limit greatest(1, least(coalesce(_limit, 25), 100))
                           offset greatest(0, coalesce(_offset, 0))) v), '[]'::jsonb)
    into total, rows;
  return jsonb_build_object('total', total, 'rows', rows);
end;
$$;

create or replace function public.mod_client_portal_case(_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me record;
  c public.mod_crm_cases;
  contact_user uuid;
begin
  perform public.mod_client_portal_assert_client();
  select * into me from public.mod_client_portal_identity();
  select * into c from public.mod_crm_cases k
   where k.id = _id and k.scope_id = me.scope_id and k.deleted_at is null
     and (k.contact_id = me.contact_id
          or (me.visibility = 'account' and k.account_id = any(me.account_ids)));
  if not found then
    raise exception 'Ticket not found' using errcode = 'P0002';
  end if;
  select k.linked_user_id into contact_user from public.mod_crm_contacts k where k.id = c.contact_id;

  return public.mod_client_portal_case_json(c, me.contact_id) || jsonb_build_object(
    'description', c.description,
    'reply_address', public.mod_client_portal_reply_address('c', c.id),
    'can_reply', not c.is_closed or (select reopen_on_reply from public.mod_client_portal_site where id),
    'timeline', coalesce((
      select jsonb_agg(t order by (t ->> 'at')::timestamptz) from (
        select jsonb_build_object(
          'kind', 'comment',
          'id', cc.id,
          'at', cc.created_at,
          'body', cc.comment_body,
          'via', cc.origin,
          'author_kind', case when cc.origin in ('portal', 'email')
                                   or (cc.created_by is not null and cc.created_by = contact_user)
                              then 'client' else 'staff' end,
          'author_name', case when cc.origin in ('portal', 'email')
                                   or (cc.created_by is not null and cc.created_by = contact_user)
                              then coalesce((select k.name from public.mod_crm_contacts k
                                              where k.scope_id = c.scope_id and k.linked_user_id = cc.created_by
                                              limit 1), public.mod_client_portal_person_name(cc.created_by))
                              else public.mod_client_portal_person_name(cc.created_by) end) as t
          from public.mod_crm_case_comments cc
         where cc.case_id = c.id and cc.is_published and cc.deleted_at is null
        union all
        select jsonb_build_object(
          'kind', 'email',
          'id', m.id,
          'at', m.message_date,
          'subject', m.subject,
          'body', m.text_body,
          'via', 'email',
          'author_kind', case when m.incoming then 'client' else 'staff' end,
          'author_name', coalesce(nullif(m.from_name, ''), m.from_address))
          from public.mod_crm_email_messages m
         where m.case_id = c.id and m.deleted_at is null and m.source in ('portal', 'inbound')
           -- Inbound mail already appears as the comment it became.
           and not exists (select 1 from public.mod_crm_case_comments cc
                            where cc.case_id = c.id and cc.origin = 'email'
                              and cc.comment_body is not null and m.incoming
                              and cc.created_at between m.message_date - interval '5 minutes'
                                                    and m.message_date + interval '5 minutes')
      ) x(t)), '[]'::jsonb),
    'attachments', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', a.id, 'owner_type', a.owner_type, 'owner_id', a.owner_id, 'file_name', a.file_name,
        'mime_type', a.mime_type, 'size_bytes', a.size_bytes, 'created_at', a.created_at)
        order by a.created_at)
        from public.mod_client_portal_attachments a
       where not a.is_internal
         and ((a.owner_type = 'case' and a.owner_id = c.id)
              or (a.owner_type = 'case_comment' and a.owner_id in (
                    select cc.id from public.mod_crm_case_comments cc
                     where cc.case_id = c.id and cc.is_published and cc.deleted_at is null)))),
      '[]'::jsonb));
end;
$$;

-- ============================================================================
-- Writing cases
-- ============================================================================

create or replace function public.mod_client_portal_create_case(
  _subject text,
  _description text default null,
  _type text default null,
  _priority text default null,
  _labels text[] default '{}'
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
  select c.name, c.email, c.phone, c.account_id into k from public.mod_crm_contacts c where c.id = me.contact_id;

  perform set_config('mod_client_portal.internal', 'on', true);
  prev := public.mod_client_portal_crm_internal(true);
  insert into public.mod_crm_cases
    (scope_id, owner_id, subject, description, type, priority, labels, origin, contact_id,
     supplied_name, supplied_email, supplied_phone)
  values (me.scope_id, public.mod_client_portal_pick_owner(me.scope_id), _subject,
          nullif(btrim(coalesce(_description, '')), ''), _type, _priority, coalesce(_labels, '{}'),
          'Portal', me.contact_id, k.name, k.email, k.phone)
  returning id, case_number into new_id, num;
  perform public.mod_crm_log_event(
    me.scope_id, 'portal_case', 'Opened case #' || num || ' in the portal', _subject,
    '/a/crm/cases/' || new_id, me.contact_id, k.account_id, null,
    'client-portal', 'case-created:' || new_id, now(), '{}'::jsonb, null, new_id);
  perform set_config('mod_crm.internal', prev, true);
  perform set_config('mod_client_portal.internal', '', true);
  return jsonb_build_object('id', new_id, 'case_number', num);
end;
$$;

-- After a client (or their email) replies: move a waiting or closed case
-- back to work, per the settings. Internal.
create or replace function public.mod_client_portal_after_client_reply(_case uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.mod_client_portal_site;
  c public.mod_crm_cases;
begin
  if not public.mod_client_portal_internal() then
    raise exception 'internal client portal function' using errcode = '42501';
  end if;
  select * into s from public.mod_client_portal_site where id;
  select * into c from public.mod_crm_cases where id = _case;
  if s.reopen_on_reply and c.status is distinct from s.reply_status
     and (c.is_closed or coalesce((s.status_labels -> c.status ->> 'waiting')::boolean, false)) then
    update public.mod_crm_cases set status = s.reply_status where id = _case;
  end if;
end;
$$;

create or replace function public.mod_client_portal_add_case_comment(_case uuid, _body text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me record;
  c public.mod_crm_cases;
  prev text;
  new_id uuid;
begin
  perform public.mod_client_portal_assert_client();
  select * into me from public.mod_client_portal_identity();
  select * into c from public.mod_crm_cases k
   where k.id = _case and k.scope_id = me.scope_id and k.deleted_at is null
     and (k.contact_id = me.contact_id
          or (me.visibility = 'account' and k.account_id = any(me.account_ids)));
  if not found then
    raise exception 'Ticket not found' using errcode = 'P0002';
  end if;
  _body := btrim(coalesce(_body, ''));
  if char_length(_body) < 1 or char_length(_body) > 4000 then
    raise exception 'Write a reply (up to 4,000 characters).' using errcode = '23514';
  end if;
  if c.is_closed and not (select reopen_on_reply from public.mod_client_portal_site where id) then
    raise exception 'This ticket is closed.' using errcode = '23514';
  end if;

  perform set_config('mod_client_portal.internal', 'on', true);
  prev := public.mod_client_portal_crm_internal(true);
  insert into public.mod_crm_case_comments (scope_id, case_id, comment_body, is_published, origin)
  values (c.scope_id, c.id, _body, true, 'portal')
  returning id into new_id;
  perform public.mod_client_portal_after_client_reply(c.id);
  perform set_config('mod_crm.internal', prev, true);
  perform set_config('mod_client_portal.internal', '', true);
  return jsonb_build_object('id', new_id);
end;
$$;

-- Clients close a resolved ticket, or reopen one.
create or replace function public.mod_client_portal_set_case_open(_case uuid, _open boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me record;
  c public.mod_crm_cases;
  target text;
  prev text;
begin
  perform public.mod_client_portal_assert_client();
  select * into me from public.mod_client_portal_identity();
  select * into c from public.mod_crm_cases k
   where k.id = _case and k.scope_id = me.scope_id and k.deleted_at is null
     and (k.contact_id = me.contact_id
          or (me.visibility = 'account' and k.account_id = any(me.account_ids)));
  if not found then
    raise exception 'Ticket not found' using errcode = 'P0002';
  end if;
  if _open then
    target := (select reply_status from public.mod_client_portal_site where id);
  else
    select p.value into target from public.mod_crm_picklist_values p
     where p.scope_id = c.scope_id and p.object = 'case' and p.field = 'status'
       and p.is_closed and p.is_active
     order by p.sort_order limit 1;
  end if;
  if target is null or target = c.status then
    return public.mod_client_portal_status_view(c.status);
  end if;
  perform set_config('mod_client_portal.internal', 'on', true);
  prev := public.mod_client_portal_crm_internal(true);
  update public.mod_crm_cases set status = target where id = c.id;
  perform public.mod_crm_log_event(
    c.scope_id, 'portal_case', (case when _open then 'Reopened' else 'Closed' end)
      || ' case #' || c.case_number || ' in the portal', c.subject,
    '/a/crm/cases/' || c.id, me.contact_id, c.account_id, null,
    'client-portal', 'case-' || (case when _open then 'reopened' else 'closed' end) || ':' || c.id || ':' || extract(epoch from now())::bigint,
    now(), '{}'::jsonb, null, c.id);
  perform set_config('mod_crm.internal', prev, true);
  perform set_config('mod_client_portal.internal', '', true);
  return public.mod_client_portal_status_view(target);
end;
$$;

-- ============================================================================
-- Notifications (producer side of the notifications contract)
-- ============================================================================

select public.mod_notifications_register_category(
  'client-portal.case.reply', 'client-portal', 'Replies to your tickets',
  'Support replied to one of your tickets.', 'client', array['in_app', 'push', 'email'], true);
select public.mod_notifications_register_category(
  'client-portal.case.status', 'client-portal', 'Ticket status changes',
  'One of your tickets changed status (for example, it is waiting on you).', 'client',
  array['in_app', 'push', 'email'], false);
select public.mod_notifications_register_category(
  'client-portal.case.client_comment', 'client-portal', 'Client replies on cases',
  'A client replied on a case you own (in the portal or by email).', 'staff',
  array['in_app', 'push', 'email'], false);

-- The client to notify about a case: its contact's login, if they may use
-- the portal (not disabled).
create or replace function public.mod_client_portal_case_recipient(_case public.mod_crm_cases)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select k.linked_user_id from public.mod_crm_contacts k
   where k.id = _case.contact_id and k.linked_user_id is not null
     and (select s.access from public.mod_client_portal_site s where s.id) <> 'off'
     and not exists (select 1 from public.mod_client_portal_contacts pc
                      where pc.contact_id = k.id and pc.status = 'disabled');
$$;

create or replace function public.mod_client_portal_on_case_comment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  c public.mod_crm_cases;
  recipient uuid;
  author text;
  domain text := (select inbound_domain from public.mod_client_portal_site where id);
  url text;
begin
  select * into c from public.mod_crm_cases where id = new.case_id;
  if c.id is null or c.deleted_at is not null then
    return null;
  end if;

  if new.origin in ('portal', 'email') then
    -- A client replied: tell the case owner.
    if tg_op = 'INSERT' and c.owner_id is not null then
      perform public.mod_notifications_emit(
        _user => c.owner_id,
        _category => 'client-portal.case.client_comment',
        _title => 'Client replied on #' || c.case_number,
        _body => left(new.comment_body, 280),
        _url => '/a/crm/cases/' || c.id,
        _entity_type => 'case', _entity_id => c.id::text,
        _actor => new.created_by,
        _dedupe_key => 'case-client-comment:' || new.id,
        _source_module => 'client-portal',
        _payload => jsonb_build_object('email', jsonb_build_object(
          'subject', '[#' || c.case_number || '] ' || coalesce(c.subject, 'Case'),
          'text', new.comment_body,
          'action', jsonb_build_object('label', 'Open case', 'url', '/a/crm/cases/' || c.id))));
    end if;
    return null;
  end if;

  -- Staff published a reply (new, or an internal note made visible).
  if new.is_published and new.deleted_at is null
     and (tg_op = 'INSERT' or not old.is_published) then
    recipient := public.mod_client_portal_case_recipient(c);
    if recipient is null or recipient = new.created_by then
      return null;
    end if;
    author := public.mod_client_portal_person_name(new.created_by);
    url := '/a/client-portal/tickets/' || c.id;
    perform public.mod_notifications_emit(
      _user => recipient,
      _category => 'client-portal.case.reply',
      _title => 'New reply on #' || c.case_number,
      _body => author || ': ' || left(new.comment_body, 280),
      _url => url,
      _entity_type => 'case', _entity_id => c.id::text,
      _actor => new.created_by,
      _dedupe_key => 'case-reply:' || new.id,
      _source_module => 'client-portal',
      _payload => jsonb_strip_nulls(jsonb_build_object('email', jsonb_build_object(
        'subject', '[#' || c.case_number || '] ' || coalesce(c.subject, 'Your ticket'),
        'text', author || ' replied:' || E'\n\n' || new.comment_body,
        'action', jsonb_build_object('label', 'View ticket', 'url', url),
        'replyTo', public.mod_client_portal_reply_address('c', c.id),
        'headers', case when domain is not null then jsonb_build_object(
          'messageId', '<comment-' || new.id || '@' || domain || '>',
          'inReplyTo', '<case-' || c.id || '@' || domain || '>',
          'references', jsonb_build_array('<case-' || c.id || '@' || domain || '>')) end))));
  end if;
  return null;
exception when others then
  -- Never fail the CRM write because of a notification.
  return null;
end;
$$;

drop trigger if exists mod_client_portal_case_comments_notify on public.mod_crm_case_comments;
create trigger mod_client_portal_case_comments_notify
  after insert or update of is_published on public.mod_crm_case_comments
  for each row execute function public.mod_client_portal_on_case_comment();

create or replace function public.mod_client_portal_on_case_status()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  recipient uuid;
  before jsonb;
  after jsonb;
  url text;
begin
  if new.status is not distinct from old.status or new.deleted_at is not null then
    return null;
  end if;
  before := public.mod_client_portal_status_view(old.status);
  after := public.mod_client_portal_status_view(new.status);
  if before ->> 'label' = after ->> 'label' then
    return null;
  end if;
  recipient := public.mod_client_portal_case_recipient(new);
  -- Not for the client's own change (they closed or reopened it).
  if recipient is null or recipient = (select auth.uid()) then
    return null;
  end if;
  url := '/a/client-portal/tickets/' || new.id;
  perform public.mod_notifications_emit(
    _user => recipient,
    _category => 'client-portal.case.status',
    _title => '#' || new.case_number || ' is now ' || (after ->> 'label'),
    _body => new.subject,
    _url => url,
    _entity_type => 'case', _entity_id => new.id::text,
    _actor => (select auth.uid()),
    _dedupe_key => 'case-status:' || new.id || ':' || new.status || ':' || extract(epoch from now())::bigint,
    _source_module => 'client-portal',
    _payload => jsonb_strip_nulls(jsonb_build_object('email', jsonb_build_object(
      'subject', '[#' || new.case_number || '] ' || coalesce(new.subject, 'Your ticket') || ' — ' || (after ->> 'label'),
      'text', 'Your ticket is now: ' || (after ->> 'label') || '.',
      'action', jsonb_build_object('label', 'View ticket', 'url', url),
      'replyTo', public.mod_client_portal_reply_address('c', new.id)))));
  return null;
exception when others then
  return null;
end;
$$;

drop trigger if exists mod_client_portal_cases_status_notify on public.mod_crm_cases;
create trigger mod_client_portal_cases_status_notify
  after update of status on public.mod_crm_cases
  for each row execute function public.mod_client_portal_on_case_status();
