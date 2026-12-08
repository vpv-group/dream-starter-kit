-- ============================================================================
-- 1.5.0 — tasks the client owes, and tasks the client may see
-- (docs/CONNECTORS.md §4 "Client tasks").
--
-- Two Salesforce-style checkboxes on Task, both unchecked by default:
--
--   assigned_to_client  (Assigned_to_Client__c) — the client owes this action
--                        item, as opposed to a task that is merely *about*
--                        the client. The client contact is the task's
--                        `contact_id` (WhoId); `owner_id` (OwnerId) stays the
--                        internal owner, so staff never lose control of it.
--   visible_to_client   (Visible_to_Client__c) — a customer-facing module
--                        (the client portal) may show this task to the client.
--
-- Checking assigned_to_client also checks visible_to_client (the "Flow" a
-- Salesforce org would use). A task can be visible without being assigned.
--
-- Expand-only: two columns with defaults, one new trigger, one index.
-- ============================================================================

alter table public.mod_crm_tasks
  add column if not exists assigned_to_client boolean not null default false,
  add column if not exists visible_to_client boolean not null default false;

comment on column public.mod_crm_tasks.assigned_to_client is
  'The client (contact_id) owes this action item. Implies visible_to_client.';
comment on column public.mod_crm_tasks.visible_to_client is
  'Customer-facing modules may show this task to the client.';

create or replace function public.mod_crm_task_client_visibility()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.assigned_to_client then
    new.visible_to_client := true;
  end if;
  return new;
end;
$$;

drop trigger if exists mod_crm_tasks_f_client on public.mod_crm_tasks;
create trigger mod_crm_tasks_f_client
  before insert or update on public.mod_crm_tasks
  for each row execute function public.mod_crm_task_client_visibility();

-- Customer-facing readers look tasks up by contact or account, visible only.
create index if not exists mod_crm_tasks_client_contact_idx
  on public.mod_crm_tasks (scope_id, contact_id)
  where visible_to_client and deleted_at is null;
create index if not exists mod_crm_tasks_client_account_idx
  on public.mod_crm_tasks (scope_id, account_id)
  where visible_to_client and deleted_at is null;
