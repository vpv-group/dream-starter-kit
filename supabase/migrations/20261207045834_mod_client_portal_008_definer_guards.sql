-- Caller guards for SECURITY DEFINER helpers the API could reach.
--
-- Every function in `public` is callable over PostgREST
-- (POST /rest/v1/rpc/<fn>) and module SQL can't REVOKE, so a definer helper
-- has to check its caller itself. Calling each portal definer function as the
-- `anon` role and as a Supabase anonymous-user session showed these answering
-- anyone:
--
--   mod_client_portal_reply_address        minted a valid signed reply-by-email
--                                          address for any case or thread id
--   mod_client_portal_parse_reply_address  checked reply-address signatures
--   mod_client_portal_person_name          returned any user's display name
--                                          (or the local part of their email)
--   mod_client_portal_case_json            formatted a caller-supplied case row:
--                                          contact and owner names, reply count
--                                          and last activity of any case id
--   mod_client_portal_case_recipient       mapped a caller-supplied contact id
--                                          to its login (auth user id)
--   mod_client_portal_pick_owner           returned a CRM's default owner, or
--                                          the first staff user (when round
--                                          robin is off), for any scope
--   mod_client_portal_me                   returned the portal's settings
--
-- The other definer functions the kit's definer-guards scan lists already
-- refuse such callers (mod_client_portal_assert_client(), _is_staff(),
-- _internal(), _identity()) or return only public labels
-- (tests/rls/definer-guards.test.ts proves each one).
--
-- "Internal" below is mod_client_portal_internal(): the service role, or one
-- of the portal's own definer functions that set mod_client_portal.internal.
-- pg_trigger_depth() > 0 lets the portal's notification triggers through:
-- a trigger runs on a row someone was allowed to write.
--
-- Signatures, return types and volatility are unchanged.

-- Internal callers, staff, and clients who can see that case or thread.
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
  if coalesce((select auth.role()), '') = 'anon' then
    return null;
  end if;
  if not (public.mod_client_portal_internal()
          or pg_trigger_depth() > 0
          or public.mod_client_portal_is_staff()
          or (_kind = 'c' and exists (
                select 1 from public.mod_crm_cases c
                 where c.id = _id and c.deleted_at is null
                   and public.mod_client_portal_can_see(c.contact_id, c.account_id)))
          or (_kind = 't' and exists (
                select 1 from public.mod_client_portal_threads t
                 where t.id = _id and public.mod_client_portal_can_see(t.contact_id, t.account_id)))) then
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

-- Only mod_client_portal_apply_inbound_email (service role) parses addresses.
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
  if coalesce(current_setting('mod_client_portal.internal', true), '') <> 'on'
     and coalesce((select auth.role()), '') in ('anon', 'authenticated') then
    raise exception 'mod_client_portal_parse_reply_address: not allowed' using errcode = '42501';
  end if;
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

-- Names show to portal users (staff or clients) and inside the portal's own
-- functions and triggers; null for anyone else.
create or replace function public.mod_client_portal_person_name(_user uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when coalesce((select auth.role()), '') = 'anon' then null
    when not (public.mod_client_portal_internal()
              or pg_trigger_depth() > 0
              or public.mod_client_portal_access_ok()) then null
    else (select coalesce(nullif(btrim(p.display_name), ''), split_part(p.email, '@', 1), 'Support')
            from public.profiles p where p.id = _user)
  end;
$$;

-- The row comes from the caller, so it must match a stored case (id, contact,
-- owner) the caller may see. mod_client_portal_cases()/_case() pass rows they
-- already selected under the same rule.
create or replace function public.mod_client_portal_case_json(_c public.mod_crm_cases, _me uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when coalesce((select auth.role()), '') = 'anon' then null
    when not (public.mod_client_portal_internal()
              or public.mod_client_portal_is_staff()
              or exists (select 1 from public.mod_crm_cases k
                          where k.id = _c.id
                            and k.contact_id is not distinct from _c.contact_id
                            and k.owner_id is not distinct from _c.owner_id
                            and public.mod_client_portal_can_see(k.contact_id, k.account_id))) then null
    else jsonb_build_object(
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
         where cc.case_id = _c.id and cc.is_published and cc.deleted_at is null)))
  end;
$$;

-- Used by the case notification triggers only.
create or replace function public.mod_client_portal_case_recipient(_case public.mod_crm_cases)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when coalesce((select auth.role()), '') = 'anon' then null
    when not (public.mod_client_portal_internal() or pg_trigger_depth() > 0) then null
    else (select k.linked_user_id from public.mod_crm_contacts k
           where k.id = _case.contact_id and k.linked_user_id is not null
             and (select s.access from public.mod_client_portal_site s where s.id) <> 'off'
             and not exists (select 1 from public.mod_client_portal_contacts pc
                              where pc.contact_id = k.id and pc.status = 'disabled'))
  end;
$$;

-- Called while creating a case, opportunity or thread assignment: from the
-- portal's definer functions (internal flag set), the message trigger, and
-- inbound email (service role).
create or replace function public.mod_client_portal_pick_owner(_scope uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  pick uuid;
begin
  if pg_trigger_depth() = 0
     and coalesce(current_setting('mod_client_portal.internal', true), '') <> 'on'
     and coalesce((select auth.role()), '') in ('anon', 'authenticated') then
    raise exception 'mod_client_portal_pick_owner: not allowed' using errcode = '42501';
  end if;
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

-- Signed-in, non-anonymous users only (the portal pages need a login).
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
  result jsonb;
begin
  if (select auth.uid()) is null
     or coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) then
    raise exception 'Sign in to use the client portal.' using errcode = '42501';
  end if;
  scope := public.mod_crm_company_scope();
  staff := public.mod_client_portal_is_staff();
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
