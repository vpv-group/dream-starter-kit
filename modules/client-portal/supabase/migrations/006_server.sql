-- Client portal · functions the module's server routes use: who may attach
-- a file to what, recording an uploaded file, and daily housekeeping.

-- May the caller attach a file to this record? Returns where the file
-- belongs (for the storage path and the visibility columns), or raises.
-- Clients: their visible tickets/replies/conversations/messages. Staff:
-- anything, and their files on cases/comments/messages may be internal.
create or replace function public.mod_client_portal_authorize_upload(_owner_type text, _owner_id uuid)
returns table (scope_id uuid, contact_id uuid, account_id uuid, is_internal boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  staff boolean := public.mod_client_portal_is_staff();
  c public.mod_crm_cases;
  cc public.mod_crm_case_comments;
  t public.mod_client_portal_threads;
  m public.mod_client_portal_messages;
begin
  if not staff then
    perform public.mod_client_portal_assert_client();
  end if;
  if _owner_type = 'case' then
    select * into c from public.mod_crm_cases where id = _owner_id and deleted_at is null;
    is_internal := false;
  elsif _owner_type = 'case_comment' then
    select * into cc from public.mod_crm_case_comments where id = _owner_id and deleted_at is null;
    select * into c from public.mod_crm_cases where id = cc.case_id and deleted_at is null;
    is_internal := not coalesce(cc.is_published, false);
    -- Clients attach only to their own fresh replies.
    if not staff and (cc.created_by is distinct from (select auth.uid()) or cc.created_at < now() - interval '1 hour') then
      raise exception 'You can only attach files to your own new replies.' using errcode = '42501';
    end if;
  elsif _owner_type = 'thread' then
    select * into t from public.mod_client_portal_threads where id = _owner_id;
    is_internal := false;
  elsif _owner_type = 'message' then
    select * into m from public.mod_client_portal_messages where id = _owner_id and deleted_at is null;
    select * into t from public.mod_client_portal_threads where id = m.thread_id;
    is_internal := coalesce(m.is_internal, false);
    if not staff and (m.author_id is distinct from (select auth.uid()) or m.created_at < now() - interval '1 hour') then
      raise exception 'You can only attach files to your own new messages.' using errcode = '42501';
    end if;
  elsif _owner_type = 'quote' then
    if not staff then
      raise exception 'Only staff attach files to quotes.' using errcode = '42501';
    end if;
    select q.scope_id, q.contact_id, q.account_id into scope_id, contact_id, account_id
      from public.mod_client_portal_quotes q where q.id = _owner_id;
    is_internal := false;
    if scope_id is null then
      raise exception 'Not found' using errcode = 'P0002';
    end if;
    return next;
    return;
  else
    raise exception 'Unknown attachment owner %', _owner_type using errcode = '22023';
  end if;

  if _owner_type in ('case', 'case_comment') then
    if c.id is null then
      raise exception 'Not found' using errcode = 'P0002';
    end if;
    scope_id := c.scope_id;
    contact_id := c.contact_id;
    account_id := c.account_id;
  else
    if t.id is null then
      raise exception 'Not found' using errcode = 'P0002';
    end if;
    scope_id := t.scope_id;
    contact_id := t.contact_id;
    account_id := t.account_id;
  end if;
  if not staff and not public.mod_client_portal_can_see(contact_id, account_id) then
    raise exception 'Not found' using errcode = 'P0002';
  end if;
  return next;
end;
$$;

-- Record an uploaded file (service role: the upload route checked the
-- caller with mod_client_portal_authorize_upload first).
create or replace function public.mod_client_portal_add_attachment(
  _owner_type text, _owner_id uuid, _scope uuid,
  _path text, _file_name text, _mime_type text, _size bigint, _is_internal boolean, _uploaded_by uuid,
  _contact uuid default null, _account uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_id uuid;
begin
  if (select auth.role()) is distinct from 'service_role' then
    raise exception 'service role only' using errcode = '42501';
  end if;
  insert into public.mod_client_portal_attachments
    (scope_id, owner_type, owner_id, contact_id, account_id, path, file_name, mime_type, size_bytes, is_internal, uploaded_by)
  values (_scope, _owner_type, _owner_id, _contact, _account, _path, _file_name, _mime_type, _size, _is_internal, _uploaded_by)
  returning id into new_id;
  return new_id;
end;
$$;

-- Daily housekeeping (service role; the module's cron route): expire sent
-- quotes past their date, prune old webhook dedupe and inbound email logs.
create or replace function public.mod_client_portal_housekeeping()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  expired int;
  inbound int;
  emails int;
begin
  if (select auth.role()) is distinct from 'service_role' then
    raise exception 'service role only' using errcode = '42501';
  end if;
  perform set_config('mod_client_portal.internal', 'on', true);
  update public.mod_client_portal_quotes
     set status = 'expired'
   where status = 'sent' and valid_until < current_date;
  get diagnostics expired = row_count;
  delete from public.mod_client_portal_sync_inbound where received_at < now() - interval '30 days';
  get diagnostics inbound = row_count;
  delete from public.mod_client_portal_inbound_emails where received_at < now() - interval '90 days';
  get diagnostics emails = row_count;
  perform set_config('mod_client_portal.internal', '', true);
  return jsonb_build_object('quotes_expired', expired, 'sync_inbound_pruned', inbound, 'inbound_emails_pruned', emails);
end;
$$;
