-- Teardown for `pnpm mod remove crm` (skipped with --keep-data).
do $$
begin
  if to_regprocedure('public.kit_unregister_housekeeping(text)') is not null then
    perform public.kit_unregister_housekeeping('crm');
  end if;
end;
$$;


-- Triggers on kit and notifications tables.
drop trigger if exists mod_crm_profiles_sync on public.profiles;
drop trigger if exists mod_crm_profiles_deleted on public.profiles;
drop trigger if exists mod_crm_organizations_sync on public.organizations;
drop trigger if exists mod_crm_memberships_sync on public.memberships;
drop trigger if exists mod_crm_auth_events_sync on public.auth_events;
drop trigger if exists mod_crm_notifications_sync on public.mod_notifications;

drop view if exists public.mod_crm_pipeline_by_stage;
drop view if exists public.mod_crm_leads_by_source;
drop view if exists public.mod_crm_closed_won_by_period;

drop table if exists public.mod_crm_site cascade;
drop table if exists public.mod_crm_sync_runs cascade;
drop table if exists public.mod_crm_sync_items cascade;
drop table if exists public.mod_crm_sync_secrets cascade;
drop table if exists public.mod_crm_sync_connections cascade;
drop table if exists public.mod_crm_connectors cascade;
drop table if exists public.mod_crm_tombstones cascade;
drop table if exists public.mod_crm_sync_errors cascade;
drop table if exists public.mod_crm_job_runs cascade;
drop table if exists public.mod_crm_import_rows cascade;
drop table if exists public.mod_crm_import_jobs cascade;
drop table if exists public.mod_crm_audit_log cascade;
drop table if exists public.mod_crm_api_keys cascade;
drop table if exists public.mod_crm_webhook_deliveries cascade;
drop table if exists public.mod_crm_webhooks cascade;
drop table if exists public.mod_crm_outbox cascade;
drop table if exists public.mod_crm_rule_runs cascade;
drop table if exists public.mod_crm_rules cascade;
drop table if exists public.mod_crm_reports cascade;
drop table if exists public.mod_crm_list_views cascade;
drop table if exists public.mod_crm_recent_items cascade;
drop table if exists public.mod_crm_record_links cascade;
drop table if exists public.mod_crm_case_comments cascade;
drop table if exists public.mod_crm_cases cascade;
drop table if exists public.mod_crm_field_history cascade;
drop table if exists public.mod_crm_activity_events cascade;
drop table if exists public.mod_crm_associations cascade;
drop table if exists public.mod_crm_activity_relations cascade;
drop table if exists public.mod_crm_email_messages cascade;
drop table if exists public.mod_crm_notes cascade;
drop table if exists public.mod_crm_events cascade;
drop table if exists public.mod_crm_tasks cascade;
drop table if exists public.mod_crm_opportunities cascade;
drop table if exists public.mod_crm_leads cascade;
drop table if exists public.mod_crm_contacts cascade;
drop table if exists public.mod_crm_accounts cascade;
drop table if exists public.mod_crm_field_definitions cascade;
drop table if exists public.mod_crm_picklist_values cascade;
drop table if exists public.mod_crm_pipelines cascade;
drop table if exists public.mod_crm_member_roles cascade;
drop table if exists public.mod_crm_settings cascade;

-- Notification categories this module registered (kept: past notifications).
do $$
begin
  if to_regproc('public.mod_notifications_unregister_module') is not null then
    perform public.mod_notifications_unregister_module('crm');
  end if;
end;
$$;

-- Functions (every overload).
do $$
declare
  f record;
begin
  for f in select p.oid::regprocedure as sig from pg_proc p
            join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname like 'mod\_crm\_%' loop
    execute 'drop function if exists ' || f.sig || ' cascade';
  end loop;
end;
$$;
