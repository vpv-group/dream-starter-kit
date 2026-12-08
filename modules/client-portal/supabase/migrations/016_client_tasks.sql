-- ============================================================================
-- 0.5.0 — clients see the CRM tasks shared with them (/a/tasks, /a/tasks/all)
-- and complete the ones assigned to them.
--
-- Builds on crm 1.5 (dream-mod-crm docs/CONNECTORS.md §4 "Client tasks"):
--   visible_to_client  — the client may see the task;
--   assigned_to_client — the client owes it (always visible too).
-- A task's contact_id (WhoId) is the client contact; owner_id (OwnerId)
-- stays the internal owner.
--
--   My Tasks  (_scope 'mine'): visible tasks assigned to the client, for the
--             caller's own contact (with no contact — a preview or a staff
--             client view — every assigned task of the covered Accounts).
--   All Tasks (_scope 'all'):  every visible task the client may see: their
--             contact's, or their Account's with account visibility.
-- Staff ("All workspaces", 014) see every portal client's tasks.
--
-- Expand-only: two new functions.
-- ============================================================================

create or replace function public.mod_client_portal_tasks(
  _scope text default 'all',
  _filter text default 'open',
  _q text default null,
  _limit int default 50,
  _offset int default 0
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me record;
  staff boolean;
  v_scope uuid;
  v_contact uuid;
  v_ids uuid[];
  v_vis text;
  mine boolean := coalesce(_scope, 'all') = 'mine';
  q text := nullif(lower(btrim(coalesce(_q, ''))), '');
  total int;
  rows jsonb;
begin
  if (select auth.uid()) is null then
    raise exception 'Sign in to see your tasks.' using errcode = '42501';
  end if;
  staff := public.mod_client_portal_is_staff();
  if staff then
    v_scope := public.mod_crm_company_scope();
    v_ids := public.mod_client_portal_open_accounts();
  else
    perform public.mod_client_portal_assert_client();
    select * into me from public.mod_client_portal_identity();
    v_scope := me.scope_id;
    v_contact := me.contact_id;
    v_ids := me.account_ids;
    v_vis := me.visibility;
  end if;

  with visible as (
    select t.* from public.mod_crm_tasks t
     where t.scope_id = v_scope
       and t.deleted_at is null
       and not t.is_sample
       and t.visible_to_client
       and (not mine or t.assigned_to_client)
       and (case
              when staff then
                t.account_id = any(v_ids)
                or exists (select 1 from public.mod_crm_contacts k
                            where k.id = t.contact_id and k.account_id = any(v_ids))
                or exists (select 1 from public.mod_client_portal_contacts pc
                            where pc.contact_id = t.contact_id
                              and pc.status in ('invited', 'active'))
              when v_contact is null then
                -- Preview / staff client view: the covered Accounts.
                t.account_id = any(v_ids)
                or exists (select 1 from public.mod_crm_contacts k
                            where k.id = t.contact_id and k.account_id = any(v_ids))
              when mine then
                t.contact_id = v_contact
              else
                t.contact_id = v_contact
                or (v_vis = 'account' and (
                      t.account_id = any(v_ids)
                      or exists (select 1 from public.mod_crm_contacts k
                                  where k.id = t.contact_id
                                    and k.account_id = any(v_ids))))
            end)
       and case coalesce(_filter, 'open')
             when 'open' then not t.is_closed
             when 'closed' then t.is_closed
             else true end
       and (q is null or lower(coalesce(t.subject, '')) like '%' || q || '%')
  )
  select (select count(*) from visible),
         coalesce((select jsonb_agg(jsonb_build_object(
                     'id', v.id,
                     'subject', v.subject,
                     'description', v.description,
                     'status', v.status,
                     'status_label', coalesce(sp.label, v.status),
                     'status_tone', coalesce(sp.tone, 'neutral'),
                     'priority', v.priority,
                     'due_date', v.activity_date,
                     'is_closed', v.is_closed,
                     'completed_at', v.completed_date_time,
                     'assigned_to_client', v.assigned_to_client,
                     'mine', v_contact is not null and v.contact_id = v_contact,
                     'can_complete', v.assigned_to_client
                        and (staff or v_contact is null
                             or v.contact_id = v_contact
                             or v_vis = 'account'),
                     'contact_name', (select k.name from public.mod_crm_contacts k
                                       where k.id = v.contact_id),
                     'owner_name', public.mod_client_portal_person_name(v.owner_id),
                     'account_name', case when staff then
                        (select a.name from public.mod_crm_accounts a
                          where a.id = coalesce(v.account_id,
                            (select k.account_id from public.mod_crm_contacts k
                              where k.id = v.contact_id))) end,
                     'created_at', v.created_at,
                     'updated_at', v.updated_at)
                   -- Open tasks by due date (undated last); closed ones newest first.
                   order by v.is_closed, v.activity_date nulls last,
                            v.completed_date_time desc nulls last, v.created_at desc)
                     from (select * from visible
                            order by is_closed, activity_date nulls last,
                                     completed_date_time desc nulls last, created_at desc
                            limit greatest(1, least(coalesce(_limit, 50), 200))
                            offset greatest(0, coalesce(_offset, 0))) v
                     left join lateral (
                       select p.label, p.tone from public.mod_crm_picklist_values p
                        where p.scope_id = v.scope_id and p.object = 'task'
                          and p.field = 'status' and p.value = v.status
                        limit 1) sp on true), '[]'::jsonb)
    into total, rows;
  return jsonb_build_object('total', total, 'rows', rows);
end;
$$;

-- Complete (or reopen) a task assigned to the client. Clients may change only
-- the status of tasks they owe; the CRM derives is_closed and
-- completed_date_time (mod_crm_task_logic).
create or replace function public.mod_client_portal_complete_task(
  _id uuid,
  _done boolean default true
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me record;
  t public.mod_crm_tasks;
  staff boolean;
  allowed boolean;
  new_status text;
  prev text;
begin
  if (select auth.uid()) is null then
    raise exception 'Sign in to update a task.' using errcode = '42501';
  end if;
  perform public.mod_client_portal_assert_writable();
  staff := public.mod_client_portal_is_staff();
  if not staff then
    perform public.mod_client_portal_assert_client();
    select * into me from public.mod_client_portal_identity();
  end if;

  select * into t from public.mod_crm_tasks x
   where x.id = _id and x.deleted_at is null and x.visible_to_client
     and x.assigned_to_client;
  if t.id is null then
    raise exception 'Task not found.' using errcode = '42501';
  end if;

  if staff then
    allowed := t.scope_id = public.mod_crm_company_scope()
      and (t.account_id = any(public.mod_client_portal_open_accounts())
           or exists (select 1 from public.mod_crm_contacts k
                       where k.id = t.contact_id
                         and k.account_id = any(public.mod_client_portal_open_accounts()))
           or exists (select 1 from public.mod_client_portal_contacts pc
                       where pc.contact_id = t.contact_id
                         and pc.status in ('invited', 'active')));
  else
    allowed := t.scope_id = me.scope_id
      and (t.contact_id = me.contact_id
           or (me.visibility = 'account' and (
                 t.account_id = any(me.account_ids)
                 or exists (select 1 from public.mod_crm_contacts k
                             where k.id = t.contact_id
                               and k.account_id = any(me.account_ids)))));
  end if;
  if not coalesce(allowed, false) then
    raise exception 'Task not found.' using errcode = '42501';
  end if;

  if _done then
    new_status := coalesce(
      (select p.value from public.mod_crm_picklist_values p
        where p.scope_id = t.scope_id and p.object = 'task' and p.field = 'status'
          and p.is_active and p.is_closed
        order by (p.value = 'Completed') desc, p.sort_order limit 1),
      'Completed');
  else
    new_status := coalesce(
      (select p.value from public.mod_crm_picklist_values p
        where p.scope_id = t.scope_id and p.object = 'task' and p.field = 'status'
          and p.is_active and not p.is_closed
        order by p.is_default desc, p.sort_order limit 1),
      'Not Started');
  end if;

  if t.is_closed is distinct from _done then
    perform set_config('mod_client_portal.internal', 'on', true);
    prev := public.mod_client_portal_crm_internal(true);
    update public.mod_crm_tasks set status = new_status where id = t.id;
    perform set_config('mod_crm.internal', prev, true);
    perform set_config('mod_client_portal.internal', '', true);
  end if;

  return jsonb_build_object('id', t.id, 'is_closed', _done, 'status',
    case when t.is_closed is distinct from _done then new_status else t.status end);
end;
$$;
