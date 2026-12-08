-- Client portal · pages moved from /a/client-portal (kit 2.12 routes.base ""):
-- the client sections to /a/tickets, /a/messages, /a/quotes and /a/forms
-- (staff answer conversations in Messages too), the staff tools to
-- /a/portal/… The kit redirects the old paths, so notification and email
-- links already sent keep working; this points new ones at the new paths.

-- 1. Notification and email links built in SQL. They live in several large
--    functions (002, 003, 011): each is re-created from its current
--    definition with only the paths changed, instead of copying every body
--    here. Same signatures, owner, security and search_path; grants are kept
--    by `create or replace`. Most specific path first.
do $$
declare
  f oid;
begin
  for f in
    select p.oid
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname like 'mod\_client\_portal\_%'
      and p.prosrc like '%/a/client-portal/%'
  loop
    execute replace(replace(replace(pg_get_functiondef(f),
      '/a/client-portal/staff/quotes/', '/a/portal/quotes/'),
      '/a/client-portal/staff/', '/a/messages/'),
      '/a/client-portal/', '/a/');
  end loop;
end;
$$;

-- 2. The CRM's record links (005, 010): same rows, new paths (upserted on
--    module + object + label).
select public.mod_crm_register_record_link(
  'client-portal', 'contact', 'Portal access',
  '/a/portal/access?contact={id}', 'IconLifebuoy', 10);
select public.mod_crm_register_record_link(
  'client-portal', 'account', 'Portal access',
  '/a/portal/access?account={id}', 'IconLifebuoy', 10);
select public.mod_crm_register_record_link(
  'client-portal', 'opportunity', 'Create quote',
  '/a/portal/quotes/new?opportunity={id}', 'IconReceipt', 10);
select public.mod_crm_register_record_link(
  'client-portal', 'account', 'Create client workspace',
  '/a/portal/workspace?account={id}', 'IconBuildingPlus', 20);
select public.mod_crm_register_record_link(
  'client-portal', 'opportunity', 'Create project',
  '/a/portal/project?opportunity={id}', 'IconLayoutKanban', 20);
