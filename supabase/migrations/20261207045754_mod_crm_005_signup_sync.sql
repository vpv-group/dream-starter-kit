-- Dream CRM — the product's users flow into the CRM.
--
--   profiles          → Contact (every non-anonymous sign-up with an email)
--   organizations     → Account (customer organizations; personal ones skipped)
--   memberships       → Contact's account + a labelled association
--   auth_events       → logged auth emails (EmailMessage) and sign-in events
--   mod_notifications → notification events on the person's timeline
--
-- Only the operator CRM (mod_crm_settings.receives_signups, chosen by staff)
-- receives sign-ups; with none chosen nothing syncs, and every other CRM stays
-- private. The operator's own people (members of its workspace, the owner of
-- a personal operator CRM, or anyone on its employee domains) are never
-- synced as Contacts, and the operator's own workspace never becomes an
-- Account. Nothing here may block a sign-up: every handler catches its errors
-- and logs them to mod_crm_sync_errors.

-- ============================================================================
-- Helpers
-- ============================================================================

create or replace function public.mod_crm_log_sync_error(_source text, _details text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.mod_crm_sync_errors (source, details) values (_source, left(_details, 2000));
exception when others then
  null;
end;
$$;

-- The operator CRM's settings row (null fields when none is chosen).
create or replace function public.mod_crm_sync_workspace()
returns public.mod_crm_settings
language sql
stable
security definer
set search_path = ''
as $$
  select w.* from public.mod_crm_settings w where w.receives_signups limit 1;
$$;

create or replace function public.mod_crm_is_employee(_scope uuid, _user uuid, _email text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.mod_crm_scope_has_member(_scope, _user)
      or coalesce(public.mod_crm_is_employee_email(_scope, _email), false);
$$;

-- Ensure the Contact for a product user; returns its id (null for employees,
-- anonymous users, deleted people and when sync is off).
create or replace function public.mod_crm_ensure_contact(_user uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  prev_import text := coalesce(current_setting('mod_crm.import', true), '');
  w public.mod_crm_settings;
  p public.profiles;
  addr text;
  con uuid;
  lead uuid;
  first text;
  last text;
  res jsonb;
begin
  if not public.mod_crm_internal() then
    raise exception 'internal CRM function' using errcode = '42501';
  end if;
  w := public.mod_crm_sync_workspace();
  if w.scope_id is null then
    return null;
  end if;
  select * into p from public.profiles where id = _user;
  if not found or p.is_anonymous or nullif(trim(p.email), '') is null then
    return null;
  end if;
  addr := lower(trim(p.email));

  if public.mod_crm_is_employee(w.scope_id, p.id, addr) then
    return null;
  end if;
  if exists (select 1 from public.mod_crm_tombstones t where t.scope_id = w.scope_id and t.email = addr) then
    return null;
  end if;

  -- Name: "First Middle Last" → first = all but the last word.
  if nullif(trim(p.display_name), '') is not null and position(' ' in trim(p.display_name)) > 0 then
    first := regexp_replace(trim(p.display_name), '\s+\S+$', '');
    last := regexp_replace(trim(p.display_name), '^.*\s', '');
  else
    first := null;
    last := coalesce(nullif(trim(p.display_name), ''), split_part(addr, '@', 1));
  end if;

  perform set_config('mod_crm.import', 'on', true);

  select c.id into con from public.mod_crm_contacts c
   where c.scope_id = w.scope_id and c.linked_user_id = p.id;
  if con is null then
    select c.id into con from public.mod_crm_contacts c
     where c.scope_id = w.scope_id and c.linked_user_id is null and lower(c.email) = addr and c.deleted_at is null
     order by c.created_at limit 1;
  end if;
  if con is null then
    -- A matching open lead converts (no opportunity).
    select l.id into lead from public.mod_crm_leads l
     where l.scope_id = w.scope_id and not l.is_converted and l.deleted_at is null and lower(l.email) = addr
     order by l.created_at limit 1;
    if lead is not null then
      res := public.mod_crm_convert_lead(lead, null, null, null, false, null, null, null);
      con := (res ->> 'contact_id')::uuid;
    end if;
  end if;

  if con is null then
    insert into public.mod_crm_contacts
      (scope_id, owner_id, created_by, first_name, last_name, email, lead_source, linked_user_id, signed_up_at)
    values
      (w.scope_id, w.default_owner_id, w.default_owner_id, first, last, p.email, 'Web', p.id, p.created_at)
    returning id into con;
  else
    update public.mod_crm_contacts c
       set linked_user_id = p.id,
           signed_up_at = coalesce(c.signed_up_at, p.created_at),
           account_deleted = false,
           email = case when 'email' = any (c.sync_locked_fields) then c.email else p.email end,
           first_name = case when 'first_name' = any (c.sync_locked_fields) or c.first_name is not null then c.first_name else first end
     where c.id = con
       and (c.linked_user_id is distinct from p.id or c.signed_up_at is null or c.account_deleted
            or (c.email is distinct from p.email and not 'email' = any (c.sync_locked_fields)));
  end if;

  perform public.mod_crm_log_event(w.scope_id, 'signed_up', 'Signed up', p.email, null,
    con, null, null, 'signup', p.id::text, p.created_at);
  perform set_config('mod_crm.import', prev_import, true);
  return con;
end;
$$;

-- Ensure the Account for a customer organization.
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
  if public.mod_crm_scope_has_member(w.scope_id, o.owner_id) then
    return null;
  end if;
  org_site := nullif(trim(o.data ->> 'website'), '');
  dom := nullif(lower(regexp_replace(regexp_replace(coalesce(org_site, ''), '^https?://(www\.)?', ''), '/.*$', '')), '');

  perform set_config('mod_crm.import', 'on', true);
  select a.id into acc from public.mod_crm_accounts a where a.scope_id = w.scope_id and a.linked_org_id = o.id;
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
       and (a.name is distinct from o.name or a.website is distinct from coalesce(org_site, a.website));
  end if;
  perform set_config('mod_crm.import', prev_import, true);
  return acc;
end;
$$;

-- Link a membership: contact ↔ account association labelled with the role.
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
  insert into public.mod_crm_associations (scope_id, from_object, from_id, to_object, to_id, label, source, created_by)
  values (w.scope_id, 'contact', con, 'account', acc, initcap(coalesce(_role, 'member')), 'membership', w.default_owner_id)
  on conflict do nothing;
  select o.name into oname from public.organizations o where o.id = _org;
  perform public.mod_crm_log_event(w.scope_id, 'joined_org', 'Joined ' || coalesce(oname, 'an organization'),
    initcap(coalesce(_role, 'member')), null, con, acc, null, 'membership', _org::text || ':' || _user::text, _at);
  perform set_config('mod_crm.import', prev_import, true);
end;
$$;

-- ============================================================================
-- Trigger handlers (each one swallows and logs its errors)
-- ============================================================================

create or replace function public.mod_crm_on_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  prev_internal text := coalesce(current_setting('mod_crm.internal', true), '');
begin
  perform set_config('mod_crm.internal', 'on', true);
  if new.is_anonymous or new.email is null then
    perform set_config('mod_crm.internal', prev_internal, true);
    return null;
  end if;
  if tg_op = 'UPDATE' and new.email is not distinct from old.email
     and new.display_name is not distinct from old.display_name
     and new.is_anonymous is not distinct from old.is_anonymous then
    perform set_config('mod_crm.internal', prev_internal, true);
    return null;
  end if;
  perform public.mod_crm_ensure_contact(new.id);
  perform set_config('mod_crm.internal', prev_internal, true);
  return null;
exception when others then
  perform set_config('mod_crm.internal', 'on', true);
  perform public.mod_crm_log_sync_error('profiles', sqlerrm);
  perform set_config('mod_crm.internal', prev_internal, true);
  return null;
end;
$$;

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
  return null;
exception when others then
  perform set_config('mod_crm.internal', 'on', true);
  perform public.mod_crm_log_sync_error('profiles', sqlerrm);
  perform set_config('mod_crm.internal', prev_internal, true);
  return null;
end;
$$;

create or replace function public.mod_crm_on_organization()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  prev_internal text := coalesce(current_setting('mod_crm.internal', true), '');
begin
  perform set_config('mod_crm.internal', 'on', true);
  perform public.mod_crm_ensure_account(new.id);
  perform set_config('mod_crm.internal', prev_internal, true);
  return null;
exception when others then
  perform set_config('mod_crm.internal', 'on', true);
  perform public.mod_crm_log_sync_error('organizations', sqlerrm);
  perform set_config('mod_crm.internal', prev_internal, true);
  return null;
end;
$$;

create or replace function public.mod_crm_on_membership()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  prev_internal text := coalesce(current_setting('mod_crm.internal', true), '');
  w public.mod_crm_settings;
begin
  perform set_config('mod_crm.internal', 'on', true);
  w := public.mod_crm_sync_workspace();
  if w.scope_id is null then
    perform set_config('mod_crm.internal', prev_internal, true);
    return null;
  end if;

  if tg_op = 'DELETE' then
    if old.org_id is distinct from w.org_id then
      delete from public.mod_crm_associations a
       using public.mod_crm_contacts c, public.mod_crm_accounts acc
       where a.scope_id = w.scope_id and a.source = 'membership' and a.from_object = 'contact' and a.from_id = c.id
         and a.to_object = 'account' and a.to_id = acc.id
         and c.linked_user_id = old.user_id and acc.linked_org_id = old.org_id;
    end if;
    perform set_config('mod_crm.internal', prev_internal, true);
    return null;
  end if;

  -- Joining the operator's own workspace makes someone staff, not a customer.
  if new.org_id is not distinct from w.org_id then
    perform set_config('mod_crm.internal', prev_internal, true);
    return null;
  end if;

  perform public.mod_crm_link_membership(new.org_id, new.user_id, new.role, new.created_at);
  perform set_config('mod_crm.internal', prev_internal, true);
  return null;
exception when others then
  perform set_config('mod_crm.internal', 'on', true);
  perform public.mod_crm_log_sync_error('memberships', sqlerrm);
  perform set_config('mod_crm.internal', prev_internal, true);
  return null;
end;
$$;

-- Auth emails become logged EmailMessages; sign-ins become (daily) events.
create or replace function public.mod_crm_on_auth_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  prev_internal text := coalesce(current_setting('mod_crm.internal', true), '');
  w public.mod_crm_settings;
  con uuid;
  subj text;
  summary text;
begin
  perform set_config('mod_crm.internal', 'on', true);
  w := public.mod_crm_sync_workspace();
  if w.scope_id is null then
    perform set_config('mod_crm.internal', prev_internal, true);
    return null;
  end if;
  con := public.mod_crm_ensure_contact(new.user_id);
  if con is null then
    perform set_config('mod_crm.internal', prev_internal, true);
    return null;
  end if;

  if new.category = 'email' then
    subj := case new.email_kind
      when 'confirmation' then 'Confirm your email'
      when 'sign_in_or_recovery' then 'Sign-in link or password reset'
      when 'invite' then 'You have been invited'
      when 'email_change' then 'Confirm your new email address'
      when 'reauthentication' then 'Confirm it''s you'
      else 'Account email' end;
    summary := case new.email_kind
      when 'confirmation' then 'The product sent an email-confirmation message.'
      when 'sign_in_or_recovery' then 'The product sent a sign-in link/code or a password-reset email.'
      when 'invite' then 'The product sent an invitation email.'
      when 'email_change' then 'The product sent an email-change confirmation.'
      when 'reauthentication' then 'The product sent a re-authentication code.'
      else 'The product sent an account email.' end
      || ' Links and codes are never stored.';
    perform set_config('mod_crm.import', 'on', true);
    insert into public.mod_crm_email_messages
      (scope_id, subject, text_body, from_name, to_address, incoming, status, message_date,
       message_identifier, source, email_kind, contact_id)
    select w.scope_id, subj, summary, 'Product (system email)', coalesce(new.email, c.email), false, '3',
           new.occurred_at, 'auth:' || coalesce(new.audit_id::text, new.id::text), 'auth', new.email_kind, con
      from public.mod_crm_contacts c where c.id = con
       and not exists (select 1 from public.mod_crm_email_messages m
                        where m.scope_id = w.scope_id and m.source = 'auth'
                          and m.message_identifier = 'auth:' || coalesce(new.audit_id::text, new.id::text));
    perform set_config('mod_crm.import', 'off', true);
  elsif new.action = 'login' then
    update public.mod_crm_contacts set last_active_at = greatest(coalesce(last_active_at, new.occurred_at), new.occurred_at)
     where id = con;
    perform public.mod_crm_log_event(w.scope_id, 'signed_in', 'Signed in', null, null, con, null, null,
      'signin', new.user_id::text || ':' || to_char(new.occurred_at at time zone 'utc', 'YYYY-MM-DD'), new.occurred_at);
  elsif new.action = 'user_updated_password' then
    perform public.mod_crm_log_event(w.scope_id, 'password_changed', 'Changed their password', null, null, con, null, null,
      'auth', coalesce(new.audit_id::text, new.id::text), new.occurred_at);
  elsif new.action = 'user_signedup' then
    perform public.mod_crm_log_event(w.scope_id, 'email_confirmed', 'Confirmed their email', null, null, con, null, null,
      'auth', coalesce(new.audit_id::text, new.id::text), new.occurred_at);
  end if;
  perform set_config('mod_crm.internal', prev_internal, true);
  return null;
exception when others then
  perform set_config('mod_crm.internal', 'on', true);
  perform public.mod_crm_log_sync_error('auth_events', sqlerrm);
  perform set_config('mod_crm.internal', prev_internal, true);
  return null;
end;
$$;

-- Notifications sent to a customer show on their timeline.
create or replace function public.mod_crm_on_notification()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  prev_internal text := coalesce(current_setting('mod_crm.internal', true), '');
  w public.mod_crm_settings;
  con uuid;
begin
  perform set_config('mod_crm.internal', 'on', true);
  if new.type like 'crm.%' then
    perform set_config('mod_crm.internal', prev_internal, true);
    return null;
  end if;
  w := public.mod_crm_sync_workspace();
  if w.scope_id is null then
    perform set_config('mod_crm.internal', prev_internal, true);
    return null;
  end if;
  select c.id into con from public.mod_crm_contacts c
   where c.scope_id = w.scope_id and c.linked_user_id = new.user_id;
  if con is null then
    con := public.mod_crm_ensure_contact(new.user_id);
  end if;
  if con is null then
    perform set_config('mod_crm.internal', prev_internal, true);
    return null;
  end if;
  perform public.mod_crm_log_event(w.scope_id, 'notification',
    coalesce(nullif(new.title, ''), 'Notification'), new.body, new.data ->> 'url',
    con, null, null, 'notification', new.id::text, new.created_at,
    jsonb_build_object('type', new.type));
  perform set_config('mod_crm.internal', prev_internal, true);
  return null;
exception when others then
  perform set_config('mod_crm.internal', 'on', true);
  perform public.mod_crm_log_sync_error('mod_notifications', sqlerrm);
  perform set_config('mod_crm.internal', prev_internal, true);
  return null;
end;
$$;

-- ============================================================================
-- Triggers on kit + notifications tables (declared in database.triggersOn)
-- ============================================================================

drop trigger if exists mod_crm_profiles_sync on public.profiles;
create trigger mod_crm_profiles_sync
  after insert or update of email, display_name, is_anonymous on public.profiles
  for each row execute function public.mod_crm_on_profile();

drop trigger if exists mod_crm_profiles_deleted on public.profiles;
create trigger mod_crm_profiles_deleted
  after delete on public.profiles
  for each row execute function public.mod_crm_on_profile_delete();

drop trigger if exists mod_crm_organizations_sync on public.organizations;
create trigger mod_crm_organizations_sync
  after insert or update of name, data on public.organizations
  for each row execute function public.mod_crm_on_organization();

drop trigger if exists mod_crm_memberships_sync on public.memberships;
create trigger mod_crm_memberships_sync
  after insert or delete on public.memberships
  for each row execute function public.mod_crm_on_membership();

drop trigger if exists mod_crm_auth_events_sync on public.auth_events;
create trigger mod_crm_auth_events_sync
  after insert on public.auth_events
  for each row execute function public.mod_crm_on_auth_event();

drop trigger if exists mod_crm_notifications_sync on public.mod_notifications;
create trigger mod_crm_notifications_sync
  after insert on public.mod_notifications
  for each row execute function public.mod_crm_on_notification();

-- ============================================================================
-- Backfill (workspace creation, and Settings → "Sync existing sign-ups")
-- ============================================================================

create or replace function public.mod_crm_backfill_signups()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  prev_internal text := coalesce(current_setting('mod_crm.internal', true), '');
  w public.mod_crm_settings;
  r record;
  contacts int := 0;
  accounts int := 0;
  links int := 0;
begin
  w := public.mod_crm_sync_workspace();
  if w.scope_id is null then
    perform set_config('mod_crm.internal', prev_internal, true);
    return '{}';
  end if;
  if not public.mod_crm_internal() and not public.mod_crm_can(w.scope_id, 'workspace', 'admin', null) then
    raise exception 'Admins only' using errcode = '42501';
  end if;
  perform set_config('mod_crm.internal', 'on', true);
  for r in select p.id from public.profiles p where not p.is_anonymous and p.email is not null order by p.created_at loop
    begin
      if public.mod_crm_ensure_contact(r.id) is not null then
        contacts := contacts + 1;
      end if;
    exception when others then
      perform public.mod_crm_log_sync_error('backfill.profiles', sqlerrm);
    end;
  end loop;
  for r in select o.id from public.organizations o where o.id is distinct from w.org_id order by o.created_at loop
    begin
      if public.mod_crm_ensure_account(r.id) is not null then
        accounts := accounts + 1;
      end if;
    exception when others then
      perform public.mod_crm_log_sync_error('backfill.organizations', sqlerrm);
    end;
  end loop;
  for r in select m.org_id, m.user_id, m.role, m.created_at from public.memberships m
           where m.org_id is distinct from w.org_id loop
    begin
      perform public.mod_crm_link_membership(r.org_id, r.user_id, r.role, r.created_at);
      links := links + 1;
    exception when others then
      perform public.mod_crm_log_sync_error('backfill.memberships', sqlerrm);
    end;
  end loop;
  perform set_config('mod_crm.internal', prev_internal, true);
  return jsonb_build_object('contacts', contacts, 'accounts', accounts, 'memberships', links);
end;
$$;
