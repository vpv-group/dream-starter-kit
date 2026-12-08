-- ============================================================================
-- 0.4.0 — staff work the client pages for all workspaces.
--
-- With "All workspaces" in the sidebar switcher, staff open /a/tickets as
-- themselves (no client view, 013): every portal client's tickets, internal
-- notes included, and they reply, add internal notes, close and reopen.
-- (Messages and Quotes reuse the staff inbox and the staff quotes, which
-- already work this way.)
--
-- Expand-only: new functions, and mod_client_portal_cases / _case replaced
-- with the same signatures. Clients' answers are unchanged.
-- ============================================================================

-- Every Account in the company CRM whose clients can open the portal
-- (staff, or a preview / client view; '{}' for anyone else).
create or replace function public.mod_client_portal_open_accounts()
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when (select auth.uid()) is null
         or not (public.mod_client_portal_is_staff() or public.mod_client_portal_previewing())
      then '{}'::uuid[]
    else coalesce((
      select array_agg(a.id order by a.name)
        from public.mod_crm_accounts a
       where a.scope_id = public.mod_crm_company_scope()
         and a.deleted_at is null
         and public.mod_client_portal_account_open(a.id)), '{}'::uuid[])
  end;
$$;

-- Is this case a portal client's, for staff? (An open Account's, or a
-- contact the portal invited.)
create or replace function public.mod_client_portal_staff_sees_case(_c public.mod_crm_cases)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select auth.uid()) is not null
     and public.mod_client_portal_is_staff()
     and _c.scope_id = public.mod_crm_company_scope()
     and _c.deleted_at is null
     and (_c.account_id = any(public.mod_client_portal_open_accounts())
          or exists (select 1 from public.mod_client_portal_contacts pc
                      where pc.contact_id = _c.contact_id
                        and pc.status in ('invited', 'active')));
$$;

-- Tickets: a client's own (as before), or, for staff, every portal client's
-- with the Account's name.
create or replace function public.mod_client_portal_cases(
  _filter text default 'open',
  _q text default null,
  _limit int default 25,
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
  staff boolean := public.mod_client_portal_is_staff();
  v_scope uuid;
  v_contact uuid;
  v_ids uuid[];
  v_vis text;
  waiting text[];
  q text := nullif(lower(btrim(coalesce(_q, ''))), '');
  total int;
  rows jsonb;
begin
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
  select coalesce(array_agg(k), '{}') into waiting
    from public.mod_client_portal_site s, jsonb_each(s.status_labels) e(k, v)
   where s.id and coalesce((v ->> 'waiting')::boolean, false);

  with visible as (
    select c.* from public.mod_crm_cases c
     where c.scope_id = v_scope and c.deleted_at is null
       and (case when staff then
              c.account_id = any(v_ids)
              or exists (select 1 from public.mod_client_portal_contacts pc
                          where pc.contact_id = c.contact_id
                            and pc.status in ('invited', 'active'))
            else
              c.contact_id = v_contact
              or (v_vis = 'account' and c.account_id = any(v_ids))
            end)
       and case coalesce(_filter, 'open')
             when 'open' then not c.is_closed
             when 'waiting' then not c.is_closed and c.status = any(waiting)
             when 'closed' then c.is_closed
             else true end
       and (q is null or lower(c.subject) like '%' || q || '%'
            or ltrim(c.case_number, '0') = ltrim(q, '#0'))
  )
  select (select count(*) from visible),
         coalesce((select jsonb_agg(
                     public.mod_client_portal_case_json(v, v_contact)
                     || case when staff then jsonb_build_object('account_name',
                          (select a.name from public.mod_crm_accounts a where a.id = v.account_id))
                        else '{}'::jsonb end
                     order by v.updated_at desc)
                     from (select * from visible order by updated_at desc
                           limit greatest(1, least(coalesce(_limit, 25), 100))
                           offset greatest(0, coalesce(_offset, 0))) v), '[]'::jsonb)
    into total, rows;
  return jsonb_build_object('total', total, 'rows', rows);
end;
$$;

-- A ticket: as a client sees it, or, for staff, with internal notes and
-- internal attachments (`internal: true`).
create or replace function public.mod_client_portal_case(_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me record;
  staff boolean := public.mod_client_portal_is_staff();
  v_contact uuid;
  c public.mod_crm_cases;
  contact_user uuid;
begin
  if staff then
    select * into c from public.mod_crm_cases k where k.id = _id;
    if not found or not public.mod_client_portal_staff_sees_case(c) then
      raise exception 'Ticket not found' using errcode = 'P0002';
    end if;
  else
    perform public.mod_client_portal_assert_client();
    select * into me from public.mod_client_portal_identity();
    v_contact := me.contact_id;
    select * into c from public.mod_crm_cases k
     where k.id = _id and k.scope_id = me.scope_id and k.deleted_at is null
       and (k.contact_id = me.contact_id
            or (me.visibility = 'account' and k.account_id = any(me.account_ids)));
    if not found then
      raise exception 'Ticket not found' using errcode = 'P0002';
    end if;
  end if;
  select k.linked_user_id into contact_user from public.mod_crm_contacts k where k.id = c.contact_id;

  return public.mod_client_portal_case_json(c, v_contact) || jsonb_build_object(
    'description', c.description,
    'account_name', case when staff then
                      (select a.name from public.mod_crm_accounts a where a.id = c.account_id) end,
    'reply_address', public.mod_client_portal_reply_address('c', c.id),
    'can_reply', staff or not c.is_closed or (select reopen_on_reply from public.mod_client_portal_site where id),
    'timeline', coalesce((
      select jsonb_agg(t order by (t ->> 'at')::timestamptz) from (
        select jsonb_build_object(
          'kind', 'comment',
          'id', cc.id,
          'at', cc.created_at,
          'body', cc.comment_body,
          'via', cc.origin,
          'internal', not cc.is_published,
          'author_kind', case when cc.origin in ('portal', 'email')
                                   or (cc.created_by is not null and cc.created_by = contact_user)
                              then 'client' else 'staff' end,
          'author_name', case when cc.origin in ('portal', 'email')
                                   or (cc.created_by is not null and cc.created_by = contact_user)
                              then coalesce((select k.name from public.mod_crm_contacts k
                                              where k.scope_id = c.scope_id and k.linked_user_id = cc.created_by
                                              limit 1), public.mod_client_portal_person_name(cc.created_by))
                              else public.mod_client_portal_person_name(cc.created_by) end) as t
          from public.mod_crm_case_comments cc
         where cc.case_id = c.id and (cc.is_published or staff) and cc.deleted_at is null
        union all
        select jsonb_build_object(
          'kind', 'email',
          'id', m.id,
          'at', m.message_date,
          'subject', m.subject,
          'body', m.text_body,
          'via', 'email',
          'internal', false,
          'author_kind', case when m.incoming then 'client' else 'staff' end,
          'author_name', coalesce(nullif(m.from_name, ''), m.from_address))
          from public.mod_crm_email_messages m
         where m.case_id = c.id and m.deleted_at is null and m.source in ('portal', 'inbound')
           -- Inbound mail already appears as the comment it became.
           and not exists (select 1 from public.mod_crm_case_comments cc
                            where cc.case_id = c.id and cc.origin = 'email'
                              and cc.comment_body is not null and m.incoming
                              and cc.created_at between m.message_date - interval '5 minutes'
                                                    and m.message_date + interval '5 minutes')
      ) x(t)), '[]'::jsonb),
    'attachments', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', a.id, 'owner_type', a.owner_type, 'owner_id', a.owner_id, 'file_name', a.file_name,
        'mime_type', a.mime_type, 'size_bytes', a.size_bytes, 'created_at', a.created_at,
        'internal', a.is_internal)
        order by a.created_at)
        from public.mod_client_portal_attachments a
       where (not a.is_internal or staff)
         and ((a.owner_type = 'case' and a.owner_id = c.id)
              or (a.owner_type = 'case_comment' and a.owner_id in (
                    select cc.id from public.mod_crm_case_comments cc
                     where cc.case_id = c.id and (cc.is_published or staff)
                       and cc.deleted_at is null)))),
      '[]'::jsonb));
end;
$$;

-- Staff reply on a ticket (visible to the client) or add an internal note.
-- A published reply notifies the client like any staff reply in the CRM.
create or replace function public.mod_client_portal_staff_reply(
  _case uuid,
  _body text,
  _internal boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  c public.mod_crm_cases;
  new_id uuid;
begin
  if (select auth.uid()) is null or not public.mod_client_portal_is_staff() then
    raise exception 'Only staff reply here.' using errcode = '42501';
  end if;
  select * into c from public.mod_crm_cases k where k.id = _case;
  if not found or not public.mod_client_portal_staff_sees_case(c) then
    raise exception 'Ticket not found' using errcode = 'P0002';
  end if;
  _body := btrim(coalesce(_body, ''));
  if char_length(_body) < 1 or char_length(_body) > 32000 then
    raise exception 'Write a reply (up to 32,000 characters).' using errcode = '23514';
  end if;
  insert into public.mod_crm_case_comments (scope_id, case_id, comment_body, is_published, created_by)
  values (c.scope_id, c.id, _body, not coalesce(_internal, false), (select auth.uid()))
  returning id into new_id;
  return jsonb_build_object('id', new_id);
end;
$$;

-- Staff close or reopen a ticket (reopen = the portal's reply status).
create or replace function public.mod_client_portal_staff_set_case_open(_case uuid, _open boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  c public.mod_crm_cases;
  target text;
begin
  if (select auth.uid()) is null or not public.mod_client_portal_is_staff() then
    raise exception 'Only staff change tickets here.' using errcode = '42501';
  end if;
  select * into c from public.mod_crm_cases k where k.id = _case;
  if not found or not public.mod_client_portal_staff_sees_case(c) then
    raise exception 'Ticket not found' using errcode = 'P0002';
  end if;
  if _open then
    target := (select reply_status from public.mod_client_portal_site where id);
  else
    select p.value into target from public.mod_crm_picklist_values p
     where p.scope_id = c.scope_id and p.object = 'case' and p.field = 'status'
       and p.is_closed and p.is_active
     order by p.sort_order limit 1;
  end if;
  if target is not null and target is distinct from c.status then
    update public.mod_crm_cases set status = target where id = c.id;
  end if;
  return public.mod_client_portal_status_view(coalesce(target, c.status));
end;
$$;
