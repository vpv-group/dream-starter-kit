-- ============================================================================
-- 1.4.0 — the CRM Account and the customer's workspace stay one thing
-- (docs/CONNECTORS.md §3 "Linking a workspace to an Account").
--
-- 1. A new workspace adopts an existing Account instead of making a
--    duplicate:
--      · the Account a sibling module names in the transaction-local
--        `mod_crm.adopt_account` setting (e.g. the client portal's "Create
--        client workspace" on an Account), or
--      · the ONE unlinked Account whose domain matches the workspace's
--        website, or its owner's company email domain (sales made the
--        Account first; the client then signed up).
--    A workspace with no owner yet (kit ≥ 2.11, set up by staff) is a
--    customer, never the operator's own.
-- 2. Names stay in step both ways: renaming a linked Account in the CRM
--    renames the workspace through the kit's staff_rename_workspace()
--    (kit ≥ 2.11; the workspace → Account direction already existed).
-- 3. A membership's role change relabels the contact ↔ Account association.
-- 4. Cases can name an Opportunity of the same Account (`opportunity_id`).
--
-- Expand-only: one nullable column, replaced function bodies, new triggers.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Adopt instead of duplicate
-- ----------------------------------------------------------------------------
create or replace function public.mod_crm_ensure_account(_org uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  prev_import text := coalesce(current_setting('mod_crm.import', true), '');
  w public.mod_crm_settings;
  o public.organizations;
  acc uuid;
  dom text;
  org_site text;
  owner_dom text;
  adopt uuid;
  candidates uuid[];
begin
  if not public.mod_crm_internal() then
    raise exception 'internal CRM function' using errcode = '42501';
  end if;
  w := public.mod_crm_sync_workspace();
  if w.scope_id is null or _org = w.org_id then
    return null;
  end if;
  select * into o from public.organizations where id = _org;
  if not found then
    return null;
  end if;
  -- Workspaces run by the operator's own people are internal, not customers.
  -- One with no owner yet was set up by staff FOR a customer.
  if o.owner_id is not null and public.mod_crm_scope_has_member(w.scope_id, o.owner_id) then
    return null;
  end if;
  org_site := nullif(trim(o.data ->> 'website'), '');
  dom := nullif(lower(regexp_replace(regexp_replace(coalesce(org_site, ''), '^https?://(www\.)?', ''), '/.*$', '')), '');

  perform set_config('mod_crm.import', 'on', true);
  select a.id into acc from public.mod_crm_accounts a where a.scope_id = w.scope_id and a.linked_org_id = o.id;

  if acc is null then
    -- a. The Account a sibling module asked for (same transaction).
    begin
      adopt := nullif(current_setting('mod_crm.adopt_account', true), '')::uuid;
    exception when invalid_text_representation then
      adopt := null;
    end;
    if adopt is not null then
      update public.mod_crm_accounts a
         set linked_org_id = o.id
       where a.id = adopt and a.scope_id = w.scope_id
         and a.linked_org_id is null and a.deleted_at is null
      returning a.id into acc;
    end if;

    -- b. The one unlinked Account at the workspace's (or its owner's) domain.
    if acc is null then
      if dom is null and o.owner_id is not null then
        select nullif(lower(split_part(p.email, '@', 2)), '') into owner_dom
          from public.profiles p where p.id = o.owner_id;
        if owner_dom is not null
           and not public.mod_crm_is_employee_email(w.scope_id, 'x@' || owner_dom)
           and not (owner_dom = any (array[
             'gmail.com', 'googlemail.com', 'outlook.com', 'hotmail.com', 'live.com',
             'msn.com', 'yahoo.com', 'ymail.com', 'icloud.com', 'me.com', 'mac.com',
             'aol.com', 'proton.me', 'protonmail.com', 'gmx.com', 'gmx.de', 'mail.com',
             'yandex.com', 'zoho.com', 'hey.com', 'fastmail.com'])) then
          dom := owner_dom;
        end if;
      end if;
      if dom is not null then
        select array_agg(a.id) into candidates
          from public.mod_crm_accounts a
         where a.scope_id = w.scope_id and a.linked_org_id is null and a.deleted_at is null
           and (lower(a.hs_domain) = dom
                or lower(regexp_replace(regexp_replace(coalesce(a.website, ''), '^https?://(www\.)?', ''), '/.*$', '')) = dom);
        if coalesce(cardinality(candidates), 0) = 1 then
          update public.mod_crm_accounts a set linked_org_id = o.id
           where a.id = candidates[1]
          returning a.id into acc;
        end if;
      end if;
    end if;

    if acc is not null then
      perform public.mod_crm_log_event(w.scope_id, 'org_linked', 'Linked to a workspace in the product', o.name,
        null, null, acc, null, 'organization', o.id::text, o.created_at);
    end if;
  end if;

  if acc is null then
    insert into public.mod_crm_accounts
      (scope_id, owner_id, created_by, name, website, hs_domain, account_source, type, linked_org_id)
    values
      (w.scope_id, w.default_owner_id, w.default_owner_id, o.name, org_site, dom, 'Web', 'Prospect', o.id)
    returning id into acc;
    perform public.mod_crm_log_event(w.scope_id, 'org_created', 'Organization created in the product', o.name,
      null, null, acc, null, 'organization', o.id::text, o.created_at);
  else
    update public.mod_crm_accounts a
       set name = case when 'name' = any (a.sync_locked_fields) then a.name else o.name end,
           website = case when 'website' = any (a.sync_locked_fields) then a.website else coalesce(org_site, a.website) end,
           hs_domain = coalesce(dom, a.hs_domain)
     where a.id = acc
       and (a.name is distinct from o.name or a.website is distinct from coalesce(org_site, a.website)
            or (dom is not null and a.hs_domain is distinct from dom));
  end if;
  perform set_config('mod_crm.import', prev_import, true);
  return acc;
end;
$$;

-- Membership link: a workspace with no owner counts as a customer too.
create or replace function public.mod_crm_link_membership(_org uuid, _user uuid, _role text, _at timestamptz)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  prev_import text := coalesce(current_setting('mod_crm.import', true), '');
  w public.mod_crm_settings;
  con uuid;
  acc uuid;
  oname text;
begin
  if not public.mod_crm_internal() then
    raise exception 'internal CRM function' using errcode = '42501';
  end if;
  w := public.mod_crm_sync_workspace();
  if w.scope_id is null then
    return;
  end if;
  acc := public.mod_crm_ensure_account(_org);
  if acc is null then
    return;
  end if;
  con := public.mod_crm_ensure_contact(_user);
  if con is null then
    return;
  end if;
  perform set_config('mod_crm.import', 'on', true);
  update public.mod_crm_contacts set account_id = acc where id = con and account_id is null;
  -- One membership association per contact ↔ Account, labelled with the role.
  delete from public.mod_crm_associations a
   where a.scope_id = w.scope_id and a.source = 'membership'
     and a.from_object = 'contact' and a.from_id = con
     and a.to_object = 'account' and a.to_id = acc
     and a.label <> initcap(coalesce(_role, 'member'));
  insert into public.mod_crm_associations (scope_id, from_object, from_id, to_object, to_id, label, source, created_by)
  values (w.scope_id, 'contact', con, 'account', acc, initcap(coalesce(_role, 'member')), 'membership', w.default_owner_id)
  on conflict do nothing;
  select o.name into oname from public.organizations o where o.id = _org;
  perform public.mod_crm_log_event(w.scope_id, 'joined_org', 'Joined ' || coalesce(oname, 'an organization'),
    initcap(coalesce(_role, 'member')), null, con, acc, null, 'membership', _org::text || ':' || _user::text, _at);
  perform set_config('mod_crm.import', prev_import, true);
end;
$$;

-- ----------------------------------------------------------------------------
-- 3. Role changes relabel the association (memberships: after update of role)
-- ----------------------------------------------------------------------------
create or replace function public.mod_crm_on_membership_role()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  prev_internal text := coalesce(current_setting('mod_crm.internal', true), '');
  w public.mod_crm_settings;
begin
  if new.role is not distinct from old.role then
    return null;
  end if;
  perform set_config('mod_crm.internal', 'on', true);
  begin
    w := public.mod_crm_sync_workspace();
    if w.scope_id is not null and new.org_id is distinct from w.org_id then
      perform public.mod_crm_link_membership(new.org_id, new.user_id, new.role, now());
    end if;
  exception when others then
    perform public.mod_crm_log_sync_error('membership_role', sqlerrm);
  end;
  perform set_config('mod_crm.internal', prev_internal, true);
  return null;
end;
$$;

drop trigger if exists mod_crm_memberships_role_sync on public.memberships;
create trigger mod_crm_memberships_role_sync
  after update of role on public.memberships
  for each row execute function public.mod_crm_on_membership_role();

-- ----------------------------------------------------------------------------
-- 2. A staff rename of a linked Account renames the workspace
-- ----------------------------------------------------------------------------
create or replace function public.mod_crm_account_name_to_org()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- The org → Account sync runs as an import; don't echo it back.
  if coalesce(current_setting('mod_crm.import', true), '') = 'on' then
    return null;
  end if;
  if new.linked_org_id is null or new.deleted_at is not null
     or new.name is not distinct from old.name
     or char_length(btrim(coalesce(new.name, ''))) not between 1 and 64 then
    return null;
  end if;
  -- Through the kit (≥ 2.11), as the acting user: staff or the workspace's
  -- admins may rename it. Older kits, or anyone else: leave the workspace.
  if to_regprocedure('public.staff_rename_workspace(uuid, text)') is not null then
    begin
      perform public.staff_rename_workspace(new.linked_org_id, btrim(new.name));
    exception when others then
      perform public.mod_crm_log_sync_error('account_rename', sqlerrm);
    end;
  end if;
  return null;
end;
$$;

drop trigger if exists mod_crm_accounts_name_to_org on public.mod_crm_accounts;
create trigger mod_crm_accounts_name_to_org
  after update of name on public.mod_crm_accounts
  for each row execute function public.mod_crm_account_name_to_org();

-- ----------------------------------------------------------------------------
-- 4. Cases ↔ Opportunity
-- ----------------------------------------------------------------------------
alter table public.mod_crm_cases add column if not exists opportunity_id uuid;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'mod_crm_cases_opportunity_fk'
  ) then
    alter table public.mod_crm_cases
      add constraint mod_crm_cases_opportunity_fk
      foreign key (scope_id, opportunity_id)
      references public.mod_crm_opportunities (scope_id, id)
      on delete set null (opportunity_id);
  end if;
end;
$$;

create index if not exists mod_crm_cases_opportunity_idx
  on public.mod_crm_cases (opportunity_id) where opportunity_id is not null;

-- The Opportunity must belong to the case's Account; a case with no Account
-- takes the Opportunity's.
create or replace function public.mod_crm_case_opportunity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  opp_account uuid;
begin
  if new.opportunity_id is null then
    return new;
  end if;
  if tg_op = 'UPDATE'
     and new.opportunity_id is not distinct from old.opportunity_id
     and new.account_id is not distinct from old.account_id then
    return new;
  end if;
  select o.account_id into opp_account
    from public.mod_crm_opportunities o
   where o.scope_id = new.scope_id and o.id = new.opportunity_id;
  if new.account_id is null then
    new.account_id := opp_account;
  elsif opp_account is not null and opp_account <> new.account_id then
    raise exception 'The opportunity belongs to another account'
      using errcode = '23514', hint = 'opportunity_account_mismatch';
  end if;
  return new;
end;
$$;

-- After the logic trigger (mod_crm_cases_e_logic) has filled account_id
-- from the contact.
drop trigger if exists mod_crm_cases_f_opportunity on public.mod_crm_cases;
create trigger mod_crm_cases_f_opportunity
  before insert or update on public.mod_crm_cases
  for each row execute function public.mod_crm_case_opportunity();
