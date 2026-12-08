-- Teardown for `pnpm mod remove client-portal` (skipped with --keep-data).
-- CRM cases and comments created through the portal stay in the CRM.
do $$
begin
  if to_regprocedure('public.kit_unregister_housekeeping(text)') is not null then
    perform public.kit_unregister_housekeeping('client-portal');
  end if;
end;
$$;


-- Registrations in other modules.
do $$
begin
  if to_regproc('public.mod_crm_unregister_module') is not null then
    perform public.mod_crm_unregister_module('client-portal');
  end if;
  if to_regproc('public.mod_notifications_unregister_module') is not null then
    perform public.mod_notifications_unregister_module('client-portal');
  end if;
end;
$$;

-- Triggers on CRM tables.
drop trigger if exists mod_client_portal_case_comments_notify on public.mod_crm_case_comments;
drop trigger if exists mod_client_portal_cases_status_notify on public.mod_crm_cases;
drop trigger if exists mod_client_portal_cases_sync on public.mod_crm_cases;
drop trigger if exists mod_client_portal_case_comments_sync on public.mod_crm_case_comments;
drop trigger if exists mod_client_portal_cases_workspace_account on public.mod_crm_cases;

drop table if exists public.mod_client_portal_sync_runs cascade;
drop table if exists public.mod_client_portal_sync_inbound cascade;
drop table if exists public.mod_client_portal_sync_outbox cascade;
drop table if exists public.mod_client_portal_external_links cascade;
drop table if exists public.mod_client_portal_connection_secrets cascade;
drop table if exists public.mod_client_portal_connections cascade;
drop table if exists public.mod_client_portal_providers cascade;
drop table if exists public.mod_client_portal_quote_lines cascade;
drop table if exists public.mod_client_portal_quotes cascade;
drop sequence if exists public.mod_client_portal_quote_number_seq;
drop table if exists public.mod_client_portal_reads cascade;
drop table if exists public.mod_client_portal_messages cascade;
drop table if exists public.mod_client_portal_threads cascade;
drop table if exists public.mod_client_portal_inbound_emails cascade;
drop table if exists public.mod_client_portal_form_routes cascade;
drop table if exists public.mod_client_portal_attachments cascade;
drop table if exists public.mod_client_portal_contacts cascade;
drop table if exists public.mod_client_portal_accounts cascade;
drop table if exists public.mod_client_portal_site_secrets cascade;
drop table if exists public.mod_client_portal_site cascade;

-- Functions (every overload).
do $$
declare
  f record;
begin
  for f in select p.oid::regprocedure as sig from pg_proc p
            join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname like 'mod\_client\_portal\_%' loop
    execute 'drop function if exists ' || f.sig || ' cascade';
  end loop;
end;
$$;
