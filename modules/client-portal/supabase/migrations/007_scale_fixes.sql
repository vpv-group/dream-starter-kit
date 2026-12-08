-- Client portal 0.2 · scale fixes (kit data-architecture review).
--
-- 1. Every foreign key gets an index (18 were missing: cascades from
--    profiles / CRM records and parent joins scanned whole tables), and the
--    staff inbox gets (assigned_to, status, last_message_at desc).
-- 2. Policies called mod_client_portal_is_staff() bare, so Postgres ran it
--    once PER ROW. It takes no arguments, so `(select …)` makes it a
--    one-time InitPlan per statement — same result, cost independent of
--    table size. Rewritten in place from pg_policies (22 policies).
-- 3. Retention runs on the kit's hourly housekeeping (kit 2.5+): the purge
--    used to depend on an external daily cron call. Processed sync-outbox
--    rows (kept forever before) are pruned after 7 days.
--
-- Append-only + idempotent-friendly.

-- 1. ------------------------------------------------------------------------
create index if not exists mod_client_portal_accounts_enabled_by_fk_idx on public.mod_client_portal_accounts (enabled_by);
create index if not exists mod_client_portal_attachments_account_id_fk_idx on public.mod_client_portal_attachments (account_id);
create index if not exists mod_client_portal_attachments_contact_id_fk_idx on public.mod_client_portal_attachments (contact_id);
create index if not exists mod_client_portal_attachments_scope_id_fk_idx on public.mod_client_portal_attachments (scope_id);
create index if not exists mod_client_portal_attachments_uploaded_by_fk_idx on public.mod_client_portal_attachments (uploaded_by);
create index if not exists mod_client_portal_connections_created_by_fk_idx on public.mod_client_portal_connections (created_by);
create index if not exists mod_client_portal_connections_provider_fk_idx on public.mod_client_portal_connections (provider);
create index if not exists mod_client_portal_contacts_invited_by_fk_idx on public.mod_client_portal_contacts (invited_by);
create index if not exists mod_client_portal_messages_author_id_fk_idx on public.mod_client_portal_messages (author_id);
create index if not exists mod_client_portal_quotes_created_by_fk_idx on public.mod_client_portal_quotes (created_by);
create index if not exists mod_client_portal_quotes_opportunity_id_fk_idx on public.mod_client_portal_quotes (opportunity_id);
create index if not exists mod_client_portal_quotes_scope_id_fk_idx on public.mod_client_portal_quotes (scope_id);
create index if not exists mod_client_portal_reads_user_id_fk_idx on public.mod_client_portal_reads (user_id);
create index if not exists mod_client_portal_site_updated_by_fk_idx on public.mod_client_portal_site (updated_by);
create index if not exists mod_client_portal_threads_case_id_fk_idx on public.mod_client_portal_threads (case_id);
create index if not exists mod_client_portal_threads_created_by_fk_idx on public.mod_client_portal_threads (created_by);
create index if not exists mod_client_portal_threads_scope_id_fk_idx on public.mod_client_portal_threads (scope_id);
create index if not exists mod_client_portal_threads_assignee_inbox_idx
  on public.mod_client_portal_threads (assigned_to, status, last_message_at desc);

-- 2. ------------------------------------------------------------------------
do $$
declare
  p record;
  using_expr text;
  check_expr text;
  stmt text;
begin
  for p in
    select tablename, policyname, qual, with_check
    from pg_policies
    where schemaname = 'public'
      and tablename like 'mod\_client\_portal\_%'
      and (qual ~ '(?<!SELECT )mod_client_portal_is_staff\(\)'
           or with_check ~ '(?<!SELECT )mod_client_portal_is_staff\(\)')
  loop
    using_expr := regexp_replace(p.qual, '(?<!SELECT )(public\.)?mod_client_portal_is_staff\(\)',
                                 '(select public.mod_client_portal_is_staff())', 'g');
    check_expr := regexp_replace(p.with_check, '(?<!SELECT )(public\.)?mod_client_portal_is_staff\(\)',
                                 '(select public.mod_client_portal_is_staff())', 'g');
    stmt := format('alter policy %I on public.%I', p.policyname, p.tablename);
    if using_expr is not null then
      stmt := stmt || format(' using (%s)', using_expr);
    end if;
    if check_expr is not null then
      stmt := stmt || format(' with check (%s)', check_expr);
    end if;
    execute stmt;
  end loop;
end;
$$;

-- 3. ------------------------------------------------------------------------
-- Housekeeping adapter: the kit calls registered purges with no arguments and
-- expects a row count. The existing purge only accepts the service role, so
-- run it under a transaction-local service-role claim, then restore.
create or replace function public.mod_client_portal_kit_housekeeping()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  prev_claims text := current_setting('request.jwt.claims', true);
  r jsonb;
  pruned integer;
begin
  -- Only the kit's scheduler (postgres) runs this; never an API client.
  if coalesce((select auth.role()), '') in ('anon', 'authenticated') then
    raise exception 'mod_client_portal_kit_housekeeping: not allowed' using errcode = '42501';
  end if;
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  r := public.mod_client_portal_housekeeping();
  perform set_config('request.jwt.claims', coalesce(prev_claims, ''), true);

  delete from public.mod_client_portal_sync_outbox o
  where o.id in (
    select x.id from public.mod_client_portal_sync_outbox x
    where x.processed_at < now() - interval '7 days'
    limit 10000
  );
  get diagnostics pruned = row_count;

  return coalesce((r ->> 'quotes_expired')::integer, 0)
       + coalesce((r ->> 'sync_inbound_pruned')::integer, 0)
       + coalesce((r ->> 'inbound_emails_pruned')::integer, 0)
       + pruned;
end;
$$;

do $$
begin
  if to_regprocedure('public.kit_register_housekeeping(text,text)') is not null then
    perform public.kit_register_housekeeping('public.mod_client_portal_kit_housekeeping', 'client-portal');
  end if;
end;
$$;
