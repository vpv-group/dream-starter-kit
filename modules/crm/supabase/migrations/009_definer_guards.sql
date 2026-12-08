-- Caller guards for SECURITY DEFINER helpers the API could reach.
--
-- Every function in `public` is callable over PostgREST
-- (POST /rest/v1/rpc/<fn>) and module SQL can't REVOKE, so a definer helper
-- has to check its caller itself. Calling each CRM definer function as the
-- `anon` role and as a Supabase anonymous-user session showed these seven
-- answering anyone:
--
--   mod_crm_sync_workspace     returned the operator CRM's whole settings row
--                              (employee domains, owner and round-robin user
--                              ids, retention, HubSpot portal id, …)
--   mod_crm_company_scope      returned the operator CRM's scope id (for a
--                              personal company CRM, a staff user's id)
--   mod_crm_access_mode        returned the CRM access setting
--   mod_crm_scope_has_member   answered "is user X in CRM Y" — for the
--   mod_crm_is_employee          operator CRM, "is user X staff"; with an
--   mod_crm_is_employee_email    email, "is this an employee domain"
--   mod_crm_log_sync_error     inserted any row into mod_crm_sync_errors
--
-- The other 20 definer functions the kit's definer-guards scan lists already
-- refuse such callers through mod_crm_internal(), mod_crm_role() or
-- mod_crm_can() (tests/rls/definer-guards.test.ts proves each one).
--
-- Signatures, return types and volatility are unchanged.

-- Internal callers (triggers, the signup sync, the service role) and members
-- of the operator CRM; nobody else gets the row.
create or replace function public.mod_crm_sync_workspace()
returns public.mod_crm_settings
language sql
stable
security definer
set search_path = ''
as $$
  select w.* from public.mod_crm_settings w
   where w.receives_signups
     and coalesce((select auth.role()), '') <> 'anon'
     and (public.mod_crm_internal() or public.mod_crm_role(w.scope_id) is not null)
   limit 1;
$$;

-- Signed-in, non-anonymous callers only: clients of the client portal are not
-- CRM members but resolve their identity through it
-- (mod_crm_customer_identity).
create or replace function public.mod_crm_company_scope()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select s.scope_id from public.mod_crm_settings s
   where s.receives_signups
     and coalesce((select auth.role()), '') <> 'anon'
     and not coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false)
   limit 1;
$$;

create or replace function public.mod_crm_access_mode()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when coalesce((select auth.role()), '') = 'anon'
      or coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) then null
    else coalesce((select s.access from public.mod_crm_site s where s.id), 'staff')
  end;
$$;

-- Membership probes answer internal callers and members of that CRM only
-- (bulk owner changes check the new owner as a member; the signup sync runs
-- internal). Anyone else gets false.
create or replace function public.mod_crm_scope_has_member(_scope uuid, _user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when coalesce((select auth.role()), '') = 'anon' then false
    when not (public.mod_crm_internal() or public.mod_crm_role(_scope) is not null) then false
    else exists (
      select 1 from public.mod_crm_settings s
       where s.scope_id = _scope
         and (s.user_id = _user
              or exists (select 1 from public.memberships m where m.org_id = s.org_id and m.user_id = _user)
              or (s.receives_signups
                  and exists (select 1 from public.profiles p where p.id = _user and p.is_staff))))
  end;
$$;

create or replace function public.mod_crm_is_employee_email(_scope uuid, _email text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when coalesce((select auth.role()), '') = 'anon' then false
    when not (public.mod_crm_internal() or public.mod_crm_role(_scope) is not null) then false
    else (select coalesce(public.mod_crm_domain_of(_email) = any (w.employee_domains), false)
            from public.mod_crm_settings w where w.scope_id = _scope)
  end;
$$;

create or replace function public.mod_crm_is_employee(_scope uuid, _user uuid, _email text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when coalesce((select auth.role()), '') = 'anon' then false
    -- Both helpers apply the member/internal check themselves.
    else public.mod_crm_scope_has_member(_scope, _user)
      or coalesce(public.mod_crm_is_employee_email(_scope, _email), false)
  end;
$$;

-- Every caller (the sync triggers, the backfill) sets mod_crm.internal first.
-- The guard sits outside the block that swallows insert errors, so a refused
-- call fails instead of returning quietly.
create or replace function public.mod_crm_log_sync_error(_source text, _details text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(current_setting('mod_crm.internal', true), '') <> 'on'
     and coalesce((select auth.role()), '') in ('anon', 'authenticated') then
    raise exception 'mod_crm_log_sync_error: not allowed' using errcode = '42501';
  end if;
  begin
    insert into public.mod_crm_sync_errors (source, details) values (_source, left(_details, 2000));
  exception when others then
    null;
  end;
end;
$$;
