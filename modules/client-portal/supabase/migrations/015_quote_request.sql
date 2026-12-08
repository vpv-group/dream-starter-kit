-- ============================================================================
-- 0.4.0 — clients request a quote (/a/quotes/request).
--
-- The request becomes an opportunity in the company CRM, the same way a
-- portal form set to "Create an opportunity" does (003, 011); staff draft
-- the quote from it (CRM → More → Create quote). A portal form with that
-- action replaces this built-in request when staff show one in the portal.
--
-- Expand-only: one new function.
-- ============================================================================

create or replace function public.mod_client_portal_request_quote(
  _summary text,
  _details text,
  _budget text default null,
  _timeline text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me record;
  k record;
  stage text;
  title text;
  body text;
  new_id uuid;
  prev text;
begin
  if (select auth.uid()) is null then
    raise exception 'Sign in to request a quote.' using errcode = '42501';
  end if;
  perform public.mod_client_portal_assert_writable();
  perform public.mod_client_portal_assert_client();
  if not (select quotes_enabled from public.mod_client_portal_site where id) then
    raise exception 'Quotes are turned off.' using errcode = '42501';
  end if;
  _summary := btrim(coalesce(_summary, ''));
  _details := btrim(coalesce(_details, ''));
  if char_length(_summary) < 1 or char_length(_summary) > 200 then
    raise exception 'Say what you need a quote for (up to 200 characters).' using errcode = '23514';
  end if;
  if char_length(_details) < 1 or char_length(_details) > 32000 then
    raise exception 'Describe what you need (up to 32,000 characters).' using errcode = '23514';
  end if;

  select * into me from public.mod_client_portal_identity();
  select c.name, c.email, c.account_id into k from public.mod_crm_contacts c where c.id = me.contact_id;
  title := left('Quote request: ' || _summary || ' — '
                || coalesce((select a.name from public.mod_crm_accounts a where a.id = k.account_id), k.name, 'client'),
                120);
  body := _details
       || coalesce(E'\n\nBudget: ' || nullif(btrim(_budget), ''), '')
       || coalesce(E'\nNeeded by: ' || nullif(btrim(_timeline), ''), '');
  stage := (select p.value from public.mod_crm_picklist_values p
             where p.scope_id = me.scope_id and p.object = 'opportunity' and p.field = 'stage_name'
               and p.is_active and not p.is_closed
             order by p.sort_order limit 1);

  perform set_config('mod_client_portal.internal', 'on', true);
  prev := public.mod_client_portal_crm_internal(true);
  insert into public.mod_crm_opportunities (scope_id, owner_id, name, account_id, contact_id,
                                            close_date, stage_name, lead_source, description)
  values (me.scope_id, public.mod_client_portal_pick_owner(me.scope_id), title,
          k.account_id, me.contact_id, current_date + 30, coalesce(stage, 'Qualify'), 'Web',
          left(body, 32000))
  returning id into new_id;
  perform public.mod_crm_log_event(
    me.scope_id, 'quote_requested', 'Requested a quote in the portal', left(body, 2000),
    '/a/crm/opportunities/' || new_id,
    me.contact_id, k.account_id, null, 'client-portal',
    'quote-request:' || new_id::text, now(),
    jsonb_build_object('summary', _summary),
    new_id, null);
  perform set_config('mod_crm.internal', prev, true);
  perform set_config('mod_client_portal.internal', '', true);
  return jsonb_build_object('kind', 'opportunity', 'id', new_id);
end;
$$;
