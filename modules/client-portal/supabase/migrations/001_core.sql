-- Client portal · core: settings, who may use the portal, identity helpers,
-- attachments, form routes, inbound email log.
--
-- The portal is the CLIENT view of the CRM's company CRM: a client is a CRM
-- Contact linked to their login (mod_crm_customer_identity()); their company
-- is an Account linked to their workspace. Staff work in the CRM (/a/crm)
-- and in the portal's staff inbox. CRM tables are never readable by clients:
-- the portal reaches them only through its own SECURITY DEFINER functions,
-- which filter everything by the caller's identity (docs/DATA.md).

-- ============================================================================
-- Helpers
-- ============================================================================

-- System code: service role, a session with no JWT, or a portal definer
-- function that turned on the transaction-local flag.
create or replace function public.mod_client_portal_internal()
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce(current_setting('mod_client_portal.internal', true), '') = 'on'
      or coalesce((select auth.role()), '') not in ('authenticated', 'anon');
$$;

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
  and not coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false);
$$;

-- ============================================================================
-- Settings (one row) — edited on the module's page in /admin
-- ============================================================================

create table if not exists public.mod_client_portal_site (
  id boolean primary key default true check (id),
  -- off: nobody but staff; invited: accounts/contacts staff enabled;
  -- everyone: every signed-up customer with a CRM contact.
  access text not null default 'invited' check (access in ('off', 'invited', 'everyone')),
  -- own: a client sees their own tickets; account: their whole company's.
  default_visibility text not null default 'account' check (default_visibility in ('own', 'account')),
  -- CRM case status → what clients see: {"Waiting on Customer": {"label":
  -- "Waiting on you","tone":"warning","waiting":true}, …}. Statuses not
  -- listed show under their CRM label.
  status_labels jsonb not null default '{
    "New": {"label": "Open", "tone": "info"},
    "Working": {"label": "In progress", "tone": "warning"},
    "Waiting on Customer": {"label": "Waiting on you", "tone": "warning", "waiting": true},
    "Escalated": {"label": "In progress", "tone": "warning"},
    "Closed": {"label": "Closed", "tone": "success"}
  }'::jsonb check (jsonb_typeof(status_labels) = 'object'),
  client_types text[] not null default array['Problem', 'Question', 'Feature Request'],
  client_priorities text[] not null default array['High', 'Medium', 'Low'],
  -- Status a case moves to when the client replies to a waiting or closed case.
  reply_status text not null default 'Working',
  reopen_on_reply boolean not null default true,
  -- New portal cases: the CRM's round-robin, else its default owner.
  assign_round_robin boolean not null default true,
  messaging_enabled boolean not null default true,
  forms_enabled boolean not null default true,
  quotes_enabled boolean not null default true,
  -- Reply by email: <reply_local>+<kind>.<id>.<sig>@<inbound_domain>.
  reply_by_email boolean not null default false,
  reply_local text not null default 'support' check (reply_local ~ '^[a-z0-9._-]{1,40}$'),
  inbound_domain text check (inbound_domain is null or inbound_domain ~ '^[a-z0-9.-]+\.[a-z]{2,}$'),
  -- Email from an unknown sender with no reply token becomes a new case.
  email_to_case boolean not null default false,
  quote_valid_days int not null default 30 check (quote_valid_days between 1 and 365),
  quote_currency text not null default 'USD' check (quote_currency ~ '^[A-Z]{3}$'),
  quote_accept_stage text not null default 'Closed Won',
  quote_terms text,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id) on delete set null
);
insert into public.mod_client_portal_site (id) values (true) on conflict do nothing;

alter table public.mod_client_portal_site enable row level security;

-- Signed-in users read the settings (clients need the labels and features);
-- writes go through mod_client_portal_save_settings (staff only).
drop policy if exists "mod_client_portal_site: read" on public.mod_client_portal_site;
create policy "mod_client_portal_site: read" on public.mod_client_portal_site
  for select to authenticated using (true);
drop policy if exists "mod_client_portal_site: no anon" on public.mod_client_portal_site;
create policy "mod_client_portal_site: no anon" on public.mod_client_portal_site
  as restrictive for all to authenticated
  using (coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false);

-- The key that signs reply-by-email addresses. Deny-all: definer functions only.
create table if not exists public.mod_client_portal_site_secrets (
  id boolean primary key default true check (id),
  reply_key text not null default encode(extensions.gen_random_bytes(32), 'hex'),
  created_at timestamptz not null default now()
);
insert into public.mod_client_portal_site_secrets (id) values (true) on conflict do nothing;
alter table public.mod_client_portal_site_secrets enable row level security;

-- ============================================================================
-- Who may use the portal
-- ============================================================================

-- Accounts staff opened the portal to (access = invited), and per-account
-- visibility overrides.
create table if not exists public.mod_client_portal_accounts (
  account_id uuid primary key references public.mod_crm_accounts (id) on delete cascade,
  scope_id uuid not null references public.mod_crm_settings (scope_id) on delete cascade,
  enabled boolean not null default true,
  visibility text check (visibility is null or visibility in ('own', 'account')),
  enabled_by uuid references public.profiles (id) on delete set null default auth.uid(),
  enabled_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists mod_client_portal_accounts_scope_idx on public.mod_client_portal_accounts (scope_id);

create table if not exists public.mod_client_portal_contacts (
  contact_id uuid primary key references public.mod_crm_contacts (id) on delete cascade,
  scope_id uuid not null references public.mod_crm_settings (scope_id) on delete cascade,
  status text not null default 'invited' check (status in ('invited', 'active', 'disabled')),
  invited_by uuid references public.profiles (id) on delete set null default auth.uid(),
  invited_at timestamptz not null default now(),
  activated_at timestamptz,
  last_seen_at timestamptz,
  updated_at timestamptz not null default now()
);
create index if not exists mod_client_portal_contacts_scope_idx on public.mod_client_portal_contacts (scope_id);

alter table public.mod_client_portal_accounts enable row level security;
alter table public.mod_client_portal_contacts enable row level security;

drop policy if exists "mod_client_portal_accounts: staff" on public.mod_client_portal_accounts;
create policy "mod_client_portal_accounts: staff" on public.mod_client_portal_accounts
  for all to authenticated
  using (public.mod_client_portal_is_staff()) with check (public.mod_client_portal_is_staff());
drop policy if exists "mod_client_portal_contacts: staff" on public.mod_client_portal_contacts;
create policy "mod_client_portal_contacts: staff" on public.mod_client_portal_contacts
  for all to authenticated
  using (public.mod_client_portal_is_staff()) with check (public.mod_client_portal_is_staff());

-- ============================================================================
-- Identity
-- ============================================================================

-- The caller as a portal client: their Contact, Accounts and visibility, or
-- no row (not a client, or not allowed in). Staff get no row here.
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
begin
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
  -- coalesce: no portal row for the contact (status null) must mean "not
  -- invited", never NULL falling through the check below.
  allowed := coalesce(
    site.access = 'everyone'
    or status in ('invited', 'active')
    or exists (select 1 from public.mod_client_portal_accounts a
                where a.account_id = any(ident.account_ids) and a.enabled),
    false);
  if not allowed then
    return;
  end if;
  -- Account-wide visibility if the site default or an enabled account says so.
  select coalesce(
    (select 'account' from public.mod_client_portal_accounts a
      where a.account_id = any(ident.account_ids) and a.enabled and a.visibility = 'account' limit 1),
    case when site.default_visibility = 'account'
              and not exists (select 1 from public.mod_client_portal_accounts a
                               where a.account_id = any(ident.account_ids) and a.visibility = 'own')
         then 'account' end,
    'own') into vis;
  scope_id := ident.scope_id;
  contact_id := ident.contact_id;
  account_ids := ident.account_ids;
  visibility := vis;
  return next;
end;
$$;

-- The module access check (manifest access.check): staff, or a client who
-- may use the portal. Fails closed.
create or replace function public.mod_client_portal_access_ok()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    public.mod_client_portal_is_staff()
    or exists (select 1 from public.mod_client_portal_identity()),
    false);
$$;

-- May the caller see a record belonging to this contact/account?
create or replace function public.mod_client_portal_can_see(_contact uuid, _account uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    public.mod_client_portal_is_staff()
    or exists (
      select 1 from public.mod_client_portal_identity() i
       where i.contact_id = _contact
          or (i.visibility = 'account' and _account is not null and _account = any(i.account_ids))
    ),
    false);
$$;

-- For RPCs: raise an error a client can show unless the caller is a client
-- who may use the portal. (Callers then read mod_client_portal_identity().)
create or replace function public.mod_client_portal_assert_client()
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.mod_client_portal_identity()) then
    return;
  end if;
  if public.mod_client_portal_is_staff() then
    raise exception 'Staff work in the CRM and the client inbox; the portal shows a client''s own tickets.'
      using errcode = '42501', hint = 'staff';
  end if;
  raise exception 'You don''t have access to the client portal.' using errcode = '42501';
end;
$$;

-- ============================================================================
-- Attachments (bytes in the private `mod-client-portal` storage bucket,
-- written and served by the module's server routes)
-- ============================================================================

create table if not exists public.mod_client_portal_attachments (
  id uuid primary key default gen_random_uuid(),
  scope_id uuid not null references public.mod_crm_settings (scope_id) on delete cascade,
  owner_type text not null check (owner_type in ('case', 'case_comment', 'thread', 'message', 'quote')),
  owner_id uuid not null,
  -- For visibility checks without a join per owner type.
  contact_id uuid references public.mod_crm_contacts (id) on delete set null,
  account_id uuid references public.mod_crm_accounts (id) on delete set null,
  path text not null unique,
  file_name text not null check (char_length(file_name) between 1 and 255),
  mime_type text not null,
  size_bytes bigint not null check (size_bytes between 1 and 26214400),
  -- Staff-only attachments (internal notes) are hidden from clients.
  is_internal boolean not null default false,
  uploaded_by uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists mod_client_portal_attachments_owner_idx
  on public.mod_client_portal_attachments (owner_type, owner_id);

alter table public.mod_client_portal_attachments enable row level security;
drop policy if exists "mod_client_portal_attachments: read" on public.mod_client_portal_attachments;
create policy "mod_client_portal_attachments: read" on public.mod_client_portal_attachments
  for select to authenticated using (
    public.mod_client_portal_is_staff()
    or (not is_internal and public.mod_client_portal_can_see(contact_id, account_id)));
drop policy if exists "mod_client_portal_attachments: staff delete" on public.mod_client_portal_attachments;
create policy "mod_client_portal_attachments: staff delete" on public.mod_client_portal_attachments
  for delete to authenticated using (public.mod_client_portal_is_staff());

-- ============================================================================
-- Forms in the portal (Payload form-builder forms) and what a submission does
-- ============================================================================

create table if not exists public.mod_client_portal_form_routes (
  form_id text primary key,
  show_in_portal boolean not null default true,
  action text not null default 'case' check (action in ('case', 'opportunity', 'store')),
  case_type text,
  case_priority text,
  opportunity_stage text,
  title text,
  description text,
  sort_order int not null default 100,
  updated_at timestamptz not null default now()
);
alter table public.mod_client_portal_form_routes enable row level security;
drop policy if exists "mod_client_portal_form_routes: read" on public.mod_client_portal_form_routes;
create policy "mod_client_portal_form_routes: read" on public.mod_client_portal_form_routes
  for select to authenticated using (
    public.mod_client_portal_is_staff() or (show_in_portal and public.mod_client_portal_access_ok()));
drop policy if exists "mod_client_portal_form_routes: staff write" on public.mod_client_portal_form_routes;
create policy "mod_client_portal_form_routes: staff write" on public.mod_client_portal_form_routes
  for all to authenticated
  using (public.mod_client_portal_is_staff()) with check (public.mod_client_portal_is_staff());

-- ============================================================================
-- Inbound email log (dedupe + audit). Written by the inbound route only.
-- ============================================================================

create table if not exists public.mod_client_portal_inbound_emails (
  id uuid primary key default gen_random_uuid(),
  message_id text not null unique,
  provider text not null,
  from_address text,
  to_addresses text[] not null default '{}',
  subject text,
  routed_kind text check (routed_kind is null or routed_kind in ('case', 'thread', 'new_case')),
  routed_id uuid,
  status text not null check (status in ('applied', 'ignored', 'rejected')),
  reason text,
  received_at timestamptz not null default now()
);
create index if not exists mod_client_portal_inbound_emails_received_idx
  on public.mod_client_portal_inbound_emails (received_at desc);
alter table public.mod_client_portal_inbound_emails enable row level security;
drop policy if exists "mod_client_portal_inbound_emails: staff read" on public.mod_client_portal_inbound_emails;
create policy "mod_client_portal_inbound_emails: staff read" on public.mod_client_portal_inbound_emails
  for select to authenticated using (public.mod_client_portal_is_staff());

-- ============================================================================
-- Settings RPCs (staff)
-- ============================================================================

create or replace function public.mod_client_portal_save_settings(_patch jsonb)
returns public.mod_client_portal_site
language plpgsql
security definer
set search_path = ''
as $$
declare
  allowed text[] := array[
    'access', 'default_visibility', 'status_labels', 'client_types', 'client_priorities',
    'reply_status', 'reopen_on_reply', 'assign_round_robin', 'messaging_enabled',
    'forms_enabled', 'quotes_enabled', 'reply_by_email', 'reply_local', 'inbound_domain',
    'email_to_case', 'quote_valid_days', 'quote_currency', 'quote_accept_stage', 'quote_terms'];
  k text;
  row public.mod_client_portal_site;
begin
  if not public.mod_client_portal_is_staff() and not public.mod_client_portal_internal() then
    raise exception 'Only staff change the client portal settings.' using errcode = '42501';
  end if;
  if jsonb_typeof(_patch) <> 'object' then
    raise exception 'Settings must be an object' using errcode = '22023';
  end if;
  for k in select jsonb_object_keys(_patch) loop
    if not (k = any(allowed)) then
      raise exception 'Unknown setting %', k using errcode = '22023';
    end if;
  end loop;
  select * into row from public.mod_client_portal_site where id;
  row := jsonb_populate_record(row, _patch);
  update public.mod_client_portal_site s set
    access = row.access,
    default_visibility = row.default_visibility,
    status_labels = row.status_labels,
    client_types = row.client_types,
    client_priorities = row.client_priorities,
    reply_status = row.reply_status,
    reopen_on_reply = row.reopen_on_reply,
    assign_round_robin = row.assign_round_robin,
    messaging_enabled = row.messaging_enabled,
    forms_enabled = row.forms_enabled,
    quotes_enabled = row.quotes_enabled,
    reply_by_email = row.reply_by_email,
    reply_local = row.reply_local,
    inbound_domain = nullif(lower(btrim(coalesce(row.inbound_domain, ''))), ''),
    email_to_case = row.email_to_case,
    quote_valid_days = row.quote_valid_days,
    quote_currency = upper(row.quote_currency),
    quote_accept_stage = row.quote_accept_stage,
    quote_terms = row.quote_terms,
    updated_at = now(),
    updated_by = (select auth.uid())
  where s.id
  returning * into row;
  return row;
end;
$$;

-- Enable or disable the portal for an account (staff).
create or replace function public.mod_client_portal_set_account(
  _account uuid, _enabled boolean, _visibility text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  s uuid;
begin
  if not public.mod_client_portal_is_staff() then
    raise exception 'Only staff manage portal access.' using errcode = '42501';
  end if;
  select a.scope_id into s from public.mod_crm_accounts a
   where a.id = _account and a.scope_id = public.mod_crm_company_scope();
  if s is null then
    raise exception 'Account not found in the company CRM' using errcode = 'P0002';
  end if;
  insert into public.mod_client_portal_accounts (account_id, scope_id, enabled, visibility)
  values (_account, s, coalesce(_enabled, true), _visibility)
  on conflict (account_id) do update
    set enabled = excluded.enabled, visibility = excluded.visibility, updated_at = now();
end;
$$;

-- Invite, re-enable or disable a contact (staff). Returns the contact's
-- login (null when they haven't signed up yet: the server route invites
-- them by email).
create or replace function public.mod_client_portal_set_contact(_contact uuid, _status text)
returns table (linked_user_id uuid, email text, name text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  c record;
begin
  if not public.mod_client_portal_is_staff() then
    raise exception 'Only staff manage portal access.' using errcode = '42501';
  end if;
  if _status not in ('invited', 'active', 'disabled') then
    raise exception 'Unknown status %', _status using errcode = '22023';
  end if;
  select k.id, k.scope_id, k.linked_user_id, k.email, k.name into c from public.mod_crm_contacts k
   where k.id = _contact and k.scope_id = public.mod_crm_company_scope() and k.deleted_at is null;
  if not found then
    raise exception 'Contact not found in the company CRM' using errcode = 'P0002';
  end if;
  insert into public.mod_client_portal_contacts (contact_id, scope_id, status)
  values (c.id, c.scope_id, _status)
  on conflict (contact_id) do update
    set status = case when excluded.status = 'invited'
                           and public.mod_client_portal_contacts.status = 'active'
                      then 'active' else excluded.status end,
        invited_at = case when excluded.status = 'invited' then now()
                          else public.mod_client_portal_contacts.invited_at end,
        updated_at = now();
  linked_user_id := c.linked_user_id;
  email := c.email;
  name := c.name;
  return next;
end;
$$;
