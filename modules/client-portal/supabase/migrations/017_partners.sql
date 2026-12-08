-- ============================================================================
-- 0.6.0 — Partners (CRM ≥ 1.7, kit ≥ 2.16; docs/ROLES.md, the CRM's
-- docs/PARTNERS.md).
--
-- Partner users (outside collaborators) work the TEAM side of the portal for
-- the accounts assigned to their partner company — the CRM's contract,
-- mod_crm_partner_account_ids(), decides which:
--
--   · read and reply to client messages on those accounts' threads (their
--     replies are team replies); internal notes only with the
--     client-portal.internal_notes permission;
--   · read those accounts' quotes, and edit drafts (sending stays staff);
--   · see those accounts' attachments and portal settings.
--
-- Partners are never the portal's clients (their own partner company's
-- account is not a client account). Staff previewing a partner company see
-- only its accounts here too.
--
-- Expand-only.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Permissions (Roles & Permissions). They apply to Partner users; staff use
-- the portal with their staff access.
-- ----------------------------------------------------------------------------
select public.kit_register_permissions('client-portal', $json$[
  {"key":"client-portal.messages.read","label":"Read client messages","category":"Client Portal","sort":0,
   "partner_ok":true,"description":"Partners: on their assigned accounts.",
   "defaults":{"owner":"all","admin":"all","editor":"all","author":"all","partner":"all"}},
  {"key":"client-portal.messages.reply","label":"Reply to clients","category":"Client Portal","sort":1,
   "partner_ok":true,
   "defaults":{"owner":"all","admin":"all","editor":"all","author":"all","partner":"all"}},
  {"key":"client-portal.internal_notes","label":"Read and write internal notes","category":"Client Portal","sort":2,
   "partner_ok":true,"description":"Team-only notes on client threads.",
   "defaults":{"owner":"all","admin":"all","editor":"all","author":"all"}},
  {"key":"client-portal.quotes.read","label":"Read quotes","category":"Client Portal","sort":3,
   "partner_ok":true,
   "defaults":{"owner":"all","admin":"all","editor":"all","author":"all","partner":"all"}},
  {"key":"client-portal.quotes.edit","label":"Edit draft quotes","category":"Client Portal","sort":4,
   "partner_ok":true,"description":"Sending a quote stays with staff.",
   "defaults":{"owner":"all","admin":"all","editor":"all","author":"all","partner":"all"}},
  {"key":"client-portal.settings.manage","label":"Portal settings and client access","category":"Client Portal","sort":5,
   "defaults":{"owner":"all","admin":"all"}}
]$json$::jsonb);

-- ----------------------------------------------------------------------------
-- Helpers
-- ----------------------------------------------------------------------------

-- The accounts the caller works on as a partner (or previewing one); empty
-- otherwise.
create or replace function public.mod_client_portal_partner_accounts()
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when (select auth.uid()) is null or public.mod_crm_partner_org() is null then '{}'::uuid[]
    else public.mod_crm_partner_account_ids()
  end;
$$;

-- What the page needs to know about a partner caller.
create or replace function public.mod_client_portal_partner()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'is_partner', public.mod_crm_is_partner(),
    'partner_org_id', public.mod_crm_partner_org(),
    'preview', public.mod_crm_partner_org() is not null and not public.mod_crm_is_partner(),
    'can', jsonb_build_object(
      'read_messages', public.has_permission('client-portal.messages.read'),
      'reply', public.has_permission('client-portal.messages.reply'),
      'internal_notes', public.has_permission('client-portal.internal_notes'),
      'read_quotes', public.has_permission('client-portal.quotes.read'),
      'edit_quotes', public.has_permission('client-portal.quotes.edit')
    )
  )
  where (select auth.uid()) is not null;
$$;

-- ----------------------------------------------------------------------------
-- Partners are never clients.
-- ----------------------------------------------------------------------------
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
  -- So do partners (0.6.0).
  if (select auth.uid()) is not null and public.mod_crm_is_partner() then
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
    active := public.mod_client_portal_active_account();
    if active is null then
      return;
    end if;
    ids := array[active];
    allowed := true;
  else
    ids := ident.account_ids;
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

-- The portal opens for partners (their team pages) while Partners are on.
create or replace function public.mod_client_portal_access_ok()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    public.mod_client_portal_is_staff()
    or ((select auth.uid()) is not null and public.mod_crm_is_partner())
    or exists (select 1 from public.mod_client_portal_identity()),
    false);
$$;

-- Partners reply as the team; internal notes need the permission.
create or replace function public.mod_client_portal_message_stamp()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if public.mod_client_portal_internal() then
    return new;
  end if;
  new.author_id := (select auth.uid());
  if public.mod_client_portal_is_staff() then
    new.author_kind := 'staff';
  elsif public.mod_crm_is_partner() and exists (
    select 1 from public.mod_client_portal_threads t
     where t.id = new.thread_id
       and t.account_id = any (public.mod_client_portal_partner_accounts())
  ) then
    new.author_kind := 'staff';
    if new.is_internal and not public.has_permission('client-portal.internal_notes') then
      new.is_internal := false;
    end if;
  else
    new.author_kind := 'client';
    new.is_internal := false;
  end if;
  new.channel := 'portal';
  new.created_at := now();
  return new;
end;
$$;

-- ----------------------------------------------------------------------------
-- Row access for partners, and the same narrowing for staff previewing one.
-- ----------------------------------------------------------------------------
drop policy if exists "mod_client_portal_threads: partner" on public.mod_client_portal_threads;
create policy "mod_client_portal_threads: partner" on public.mod_client_portal_threads
  for select to authenticated
  using (account_id = any ((select public.mod_client_portal_partner_accounts())::uuid[])
         and (select public.has_permission('client-portal.messages.read')));

drop policy if exists "mod_client_portal_threads: partner write" on public.mod_client_portal_threads;
create policy "mod_client_portal_threads: partner write" on public.mod_client_portal_threads
  for update to authenticated
  using (account_id = any ((select public.mod_client_portal_partner_accounts())::uuid[])
         and (select public.has_permission('client-portal.messages.reply')))
  with check (account_id = any ((select public.mod_client_portal_partner_accounts())::uuid[]));

drop policy if exists "mod_client_portal_threads: partner scope" on public.mod_client_portal_threads;
create policy "mod_client_portal_threads: partner scope" on public.mod_client_portal_threads
  as restrictive for all to authenticated
  using ((select public.mod_crm_partner_org()) is null
         or account_id = any ((select public.mod_client_portal_partner_accounts())::uuid[]))
  with check ((select public.mod_crm_partner_org()) is null
         or account_id = any ((select public.mod_client_portal_partner_accounts())::uuid[]));

drop policy if exists "mod_client_portal_messages: partner" on public.mod_client_portal_messages;
create policy "mod_client_portal_messages: partner" on public.mod_client_portal_messages
  for select to authenticated
  using (deleted_at is null
         and (not is_internal or (select public.has_permission('client-portal.internal_notes')))
         and exists (select 1 from public.mod_client_portal_threads t
                      where t.id = thread_id
                        and t.account_id = any ((select public.mod_client_portal_partner_accounts())::uuid[])));

drop policy if exists "mod_client_portal_messages: partner write" on public.mod_client_portal_messages;
create policy "mod_client_portal_messages: partner write" on public.mod_client_portal_messages
  for insert to authenticated
  with check (author_id = (select auth.uid())
              and (select public.has_permission('client-portal.messages.reply'))
              and exists (select 1 from public.mod_client_portal_threads t
                           where t.id = thread_id
                             and t.account_id = any ((select public.mod_client_portal_partner_accounts())::uuid[])));

drop policy if exists "mod_client_portal_messages: partner scope" on public.mod_client_portal_messages;
create policy "mod_client_portal_messages: partner scope" on public.mod_client_portal_messages
  as restrictive for all to authenticated
  using ((select public.mod_crm_partner_org()) is null
         or exists (select 1 from public.mod_client_portal_threads t
                     where t.id = thread_id
                       and t.account_id = any ((select public.mod_client_portal_partner_accounts())::uuid[])))
  with check ((select public.mod_crm_partner_org()) is null
         or exists (select 1 from public.mod_client_portal_threads t
                     where t.id = thread_id
                       and t.account_id = any ((select public.mod_client_portal_partner_accounts())::uuid[])));

drop policy if exists "mod_client_portal_quotes: partner" on public.mod_client_portal_quotes;
create policy "mod_client_portal_quotes: partner" on public.mod_client_portal_quotes
  for select to authenticated
  using (account_id = any ((select public.mod_client_portal_partner_accounts())::uuid[])
         and (select public.has_permission('client-portal.quotes.read')));

drop policy if exists "mod_client_portal_quotes: partner write" on public.mod_client_portal_quotes;
create policy "mod_client_portal_quotes: partner write" on public.mod_client_portal_quotes
  for update to authenticated
  using (status = 'draft'
         and account_id = any ((select public.mod_client_portal_partner_accounts())::uuid[])
         and (select public.has_permission('client-portal.quotes.edit')))
  with check (status = 'draft'
         and account_id = any ((select public.mod_client_portal_partner_accounts())::uuid[]));

drop policy if exists "mod_client_portal_quotes: partner scope" on public.mod_client_portal_quotes;
create policy "mod_client_portal_quotes: partner scope" on public.mod_client_portal_quotes
  as restrictive for all to authenticated
  using ((select public.mod_crm_partner_org()) is null
         or account_id = any ((select public.mod_client_portal_partner_accounts())::uuid[]))
  with check ((select public.mod_crm_partner_org()) is null
         or account_id = any ((select public.mod_client_portal_partner_accounts())::uuid[]));

drop policy if exists "mod_client_portal_quote_lines: partner write" on public.mod_client_portal_quote_lines;
create policy "mod_client_portal_quote_lines: partner write" on public.mod_client_portal_quote_lines
  for all to authenticated
  using ((select public.has_permission('client-portal.quotes.edit'))
         and exists (select 1 from public.mod_client_portal_quotes q
                      where q.id = quote_id and q.status = 'draft'
                        and q.account_id = any ((select public.mod_client_portal_partner_accounts())::uuid[])))
  with check ((select public.has_permission('client-portal.quotes.edit'))
         and exists (select 1 from public.mod_client_portal_quotes q
                      where q.id = quote_id and q.status = 'draft'
                        and q.account_id = any ((select public.mod_client_portal_partner_accounts())::uuid[])));

drop policy if exists "mod_client_portal_attachments: partner" on public.mod_client_portal_attachments;
create policy "mod_client_portal_attachments: partner" on public.mod_client_portal_attachments
  for select to authenticated
  using (account_id = any ((select public.mod_client_portal_partner_accounts())::uuid[])
         and (not is_internal or (select public.has_permission('client-portal.internal_notes'))));

drop policy if exists "mod_client_portal_attachments: partner scope" on public.mod_client_portal_attachments;
create policy "mod_client_portal_attachments: partner scope" on public.mod_client_portal_attachments
  as restrictive for all to authenticated
  using ((select public.mod_crm_partner_org()) is null
         or account_id = any ((select public.mod_client_portal_partner_accounts())::uuid[]));

drop policy if exists "mod_client_portal_accounts: partner" on public.mod_client_portal_accounts;
create policy "mod_client_portal_accounts: partner" on public.mod_client_portal_accounts
  for select to authenticated
  using (account_id = any ((select public.mod_client_portal_partner_accounts())::uuid[]));
