-- CRM 1.3 · scale + correctness fixes (kit data-architecture review).
--
-- 1. "Account deleted" flag: mod_crm_profiles_deleted ran AFTER DELETE on
--    profiles, but the FK action that nulls contacts.linked_user_id
--    (ON DELETE SET NULL, an internal RI trigger named RI_ConstraintTrigger_…)
--    sorts before it and fires first — so by the time the CRM looked for
--    contacts linked to the deleted user, the link was already gone and
--    account_deleted was never set. It now runs BEFORE DELETE, while the link
--    still exists. The function returns OLD (a BEFORE trigger returning NULL
--    would cancel the delete).
-- 2. Every foreign key gets an index (87 were missing): ON DELETE CASCADE /
--    SET NULL and joins on parent records scanned whole tables.
-- 3. Drop a duplicate index on mod_crm_member_roles (org_id).
-- 4. Retention runs on the kit's hourly housekeeping (kit 2.5+): the purge
--    used to run only when an admin clicked it.
--
-- Append-only + idempotent-friendly.

-- 1. ------------------------------------------------------------------------
create or replace function public.mod_crm_on_profile_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  prev_internal text := coalesce(current_setting('mod_crm.internal', true), '');
begin
  perform set_config('mod_crm.internal', 'on', true);
  -- The product account is gone; keep the Contact, flag it.
  update public.mod_crm_contacts set account_deleted = true where linked_user_id = old.id;
  perform set_config('mod_crm.internal', prev_internal, true);
  return old;
exception when others then
  perform set_config('mod_crm.internal', 'on', true);
  perform public.mod_crm_log_sync_error('profiles', sqlerrm);
  perform set_config('mod_crm.internal', prev_internal, true);
  return old;
end;
$$;

drop trigger if exists mod_crm_profiles_deleted on public.profiles;
create trigger mod_crm_profiles_deleted
  before delete on public.profiles
  for each row execute function public.mod_crm_on_profile_delete();

-- 2. ------------------------------------------------------------------------
create index if not exists mod_crm_accounts_created_by_fk_idx on public.mod_crm_accounts (created_by);
create index if not exists mod_crm_accounts_linked_org_id_fk_idx on public.mod_crm_accounts (linked_org_id);
create index if not exists mod_crm_accounts_scope_id_parent_id_fk_idx on public.mod_crm_accounts (scope_id, parent_id);
create index if not exists mod_crm_accounts_scope_id_person_contact_id_fk_idx on public.mod_crm_accounts (scope_id, person_contact_id);
create index if not exists mod_crm_accounts_updated_by_fk_idx on public.mod_crm_accounts (updated_by);
create index if not exists mod_crm_activity_events_scope_id_account_id_fk_idx on public.mod_crm_activity_events (scope_id, account_id);
create index if not exists mod_crm_activity_events_scope_id_case_id_fk_idx on public.mod_crm_activity_events (scope_id, case_id);
create index if not exists mod_crm_activity_events_scope_id_contact_id_fk_idx on public.mod_crm_activity_events (scope_id, contact_id);
create index if not exists mod_crm_activity_events_scope_id_lead_id_fk_idx on public.mod_crm_activity_events (scope_id, lead_id);
create index if not exists mod_crm_activity_events_scope_id_opportunity_id_fk_idx on public.mod_crm_activity_events (scope_id, opportunity_id);
create index if not exists mod_crm_activity_relations_scope_id_fk_idx on public.mod_crm_activity_relations (scope_id);
create index if not exists mod_crm_api_keys_created_by_fk_idx on public.mod_crm_api_keys (created_by);
create index if not exists mod_crm_api_keys_scope_id_fk_idx on public.mod_crm_api_keys (scope_id);
create index if not exists mod_crm_associations_created_by_fk_idx on public.mod_crm_associations (created_by);
create index if not exists mod_crm_audit_log_actor_id_fk_idx on public.mod_crm_audit_log (actor_id);
create index if not exists mod_crm_case_comments_scope_id_case_id_fk_idx on public.mod_crm_case_comments (scope_id, case_id);
create index if not exists mod_crm_case_comments_updated_by_fk_idx on public.mod_crm_case_comments (updated_by);
create index if not exists mod_crm_cases_created_by_fk_idx on public.mod_crm_cases (created_by);
create index if not exists mod_crm_cases_scope_id_account_id_fk_idx on public.mod_crm_cases (scope_id, account_id);
create index if not exists mod_crm_cases_scope_id_contact_id_fk_idx on public.mod_crm_cases (scope_id, contact_id);
create index if not exists mod_crm_cases_scope_id_parent_id_fk_idx on public.mod_crm_cases (scope_id, parent_id);
create index if not exists mod_crm_cases_updated_by_fk_idx on public.mod_crm_cases (updated_by);
create index if not exists mod_crm_contacts_created_by_fk_idx on public.mod_crm_contacts (created_by);
create index if not exists mod_crm_contacts_linked_user_id_fk_idx on public.mod_crm_contacts (linked_user_id);
create index if not exists mod_crm_contacts_scope_id_account_id_fk_idx on public.mod_crm_contacts (scope_id, account_id);
create index if not exists mod_crm_contacts_scope_id_reports_to_id_fk_idx on public.mod_crm_contacts (scope_id, reports_to_id);
create index if not exists mod_crm_contacts_updated_by_fk_idx on public.mod_crm_contacts (updated_by);
create index if not exists mod_crm_email_messages_scope_id_account_id_fk_idx on public.mod_crm_email_messages (scope_id, account_id);
create index if not exists mod_crm_email_messages_scope_id_case_id_fk_idx on public.mod_crm_email_messages (scope_id, case_id);
create index if not exists mod_crm_email_messages_scope_id_contact_id_fk_idx on public.mod_crm_email_messages (scope_id, contact_id);
create index if not exists mod_crm_email_messages_scope_id_lead_id_fk_idx on public.mod_crm_email_messages (scope_id, lead_id);
create index if not exists mod_crm_email_messages_scope_id_opportunity_id_fk_idx on public.mod_crm_email_messages (scope_id, opportunity_id);
create index if not exists mod_crm_events_created_by_fk_idx on public.mod_crm_events (created_by);
create index if not exists mod_crm_events_scope_id_account_id_fk_idx on public.mod_crm_events (scope_id, account_id);
create index if not exists mod_crm_events_scope_id_contact_id_fk_idx on public.mod_crm_events (scope_id, contact_id);
create index if not exists mod_crm_events_scope_id_lead_id_fk_idx on public.mod_crm_events (scope_id, lead_id);
create index if not exists mod_crm_events_scope_id_opportunity_id_fk_idx on public.mod_crm_events (scope_id, opportunity_id);
create index if not exists mod_crm_events_updated_by_fk_idx on public.mod_crm_events (updated_by);
create index if not exists mod_crm_field_history_changed_by_fk_idx on public.mod_crm_field_history (changed_by);
create index if not exists mod_crm_field_history_scope_id_fk_idx on public.mod_crm_field_history (scope_id);
create index if not exists mod_crm_import_jobs_created_by_fk_idx on public.mod_crm_import_jobs (created_by);
create index if not exists mod_crm_import_jobs_scope_id_fk_idx on public.mod_crm_import_jobs (scope_id);
create index if not exists mod_crm_import_rows_scope_id_fk_idx on public.mod_crm_import_rows (scope_id);
create index if not exists mod_crm_job_runs_scope_id_fk_idx on public.mod_crm_job_runs (scope_id);
create index if not exists mod_crm_leads_created_by_fk_idx on public.mod_crm_leads (created_by);
create index if not exists mod_crm_leads_scope_id_converted_account_id_fk_idx on public.mod_crm_leads (scope_id, converted_account_id);
create index if not exists mod_crm_leads_scope_id_converted_contact_id_fk_idx on public.mod_crm_leads (scope_id, converted_contact_id);
create index if not exists mod_crm_leads_scope_id_converted_opportunity_id_fk_idx on public.mod_crm_leads (scope_id, converted_opportunity_id);
create index if not exists mod_crm_leads_updated_by_fk_idx on public.mod_crm_leads (updated_by);
create index if not exists mod_crm_list_views_owner_id_fk_idx on public.mod_crm_list_views (owner_id);
create index if not exists mod_crm_list_views_scope_id_fk_idx on public.mod_crm_list_views (scope_id);
create index if not exists mod_crm_notes_created_by_fk_idx on public.mod_crm_notes (created_by);
create index if not exists mod_crm_notes_scope_id_account_id_fk_idx on public.mod_crm_notes (scope_id, account_id);
create index if not exists mod_crm_notes_scope_id_contact_id_fk_idx on public.mod_crm_notes (scope_id, contact_id);
create index if not exists mod_crm_notes_scope_id_lead_id_fk_idx on public.mod_crm_notes (scope_id, lead_id);
create index if not exists mod_crm_notes_scope_id_opportunity_id_fk_idx on public.mod_crm_notes (scope_id, opportunity_id);
create index if not exists mod_crm_notes_updated_by_fk_idx on public.mod_crm_notes (updated_by);
create index if not exists mod_crm_opportunities_created_by_fk_idx on public.mod_crm_opportunities (created_by);
create index if not exists mod_crm_opportunities_scope_id_account_id_fk_idx on public.mod_crm_opportunities (scope_id, account_id);
create index if not exists mod_crm_opportunities_scope_id_contact_id_fk_idx on public.mod_crm_opportunities (scope_id, contact_id);
create index if not exists mod_crm_opportunities_scope_id_pipeline_id_fk_idx on public.mod_crm_opportunities (scope_id, pipeline_id);
create index if not exists mod_crm_opportunities_updated_by_fk_idx on public.mod_crm_opportunities (updated_by);
create index if not exists mod_crm_outbox_scope_id_fk_idx on public.mod_crm_outbox (scope_id);
create index if not exists mod_crm_picklist_values_scope_id_pipeline_id_fk_idx on public.mod_crm_picklist_values (scope_id, pipeline_id);
create index if not exists mod_crm_recent_items_scope_id_fk_idx on public.mod_crm_recent_items (scope_id);
create index if not exists mod_crm_reports_owner_id_fk_idx on public.mod_crm_reports (owner_id);
create index if not exists mod_crm_reports_scope_id_fk_idx on public.mod_crm_reports (scope_id);
create index if not exists mod_crm_rule_runs_scope_id_fk_idx on public.mod_crm_rule_runs (scope_id);
create index if not exists mod_crm_rules_created_by_fk_idx on public.mod_crm_rules (created_by);
create index if not exists mod_crm_rules_scope_id_fk_idx on public.mod_crm_rules (scope_id);
create index if not exists mod_crm_settings_default_owner_id_fk_idx on public.mod_crm_settings (default_owner_id);
create index if not exists mod_crm_sync_connections_user_id_fk_idx on public.mod_crm_sync_connections (user_id);
create index if not exists mod_crm_sync_items_connection_id_fk_idx on public.mod_crm_sync_items (connection_id);
create index if not exists mod_crm_sync_items_scope_id_email_id_fk_idx on public.mod_crm_sync_items (scope_id, email_id);
create index if not exists mod_crm_sync_items_scope_id_event_id_fk_idx on public.mod_crm_sync_items (scope_id, event_id);
create index if not exists mod_crm_sync_runs_connection_id_fk_idx on public.mod_crm_sync_runs (connection_id);
create index if not exists mod_crm_sync_runs_user_id_fk_idx on public.mod_crm_sync_runs (user_id);
create index if not exists mod_crm_tasks_created_by_fk_idx on public.mod_crm_tasks (created_by);
create index if not exists mod_crm_tasks_scope_id_account_id_fk_idx on public.mod_crm_tasks (scope_id, account_id);
create index if not exists mod_crm_tasks_scope_id_contact_id_fk_idx on public.mod_crm_tasks (scope_id, contact_id);
create index if not exists mod_crm_tasks_scope_id_lead_id_fk_idx on public.mod_crm_tasks (scope_id, lead_id);
create index if not exists mod_crm_tasks_scope_id_opportunity_id_fk_idx on public.mod_crm_tasks (scope_id, opportunity_id);
create index if not exists mod_crm_tasks_updated_by_fk_idx on public.mod_crm_tasks (updated_by);
create index if not exists mod_crm_webhook_deliveries_scope_id_fk_idx on public.mod_crm_webhook_deliveries (scope_id);
create index if not exists mod_crm_webhook_deliveries_webhook_id_fk_idx on public.mod_crm_webhook_deliveries (webhook_id);
create index if not exists mod_crm_webhooks_created_by_fk_idx on public.mod_crm_webhooks (created_by);
create index if not exists mod_crm_webhooks_scope_id_fk_idx on public.mod_crm_webhooks (scope_id);

-- 3. ------------------------------------------------------------------------
drop index if exists public.mod_crm_member_roles_org_id_idx;

-- 4. ------------------------------------------------------------------------
-- Housekeeping adapter: the kit calls registered purges with no arguments and
-- expects a row count. Runs the existing purge for every CRM.
create or replace function public.mod_crm_housekeeping()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  prev_internal text := coalesce(current_setting('mod_crm.internal', true), '');
  r jsonb;
begin
  -- Only the kit's scheduler (postgres) runs this; never an API client.
  if coalesce((select auth.role()), '') in ('anon', 'authenticated') then
    raise exception 'mod_crm_housekeeping: not allowed' using errcode = '42501';
  end if;
  perform set_config('mod_crm.internal', 'on', true);
  r := public.mod_crm_purge(null);
  perform set_config('mod_crm.internal', prev_internal, true);
  return coalesce((r ->> 'auth_emails')::integer, 0)
       + coalesce((r ->> 'sign_ins')::integer, 0)
       + coalesce((r ->> 'recycle_bin_accounts')::integer, 0);
end;
$$;

do $$
begin
  -- Kit 2.5+. On an older kit this is skipped, and kit 2.5 registers the
  -- function itself when it arrives (it also revokes API execute on it).
  if to_regprocedure('public.kit_register_housekeeping(text,text)') is not null then
    perform public.kit_register_housekeeping('public.mod_crm_housekeeping', 'crm');
  end if;
end;
$$;
