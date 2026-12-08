-- Client portal · appear in the CRM: "Portal access" on contact and account
-- pages, and an entry in the CRM's connectors list.
select public.mod_crm_register_record_link(
  'client-portal', 'contact', 'Portal access',
  '/a/client-portal/staff/access?contact={id}', 'IconLifebuoy', 10);
select public.mod_crm_register_record_link(
  'client-portal', 'account', 'Portal access',
  '/a/client-portal/staff/access?account={id}', 'IconLifebuoy', 10);
select public.mod_crm_register_connector(
  'client-portal', 'Client portal',
  'Clients see their cases, message your team and review quotes.',
  '/admin/module-settings/client-portal', 'IconLifebuoy');
select public.mod_crm_register_record_link(
  'client-portal', 'opportunity', 'Create quote',
  '/a/client-portal/staff/quotes/new?opportunity={id}', 'IconReceipt', 10);
