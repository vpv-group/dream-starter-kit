-- Client portal · staff are never clients.
--
-- mod_client_portal_identity() promised "Staff get no row here" (001_core.sql)
-- but never checked: a staff member whose login is also linked to a CRM
-- contact got a client identity, so the portal showed them the client tabs
-- and the client-only menu entries instead of the staff screens.
--
-- Same function, plus the staff check up front. Everything that reads the
-- identity (access_ok, me, cases, threads, quotes, forms) follows.
--
-- Append-only + idempotent-friendly (create or replace).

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
