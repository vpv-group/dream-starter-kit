-- ============================================================================
-- 0.4.0 — staff preview an account as its clients see it (kit ≥ 2.12: the
-- sidebar workspace switcher, `public.staff_member_preview_org()`).
--
-- While a staff member previews a workspace (bound to their current session,
-- 12 hours at most), the portal treats them as a client of that workspace's
-- CRM Account: `mod_client_portal_is_staff()` is false, so every staff
-- shortcut in the RLS policies and RPCs is off, and
-- `mod_client_portal_identity()` returns that Account with account-wide
-- visibility and no contact. Existing policies then show exactly what the
-- Account's clients can see: no internal notes, no draft quotes.
--
-- The preview is read-only: every client write (cases, comments, messages,
-- quotes, forms, uploads) is refused while it is on.
--
-- Expand-only: new functions, functions replaced with the same signature,
-- and restrictive insert policies.
-- ============================================================================

-- The workspace a staff member is previewing in this session, or null.
-- Null on kits without member preview (the function arrives with kit 2.12).
-- Module SQL can't REVOKE, so these helpers check the caller themselves
-- (anon and signed-out callers always get "not previewing").
create or replace function public.mod_client_portal_preview_org()
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null
     or to_regprocedure('public.staff_member_preview_org()') is null then
    return null;
  end if;
  return public.staff_member_preview_org();
end;
$$;

create or replace function public.mod_client_portal_previewing()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select auth.uid()) is not null
     and public.mod_client_portal_preview_org() is not null;
$$;

-- The previewed workspace's company CRM Account, or null.
create or replace function public.mod_client_portal_preview_account()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select a.id
    from public.mod_crm_accounts a
   where (select auth.uid()) is not null
     and a.scope_id = public.mod_crm_company_scope()
     and a.linked_org_id = public.mod_client_portal_preview_org()
     and a.deleted_at is null
   limit 1;
$$;

-- Staff previewing an account are not staff to the portal.
create or replace function public.mod_client_portal_is_staff()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select p.is_staff from public.profiles p where p.id = (select auth.uid())
  ), false)
  and not coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false)
  and not public.mod_client_portal_previewing();
$$;

-- Raise for any client write while previewing.
create or replace function public.mod_client_portal_assert_writable()
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is not null and public.mod_client_portal_previewing() then
    raise exception 'You''re previewing this account. The preview is read-only.'
      using errcode = '42501';
  end if;
end;
$$;

-- Identity: while previewing, the previewed workspace's Account (when the
-- portal would let its clients in), account-wide, with no contact.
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
  if public.mod_client_portal_previewing() then
    select * into site from public.mod_client_portal_site where id;
    if site.access is null or site.access = 'off' then
      return;
    end if;
    active := public.mod_client_portal_preview_account();
    if active is null then
      return;
    end if;
    -- Account tenancy: the Account must be open to clients (everyone, the
    -- Account enabled, or one of its contacts invited).
    if site.tenancy is distinct from 'workspace'
       and site.access <> 'everyone'
       and not exists (select 1 from public.mod_client_portal_accounts a
                        where a.account_id = active and a.enabled)
       and not exists (select 1 from public.mod_client_portal_contacts pc
                         join public.mod_crm_contacts c on c.id = pc.contact_id
                        where c.account_id = active and pc.status in ('invited', 'active')) then
      return;
    end if;
    scope_id := public.mod_crm_company_scope();
    contact_id := null;
    account_ids := array[active];
    visibility := 'account';
    return next;
    return;
  end if;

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

-- me(): `preview` says the caller is staff previewing; a preview records no
-- visit and has no contact (`client.contact_id` is null).
create or replace function public.mod_client_portal_me()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me record;
  s public.mod_client_portal_site;
  scope uuid;
  staff boolean;
  preview boolean;
  result jsonb;
begin
  if (select auth.uid()) is null
     or coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) then
    raise exception 'Sign in to use the client portal.' using errcode = '42501';
  end if;
  scope := public.mod_crm_company_scope();
  staff := public.mod_client_portal_is_staff();
  preview := public.mod_client_portal_previewing();
  select * into s from public.mod_client_portal_site where id;
  result := jsonb_build_object(
    'is_staff', staff,
    'preview', preview,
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

  if preview then
    return result || jsonb_build_object('client', jsonb_build_object(
      'contact_id', null,
      'name', null,
      'first_name', null,
      'email', null,
      'visibility', me.visibility,
      'accounts', coalesce((
        select jsonb_agg(jsonb_build_object('id', a.id, 'name', a.name) order by a.name)
          from public.mod_crm_accounts a
         where a.id = any(me.account_ids) and a.deleted_at is null), '[]'::jsonb)));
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

-- Direct inserts (new conversations, messages) are refused while previewing.
drop policy if exists "mod_client_portal_threads: not in preview" on public.mod_client_portal_threads;
create policy "mod_client_portal_threads: not in preview" on public.mod_client_portal_threads
  as restrictive for insert to authenticated
  with check (not (select public.mod_client_portal_previewing()));
drop policy if exists "mod_client_portal_messages: not in preview" on public.mod_client_portal_messages;
create policy "mod_client_portal_messages: not in preview" on public.mod_client_portal_messages
  as restrictive for insert to authenticated
  with check (not (select public.mod_client_portal_previewing()));

-- ----------------------------------------------------------------------------
-- Client writes: unchanged, except the read-only guard first.
-- ----------------------------------------------------------------------------
-- from 010_workspaces.sql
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
  perform public.mod_client_portal_assert_writable();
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

-- from 002_cases.sql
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
  perform public.mod_client_portal_assert_writable();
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

-- from 002_cases.sql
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
  perform public.mod_client_portal_assert_writable();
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

-- from 003_messaging_quotes_forms.sql
create or replace function public.mod_client_portal_respond_quote(
  _quote uuid, _accept boolean, _name text default null, _reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  q public.mod_client_portal_quotes;
  me record;
  stage text := (select s.quote_accept_stage from public.mod_client_portal_site s where s.id);
  prev text;
begin
  perform public.mod_client_portal_assert_writable();
  perform public.mod_client_portal_assert_client();
  select * into me from public.mod_client_portal_identity();
  select * into q from public.mod_client_portal_quotes x
   where x.id = _quote and x.status <> 'draft'
     and (x.contact_id = me.contact_id
          or (me.visibility = 'account' and x.account_id = any(me.account_ids)));
  if not found then
    raise exception 'Quote not found' using errcode = 'P0002';
  end if;
  if q.status <> 'sent' then
    raise exception 'This quote was already %.', q.status using errcode = '23514';
  end if;
  if q.valid_until is not null and q.valid_until < current_date then
    perform set_config('mod_client_portal.internal', 'on', true);
    update public.mod_client_portal_quotes set status = 'expired' where id = q.id;
    perform set_config('mod_client_portal.internal', '', true);
    raise exception 'This quote has expired.' using errcode = '23514';
  end if;
  if _accept and char_length(btrim(coalesce(_name, ''))) < 2 then
    raise exception 'Type your full name to accept.' using errcode = '23514';
  end if;

  perform set_config('mod_client_portal.internal', 'on', true);
  update public.mod_client_portal_quotes
     set status = case when _accept then 'accepted' else 'declined' end,
         responded_at = now(),
         accepted_by_name = case when _accept then btrim(_name) end,
         decline_reason = case when not _accept then nullif(btrim(coalesce(_reason, '')), '') end
   where id = q.id
  returning * into q;

  prev := public.mod_client_portal_crm_internal(true);
  if _accept and q.opportunity_id is not null and stage is not null then
    update public.mod_crm_opportunities set stage_name = stage
     where id = q.opportunity_id and not is_closed;
  end if;
  perform public.mod_crm_log_event(
    q.scope_id, 'portal_quote',
    (case when _accept then 'Accepted' else 'Declined' end) || ' quote ' || q.number,
    case when _accept then 'Accepted by ' || q.accepted_by_name else q.decline_reason end,
    '/a/client-portal/staff/quotes/' || q.id, q.contact_id, q.account_id, null,
    'client-portal', 'quote-response:' || q.id, now(),
    jsonb_build_object('total', q.total, 'currency', q.currency), q.opportunity_id, null);
  perform set_config('mod_crm.internal', prev, true);
  perform set_config('mod_client_portal.internal', '', true);

  if q.created_by is not null then
    perform set_config('mod_notifications.emit', 'on', true);
    perform public.mod_notifications_emit(
      _user => q.created_by,
      _category => 'client-portal.quote.responded',
      _title => 'Quote ' || q.number || ' ' || q.status,
      _body => q.title || case when _accept then ' — accepted by ' || q.accepted_by_name
                               else coalesce(' — ' || q.decline_reason, '') end,
      _url => '/a/client-portal/staff/quotes/' || q.id,
      _entity_type => 'quote', _entity_id => q.id::text,
      _dedupe_key => 'quote-response:' || q.id,
      _source_module => 'client-portal');
    perform set_config('mod_notifications.emit', '', true);
  end if;
  return to_jsonb(q);
end;
$$;

-- from 003_messaging_quotes_forms.sql
create or replace function public.mod_client_portal_submit_form(
  _form_id text, _form_title text, _answers jsonb, _submission_id text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me record;
  r public.mod_client_portal_form_routes;
  k record;
  summary text;
  title text;
  prev text;
  new_id uuid;
  num text;
  stage text;
  result jsonb;
begin
  perform public.mod_client_portal_assert_writable();
  perform public.mod_client_portal_assert_client();
  if not (select forms_enabled from public.mod_client_portal_site where id) then
    raise exception 'Forms are turned off.' using errcode = '42501';
  end if;
  select * into me from public.mod_client_portal_identity();
  select * into r from public.mod_client_portal_form_routes where form_id = _form_id and show_in_portal;
  if not found then
    raise exception 'Form not found' using errcode = 'P0002';
  end if;
  if jsonb_typeof(_answers) <> 'array' then
    raise exception 'Answers must be a list' using errcode = '22023';
  end if;
  select string_agg((a ->> 'label') || ': ' || coalesce(a ->> 'value', ''), E'\n')
    into summary from jsonb_array_elements(_answers) a;
  title := left(coalesce(nullif(btrim(r.title), ''), nullif(btrim(_form_title), ''), 'Form submission'), 200);
  select c.name, c.email, c.account_id into k from public.mod_crm_contacts c where c.id = me.contact_id;

  perform set_config('mod_client_portal.internal', 'on', true);
  prev := public.mod_client_portal_crm_internal(true);
  if r.action = 'case' then
    insert into public.mod_crm_cases (scope_id, owner_id, subject, description, type, priority, origin,
                                      contact_id, supplied_name, supplied_email)
    values (me.scope_id, public.mod_client_portal_pick_owner(me.scope_id), title, left(summary, 32000),
            r.case_type, r.case_priority, 'Portal', me.contact_id, k.name, k.email)
    returning id, case_number into new_id, num;
    result := jsonb_build_object('kind', 'case', 'id', new_id, 'case_number', num);
  elsif r.action = 'opportunity' then
    stage := coalesce(r.opportunity_stage, (
      select p.value from public.mod_crm_picklist_values p
       where p.scope_id = me.scope_id and p.object = 'opportunity' and p.field = 'stage_name'
         and p.is_active and not p.is_closed
       order by p.sort_order limit 1), 'Qualify');
    insert into public.mod_crm_opportunities (scope_id, owner_id, name, account_id, contact_id,
                                              close_date, stage_name, lead_source, description)
    values (me.scope_id, public.mod_client_portal_pick_owner(me.scope_id),
            left(title || ' — ' || coalesce((select a.name from public.mod_crm_accounts a where a.id = k.account_id), k.name), 120),
            k.account_id, me.contact_id, current_date + 30, stage, 'Web', left(summary, 32000))
    returning id into new_id;
    result := jsonb_build_object('kind', 'opportunity', 'id', new_id);
  else
    result := jsonb_build_object('kind', 'store');
  end if;
  perform public.mod_crm_log_event(
    me.scope_id, 'form_submitted', 'Submitted "' || title || '" in the portal', left(summary, 2000),
    case r.action when 'case' then '/a/crm/cases/' || new_id
                  when 'opportunity' then '/a/crm/opportunities/' || new_id end,
    me.contact_id, k.account_id, null, 'client-portal',
    'form:' || coalesce(_submission_id, gen_random_uuid()::text), now(),
    jsonb_build_object('form_id', _form_id, 'submission_id', _submission_id),
    case when r.action = 'opportunity' then new_id end,
    case when r.action = 'case' then new_id end);
  perform set_config('mod_crm.internal', prev, true);
  perform set_config('mod_client_portal.internal', '', true);
  return result;
end;
$$;

-- from 006_server.sql
create or replace function public.mod_client_portal_authorize_upload(_owner_type text, _owner_id uuid)
returns table (scope_id uuid, contact_id uuid, account_id uuid, is_internal boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  staff boolean := public.mod_client_portal_is_staff();
  c public.mod_crm_cases;
  cc public.mod_crm_case_comments;
  t public.mod_client_portal_threads;
  m public.mod_client_portal_messages;
begin
  perform public.mod_client_portal_assert_writable();
  if not staff then
    perform public.mod_client_portal_assert_client();
  end if;
  if _owner_type = 'case' then
    select * into c from public.mod_crm_cases where id = _owner_id and deleted_at is null;
    is_internal := false;
  elsif _owner_type = 'case_comment' then
    select * into cc from public.mod_crm_case_comments where id = _owner_id and deleted_at is null;
    select * into c from public.mod_crm_cases where id = cc.case_id and deleted_at is null;
    is_internal := not coalesce(cc.is_published, false);
    -- Clients attach only to their own fresh replies.
    if not staff and (cc.created_by is distinct from (select auth.uid()) or cc.created_at < now() - interval '1 hour') then
      raise exception 'You can only attach files to your own new replies.' using errcode = '42501';
    end if;
  elsif _owner_type = 'thread' then
    select * into t from public.mod_client_portal_threads where id = _owner_id;
    is_internal := false;
  elsif _owner_type = 'message' then
    select * into m from public.mod_client_portal_messages where id = _owner_id and deleted_at is null;
    select * into t from public.mod_client_portal_threads where id = m.thread_id;
    is_internal := coalesce(m.is_internal, false);
    if not staff and (m.author_id is distinct from (select auth.uid()) or m.created_at < now() - interval '1 hour') then
      raise exception 'You can only attach files to your own new messages.' using errcode = '42501';
    end if;
  elsif _owner_type = 'quote' then
    if not staff then
      raise exception 'Only staff attach files to quotes.' using errcode = '42501';
    end if;
    select q.scope_id, q.contact_id, q.account_id into scope_id, contact_id, account_id
      from public.mod_client_portal_quotes q where q.id = _owner_id;
    is_internal := false;
    if scope_id is null then
      raise exception 'Not found' using errcode = 'P0002';
    end if;
    return next;
    return;
  else
    raise exception 'Unknown attachment owner %', _owner_type using errcode = '22023';
  end if;

  if _owner_type in ('case', 'case_comment') then
    if c.id is null then
      raise exception 'Not found' using errcode = 'P0002';
    end if;
    scope_id := c.scope_id;
    contact_id := c.contact_id;
    account_id := c.account_id;
  else
    if t.id is null then
      raise exception 'Not found' using errcode = 'P0002';
    end if;
    scope_id := t.scope_id;
    contact_id := t.contact_id;
    account_id := t.account_id;
  end if;
  if not staff and not public.mod_client_portal_can_see(contact_id, account_id) then
    raise exception 'Not found' using errcode = 'P0002';
  end if;
  return next;
end;
$$;

-- from 006_server.sql
create or replace function public.mod_client_portal_add_attachment(
  _owner_type text, _owner_id uuid, _scope uuid,
  _path text, _file_name text, _mime_type text, _size bigint, _is_internal boolean, _uploaded_by uuid,
  _contact uuid default null, _account uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_id uuid;
begin
  perform public.mod_client_portal_assert_writable();
  if (select auth.role()) is distinct from 'service_role' then
    raise exception 'service role only' using errcode = '42501';
  end if;
  insert into public.mod_client_portal_attachments
    (scope_id, owner_type, owner_id, contact_id, account_id, path, file_name, mime_type, size_bytes, is_internal, uploaded_by)
  values (_scope, _owner_type, _owner_id, _contact, _account, _path, _file_name, _mime_type, _size, _is_internal, _uploaded_by)
  returning id into new_id;
  return new_id;
end;
$$;

