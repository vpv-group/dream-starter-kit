-- ============================================================================
-- 0.4.0 — staff see the client pages as clients do.
--
-- On the client pages (/a/portal, /a/tickets, /a/messages, /a/forms,
-- /a/quotes) the portal's web client sends `x-client-portal-view`: the
-- workspace picked in the sidebar switcher (a uuid), or `all`. For staff, a
-- request carrying it is answered the way a member preview is (011): staff
-- shortcuts off, client-visible rows only, read-only, with no contact. It
-- covers that workspace's CRM Account, or, for `all`, every Account whose
-- clients can open the portal.
--
-- Anyone else's header is ignored: it can only narrow what staff already
-- see. Staff tools (quotes editor, access) and "All workspaces" don't send it.
--
-- Expand-only: new functions, and functions replaced with the same signature.
-- ============================================================================

-- The client view a staff member asked for on this request: 'all', a
-- workspace id, or null (not staff, no header, or a malformed value).
create or replace function public.mod_client_portal_staff_view()
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v text;
begin
  if (select auth.uid()) is null
     or coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false)
     or not coalesce((select p.is_staff from public.profiles p
                       where p.id = (select auth.uid())), false) then
    return null;
  end if;
  begin
    v := nullif(current_setting('request.headers', true), '')::json ->> 'x-client-portal-view';
  exception when others then
    return null;
  end;
  if v = 'all'
     or v ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return v;
  end if;
  return null;
end;
$$;

-- Can this Account's clients open the portal? (The check 011's preview made.)
create or replace function public.mod_client_portal_account_open(_account uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  site public.mod_client_portal_site;
begin
  if (select auth.uid()) is null then
    return false;
  end if;
  select * into site from public.mod_client_portal_site where id;
  if site.access is null or site.access = 'off' then
    return false;
  end if;
  if site.tenancy = 'workspace' then
    -- One company per workspace: a linked workspace's members are its clients.
    return exists (select 1 from public.mod_crm_accounts a
                    where a.id = _account and a.linked_org_id is not null);
  end if;
  return site.access = 'everyone'
      or exists (select 1 from public.mod_client_portal_accounts a
                  where a.account_id = _account and a.enabled)
      or exists (select 1 from public.mod_client_portal_contacts pc
                   join public.mod_crm_contacts c on c.id = pc.contact_id
                  where c.account_id = _account and pc.status in ('invited', 'active'));
end;
$$;

-- The Accounts a preview or a staff client view covers (empty when none).
create or replace function public.mod_client_portal_view_accounts()
returns uuid[]
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v text;
  scope uuid;
  ids uuid[];
begin
  if (select auth.uid()) is null then
    return '{}';
  end if;
  scope := public.mod_crm_company_scope();
  if public.mod_client_portal_preview_org() is not null then
    ids := array_remove(array[public.mod_client_portal_preview_account()], null);
  else
    v := public.mod_client_portal_staff_view();
    if v is null then
      return '{}';
    end if;
    select coalesce(array_agg(a.id order by a.name), '{}') into ids
      from public.mod_crm_accounts a
     where a.scope_id = scope
       and a.deleted_at is null
       and (v = 'all' or a.linked_org_id = v::uuid);
  end if;
  select coalesce(array_agg(x order by o), '{}') into ids
    from unnest(ids) with ordinality as t(x, o)
   where public.mod_client_portal_account_open(x);
  return ids;
end;
$$;

-- Previewing now also covers a staff client view, so `is_staff()` is false,
-- writes are refused and the restrictive insert policies apply, unchanged.
create or replace function public.mod_client_portal_previewing()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select auth.uid()) is not null
     and (public.mod_client_portal_preview_org() is not null
          or public.mod_client_portal_staff_view() is not null);
$$;

-- Identity: while previewing (or in a staff client view), the covered
-- Accounts, account-wide, with no contact. Otherwise as in 011.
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
    ids := public.mod_client_portal_view_accounts();
    if cardinality(ids) = 0 then
      return;
    end if;
    scope_id := public.mod_crm_company_scope();
    contact_id := null;
    account_ids := ids;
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

-- me(): adds `staff_view` ('all', a workspace id, or null) so the page can
-- say whose view staff are looking at.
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
    'staff_view', case when public.mod_client_portal_preview_org() is null
                       then public.mod_client_portal_staff_view() end,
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
