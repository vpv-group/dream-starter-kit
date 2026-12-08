-- Client portal · sync with external tools (provider interface).
--
-- Adapter modules (client-portal-adapter-linear, -github, -monday, -notion, …)
-- register a provider here and sync portal work items through the hub
-- services in @acme/mod-client-portal/server (docs/SYNC.md). This release
-- ships the contract only: providers, connections, external-id links, an
-- outbox fed by triggers, inbound dedupe and run history.
--
-- Account/contact sync with CRMs (HubSpot, Salesforce) belongs to the CRM's
-- own connector modules (dream-mod-crm docs/CONNECTORS.md), not here.

create table if not exists public.mod_client_portal_providers (
  slug text primary key check (slug ~ '^[a-z][a-z0-9-]{1,40}$'),
  name text not null,
  description text,
  -- What it can sync: case, case_comment, thread, message, quote.
  kinds text[] not null default array['case', 'case_comment']::text[]
    check (kinds <@ array['case', 'case_comment', 'thread', 'message', 'quote']::text[]),
  icon text,
  settings_href text check (settings_href is null or settings_href ~ '^/[^/\\]'),
  created_at timestamptz not null default now()
);

create table if not exists public.mod_client_portal_connections (
  id uuid primary key default gen_random_uuid(),
  provider text not null references public.mod_client_portal_providers (slug) on delete cascade,
  label text not null,
  status text not null default 'active' check (status in ('active', 'paused', 'error')),
  direction text not null default 'both' check (direction in ('push', 'pull', 'both')),
  -- Filters and mappings (types, labels, accounts, status map, whether
  -- comments sync) — interpreted by the engine (src/sync).
  config jsonb not null default '{}' check (jsonb_typeof(config) = 'object'),
  -- Provider-specific pull cursor.
  cursor jsonb,
  last_synced_at timestamptz,
  last_error text,
  created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Tokens, encrypted by the adapter (deny-all RLS: service role only).
create table if not exists public.mod_client_portal_connection_secrets (
  connection_id uuid primary key references public.mod_client_portal_connections (id) on delete cascade,
  secret_enc text not null,
  key_version int not null default 1,
  updated_at timestamptz not null default now()
);

create table if not exists public.mod_client_portal_external_links (
  id uuid primary key default gen_random_uuid(),
  connection_id uuid not null references public.mod_client_portal_connections (id) on delete cascade,
  local_kind text not null check (local_kind in ('case', 'case_comment', 'thread', 'message', 'quote')),
  local_id uuid not null,
  external_id text not null,
  external_url text check (external_url is null or external_url ~ '^https://'),
  -- Version/etag of the external object last seen or written (echo
  -- suppression and conflict detection).
  external_version text,
  last_synced_at timestamptz not null default now(),
  unique (connection_id, local_kind, local_id),
  unique (connection_id, local_kind, external_id)
);
create index if not exists mod_client_portal_external_links_local_idx
  on public.mod_client_portal_external_links (local_kind, local_id);

create table if not exists public.mod_client_portal_sync_outbox (
  id bigint generated always as identity primary key,
  connection_id uuid not null references public.mod_client_portal_connections (id) on delete cascade,
  local_kind text not null,
  local_id uuid not null,
  op text not null check (op in ('upsert', 'delete')),
  changed_fields text[] not null default '{}',
  changed_at timestamptz not null default now(),
  attempts int not null default 0,
  claimed_until timestamptz,
  last_error text,
  processed_at timestamptz
);
create index if not exists mod_client_portal_sync_outbox_pending_idx
  on public.mod_client_portal_sync_outbox (connection_id, id) where processed_at is null;

create table if not exists public.mod_client_portal_sync_inbound (
  connection_id uuid not null references public.mod_client_portal_connections (id) on delete cascade,
  event_key text not null,
  received_at timestamptz not null default now(),
  primary key (connection_id, event_key)
);

create table if not exists public.mod_client_portal_sync_runs (
  id uuid primary key default gen_random_uuid(),
  connection_id uuid not null references public.mod_client_portal_connections (id) on delete cascade,
  direction text not null check (direction in ('push', 'pull')),
  status text not null check (status in ('success', 'error')),
  counts jsonb not null default '{}',
  error text,
  started_at timestamptz not null default now(),
  finished_at timestamptz
);
create index if not exists mod_client_portal_sync_runs_conn_idx
  on public.mod_client_portal_sync_runs (connection_id, started_at desc);

alter table public.mod_client_portal_providers enable row level security;
alter table public.mod_client_portal_connections enable row level security;
alter table public.mod_client_portal_connection_secrets enable row level security;
alter table public.mod_client_portal_external_links enable row level security;
alter table public.mod_client_portal_sync_outbox enable row level security;
alter table public.mod_client_portal_sync_inbound enable row level security;
alter table public.mod_client_portal_sync_runs enable row level security;

-- Staff read everything but secrets; staff manage connections. Adapters
-- (service role) write the rest.
do $$
declare
  t text;
begin
  foreach t in array array['providers', 'connections', 'external_links', 'sync_outbox', 'sync_runs'] loop
    execute format('drop policy if exists "mod_client_portal_%1$s: staff read" on public.mod_client_portal_%1$s', t);
    execute format($p$create policy "mod_client_portal_%1$s: staff read" on public.mod_client_portal_%1$s
      for select to authenticated using (public.mod_client_portal_is_staff())$p$, t);
  end loop;
end;
$$;
drop policy if exists "mod_client_portal_connections: staff write" on public.mod_client_portal_connections;
create policy "mod_client_portal_connections: staff write" on public.mod_client_portal_connections
  for update to authenticated
  using (public.mod_client_portal_is_staff()) with check (public.mod_client_portal_is_staff());
drop policy if exists "mod_client_portal_connections: staff delete" on public.mod_client_portal_connections;
create policy "mod_client_portal_connections: staff delete" on public.mod_client_portal_connections
  for delete to authenticated using (public.mod_client_portal_is_staff());

-- Adapters register from their migrations; drop.sql unregisters.
create or replace function public.mod_client_portal_register_provider(
  _slug text, _name text, _description text default null,
  _kinds text[] default array['case', 'case_comment']::text[],
  _icon text default null, _settings_href text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce((select auth.role()), '') in ('authenticated', 'anon') then
    raise exception 'internal client portal function' using errcode = '42501';
  end if;
  insert into public.mod_client_portal_providers (slug, name, description, kinds, icon, settings_href)
  values (_slug, _name, _description, _kinds, _icon, _settings_href)
  on conflict (slug) do update
    set name = excluded.name, description = excluded.description, kinds = excluded.kinds,
        icon = excluded.icon, settings_href = excluded.settings_href;
end;
$$;

create or replace function public.mod_client_portal_unregister_provider(_slug text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce((select auth.role()), '') in ('authenticated', 'anon') then
    raise exception 'internal client portal function' using errcode = '42501';
  end if;
  delete from public.mod_client_portal_providers where slug = _slug;
end;
$$;

-- ============================================================================
-- Outbox feed: changes to syncable records, per active connection that
-- handles that kind. Filtering by the connection's config happens in the
-- engine (src/sync/engine.ts), which also skips echoes of its own writes.
-- ============================================================================

create or replace function public.mod_client_portal_enqueue_sync()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  kind text := tg_argv[0];
  rec record := case when tg_op = 'DELETE' then old else new end;
  changed text[] := '{}';
  k text;
begin
  if not exists (
    select 1 from public.mod_client_portal_connections c
      join public.mod_client_portal_providers p on p.slug = c.provider
     where c.status = 'active' and c.direction in ('push', 'both') and kind = any(p.kinds)) then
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
  insert into public.mod_client_portal_sync_outbox (connection_id, local_kind, local_id, op, changed_fields)
  select c.id, kind, rec.id, case when tg_op = 'DELETE' then 'delete' else 'upsert' end, changed
    from public.mod_client_portal_connections c
    join public.mod_client_portal_providers p on p.slug = c.provider
   where c.status = 'active' and c.direction in ('push', 'both') and kind = any(p.kinds)
     -- The connection that wrote this change doesn't get it back.
     and c.id::text is distinct from nullif(current_setting('mod_client_portal.sync_connection', true), '');
  return null;
exception when others then
  return null;
end;
$$;

drop trigger if exists mod_client_portal_cases_sync on public.mod_crm_cases;
create trigger mod_client_portal_cases_sync
  after insert or update or delete on public.mod_crm_cases
  for each row execute function public.mod_client_portal_enqueue_sync('case');
drop trigger if exists mod_client_portal_case_comments_sync on public.mod_crm_case_comments;
create trigger mod_client_portal_case_comments_sync
  after insert or update or delete on public.mod_crm_case_comments
  for each row execute function public.mod_client_portal_enqueue_sync('case_comment');
drop trigger if exists mod_client_portal_threads_sync on public.mod_client_portal_threads;
create trigger mod_client_portal_threads_sync
  after insert or update or delete on public.mod_client_portal_threads
  for each row execute function public.mod_client_portal_enqueue_sync('thread');
drop trigger if exists mod_client_portal_messages_sync on public.mod_client_portal_messages;
create trigger mod_client_portal_messages_sync
  after insert or update on public.mod_client_portal_messages
  for each row execute function public.mod_client_portal_enqueue_sync('message');
drop trigger if exists mod_client_portal_quotes_sync on public.mod_client_portal_quotes;
create trigger mod_client_portal_quotes_sync
  after insert or update or delete on public.mod_client_portal_quotes
  for each row execute function public.mod_client_portal_enqueue_sync('quote');

-- Lease pending outbox rows of a provider's connections (service role).
create or replace function public.mod_client_portal_sync_claim(_provider text, _limit int default 50)
returns setof public.mod_client_portal_sync_outbox
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.role()) is distinct from 'service_role' then
    raise exception 'service role only' using errcode = '42501';
  end if;
  return query
  update public.mod_client_portal_sync_outbox o
     set claimed_until = now() + interval '5 minutes', attempts = o.attempts + 1
   where o.id in (
     select x.id from public.mod_client_portal_sync_outbox x
       join public.mod_client_portal_connections c on c.id = x.connection_id
      where c.provider = _provider and c.status = 'active'
        and x.processed_at is null and x.attempts < 10
        and (x.claimed_until is null or x.claimed_until < now())
      order by x.id
      limit greatest(1, least(coalesce(_limit, 50), 500))
      for update of x skip locked)
  returning o.*;
end;
$$;

-- Mark claimed outbox rows done (or failed, with the error). Service role.
create or replace function public.mod_client_portal_sync_complete(_ids bigint[], _error text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.role()) is distinct from 'service_role' then
    raise exception 'service role only' using errcode = '42501';
  end if;
  update public.mod_client_portal_sync_outbox
     set processed_at = case when _error is null then now() end,
         last_error = _error,
         claimed_until = case when _error is null then claimed_until end
   where id = any(_ids);
end;
$$;

-- Record (or update) the external object a local record maps to. Service role.
create or replace function public.mod_client_portal_sync_link(
  _connection uuid, _kind text, _local_id uuid, _external_id text,
  _external_url text default null, _version text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.role()) is distinct from 'service_role' then
    raise exception 'service role only' using errcode = '42501';
  end if;
  insert into public.mod_client_portal_external_links
    (connection_id, local_kind, local_id, external_id, external_url, external_version, last_synced_at)
  values (_connection, _kind, _local_id, _external_id, _external_url, _version, now())
  on conflict (connection_id, local_kind, local_id) do update
    set external_id = excluded.external_id,
        external_url = coalesce(excluded.external_url, public.mod_client_portal_external_links.external_url),
        external_version = excluded.external_version,
        last_synced_at = now();
end;
$$;

-- Apply a change that came from the external tool, in one transaction, as
-- the connection (so it isn't sent back). Supported today:
--   case          → status, priority, labels, subject of a LINKED case
--                   (external tools don't create cases);
--   case_comment  → a new INTERNAL comment on the linked parent case.
-- Returns {status: applied|duplicate|unlinked|ignored, ...}. Service role.
create or replace function public.mod_client_portal_sync_apply(
  _connection uuid,
  _event_key text,
  _kind text,
  _external_id text,
  _patch jsonb,
  _version text default null,
  _parent_external_id text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  link public.mod_client_portal_external_links;
  parent public.mod_client_portal_external_links;
  c public.mod_crm_cases;
  new_id uuid;
  ok boolean;
begin
  if (select auth.role()) is distinct from 'service_role' then
    raise exception 'service role only' using errcode = '42501';
  end if;
  insert into public.mod_client_portal_sync_inbound (connection_id, event_key)
  values (_connection, _event_key) on conflict do nothing;
  if not found then
    return jsonb_build_object('status', 'duplicate');
  end if;
  perform set_config('mod_client_portal.sync_connection', _connection::text, true);
  perform set_config('mod_client_portal.internal', 'on', true);
  perform set_config('mod_crm.internal', 'on', true);

  if _kind = 'case' then
    select * into link from public.mod_client_portal_external_links
     where connection_id = _connection and local_kind = 'case' and external_id = _external_id;
    if not found then
      return jsonb_build_object('status', 'unlinked');
    end if;
    select * into c from public.mod_crm_cases where id = link.local_id;
    if _patch ? 'status' then
      select exists (select 1 from public.mod_crm_picklist_values p
                      where p.scope_id = c.scope_id and p.object = 'case' and p.field = 'status'
                        and p.value = _patch ->> 'status' and p.is_active) into ok;
      if not ok then
        return jsonb_build_object('status', 'ignored', 'reason', 'unknown status ' || (_patch ->> 'status'));
      end if;
    end if;
    update public.mod_crm_cases set
      status = coalesce(_patch ->> 'status', status),
      priority = case when _patch ? 'priority' then _patch ->> 'priority' else priority end,
      labels = case when _patch ? 'labels'
                    then array(select jsonb_array_elements_text(_patch -> 'labels')) else labels end,
      subject = coalesce(left(_patch ->> 'subject', 255), subject)
     where id = c.id;
    update public.mod_client_portal_external_links
       set external_version = coalesce(_version, external_version), last_synced_at = now()
     where id = link.id;
    return jsonb_build_object('status', 'applied', 'kind', 'case', 'id', c.id);
  elsif _kind = 'case_comment' then
    if exists (select 1 from public.mod_client_portal_external_links
                where connection_id = _connection and local_kind = 'case_comment' and external_id = _external_id) then
      return jsonb_build_object('status', 'duplicate');
    end if;
    select * into parent from public.mod_client_portal_external_links
     where connection_id = _connection and local_kind = 'case' and external_id = _parent_external_id;
    if not found or char_length(btrim(coalesce(_patch ->> 'body', ''))) = 0 then
      return jsonb_build_object('status', 'unlinked');
    end if;
    select * into c from public.mod_crm_cases where id = parent.local_id;
    insert into public.mod_crm_case_comments (scope_id, case_id, comment_body, is_published, origin)
    values (c.scope_id, c.id, left(_patch ->> 'body', 4000), false, 'sync')
    returning id into new_id;
    insert into public.mod_client_portal_external_links
      (connection_id, local_kind, local_id, external_id, external_version)
    values (_connection, 'case_comment', new_id, _external_id, _version);
    return jsonb_build_object('status', 'applied', 'kind', 'case_comment', 'id', new_id);
  end if;
  return jsonb_build_object('status', 'ignored', 'reason', 'unsupported kind ' || _kind);
end;
$$;
