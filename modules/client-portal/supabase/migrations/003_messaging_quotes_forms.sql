-- Client portal · messages (client ↔ staff threads), quotes, form
-- submissions, inbound email.
--
-- Threads, messages and quotes are portal-owned tables under RLS: clients
-- see their own (or, with account visibility, their company's); staff see
-- everything. Internal messages and draft quotes are staff-only. Writes that
-- touch CRM tables (quotes accepted → opportunity stage, forms → cases or
-- opportunities, inbound email → case comments) are definer functions.

select public.mod_notifications_register_category(
  'client-portal.message.reply', 'client-portal', 'Replies to your messages',
  'Support replied to a conversation you started.', 'client', array['in_app', 'push', 'email'], true);
select public.mod_notifications_register_category(
  'client-portal.message.new', 'client-portal', 'New client messages',
  'A client sent a message in the portal or by email.', 'staff', array['in_app', 'push', 'email'], false);
select public.mod_notifications_register_category(
  'client-portal.quote.sent', 'client-portal', 'Quotes for you',
  'You received a quote to review.', 'client', array['in_app', 'push', 'email'], true);
select public.mod_notifications_register_category(
  'client-portal.quote.responded', 'client-portal', 'Quote responses',
  'A client accepted or declined a quote.', 'staff', array['in_app', 'push', 'email'], false);
select public.mod_notifications_register_category(
  'client-portal.access.enabled', 'client-portal', 'Portal access',
  'You were given access to the client portal.', 'client', array['in_app', 'email'], true);

-- ============================================================================
-- Message threads
-- ============================================================================

create table if not exists public.mod_client_portal_threads (
  id uuid primary key default gen_random_uuid(),
  scope_id uuid not null references public.mod_crm_settings (scope_id) on delete cascade,
  contact_id uuid not null references public.mod_crm_contacts (id) on delete cascade,
  account_id uuid references public.mod_crm_accounts (id) on delete set null,
  subject text not null check (char_length(subject) between 1 and 200),
  status text not null default 'open' check (status in ('open', 'closed')),
  assigned_to uuid references public.profiles (id) on delete set null,
  case_id uuid references public.mod_crm_cases (id) on delete set null,
  last_message_at timestamptz not null default now(),
  last_message_preview text,
  last_message_kind text check (last_message_kind in ('client', 'staff', 'system')),
  created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists mod_client_portal_threads_contact_idx
  on public.mod_client_portal_threads (contact_id, last_message_at desc);
create index if not exists mod_client_portal_threads_account_idx
  on public.mod_client_portal_threads (account_id, last_message_at desc);
create index if not exists mod_client_portal_threads_inbox_idx
  on public.mod_client_portal_threads (status, last_message_at desc);

create table if not exists public.mod_client_portal_messages (
  id uuid primary key default gen_random_uuid(),
  thread_id uuid not null references public.mod_client_portal_threads (id) on delete cascade,
  author_id uuid references public.profiles (id) on delete set null default auth.uid(),
  author_kind text not null default 'client' check (author_kind in ('client', 'staff', 'system')),
  body text not null check (char_length(body) between 1 and 8000),
  channel text not null default 'portal' check (channel in ('portal', 'email', 'sync')),
  is_internal boolean not null default false,
  message_identifier text,
  created_at timestamptz not null default now(),
  edited_at timestamptz,
  deleted_at timestamptz
);
create index if not exists mod_client_portal_messages_thread_idx
  on public.mod_client_portal_messages (thread_id, created_at);

create table if not exists public.mod_client_portal_reads (
  thread_id uuid not null references public.mod_client_portal_threads (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  last_read_at timestamptz not null default now(),
  primary key (thread_id, user_id)
);

alter table public.mod_client_portal_threads enable row level security;
alter table public.mod_client_portal_messages enable row level security;
alter table public.mod_client_portal_reads enable row level security;

drop policy if exists "mod_client_portal_threads: read" on public.mod_client_portal_threads;
create policy "mod_client_portal_threads: read" on public.mod_client_portal_threads
  for select to authenticated using (public.mod_client_portal_can_see(contact_id, account_id));
-- Clients start conversations for themselves (as their contact, optionally
-- in one of their accounts) while messaging is on; staff with anyone.
drop policy if exists "mod_client_portal_threads: create" on public.mod_client_portal_threads;
create policy "mod_client_portal_threads: create" on public.mod_client_portal_threads
  for insert to authenticated with check (
    public.mod_client_portal_is_staff()
    or (
      (select s.messaging_enabled from public.mod_client_portal_site s where s.id)
      and exists (
        select 1 from public.mod_client_portal_identity() i
         where i.contact_id = mod_client_portal_threads.contact_id
           and i.scope_id = mod_client_portal_threads.scope_id
           and (mod_client_portal_threads.account_id is null
                or mod_client_portal_threads.account_id = any(i.account_ids)))
      and assigned_to is null and case_id is null and status = 'open'));
drop policy if exists "mod_client_portal_threads: staff write" on public.mod_client_portal_threads;
create policy "mod_client_portal_threads: staff write" on public.mod_client_portal_threads
  for update to authenticated
  using (public.mod_client_portal_is_staff()) with check (public.mod_client_portal_is_staff());
drop policy if exists "mod_client_portal_threads: staff delete" on public.mod_client_portal_threads;
create policy "mod_client_portal_threads: staff delete" on public.mod_client_portal_threads
  for delete to authenticated using (public.mod_client_portal_is_staff());

drop policy if exists "mod_client_portal_messages: read" on public.mod_client_portal_messages;
create policy "mod_client_portal_messages: read" on public.mod_client_portal_messages
  for select to authenticated using (
    public.mod_client_portal_is_staff()
    or (not is_internal and deleted_at is null and exists (
      select 1 from public.mod_client_portal_threads t
       where t.id = thread_id and public.mod_client_portal_can_see(t.contact_id, t.account_id))));
drop policy if exists "mod_client_portal_messages: write" on public.mod_client_portal_messages;
create policy "mod_client_portal_messages: write" on public.mod_client_portal_messages
  for insert to authenticated with check (
    author_id = (select auth.uid())
    and exists (
      select 1 from public.mod_client_portal_threads t
       where t.id = thread_id
         and (public.mod_client_portal_is_staff()
              or ((select s.messaging_enabled from public.mod_client_portal_site s where s.id)
                  and public.mod_client_portal_can_see(t.contact_id, t.account_id)))));
drop policy if exists "mod_client_portal_messages: staff edit" on public.mod_client_portal_messages;
create policy "mod_client_portal_messages: staff edit" on public.mod_client_portal_messages
  for update to authenticated
  using (public.mod_client_portal_is_staff()) with check (public.mod_client_portal_is_staff());

drop policy if exists "mod_client_portal_reads: own" on public.mod_client_portal_reads;
create policy "mod_client_portal_reads: own" on public.mod_client_portal_reads
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and exists (
    select 1 from public.mod_client_portal_threads t
     where t.id = thread_id and public.mod_client_portal_can_see(t.contact_id, t.account_id)));

do $$
declare
  t text;
begin
  foreach t in array array['threads', 'messages', 'reads', 'accounts', 'contacts', 'attachments', 'form_routes', 'inbound_emails'] loop
    execute format('drop policy if exists "mod_client_portal_%1$s: no anon" on public.mod_client_portal_%1$s', t);
    execute format($p$create policy "mod_client_portal_%1$s: no anon" on public.mod_client_portal_%1$s
      as restrictive for all to authenticated
      using (coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false)
      with check (coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false)$p$, t);
  end loop;
end;
$$;

-- Who wrote it is decided here, not by the client: staff write as staff,
-- everyone else as the client; only staff write internal notes.
create or replace function public.mod_client_portal_message_stamp()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if public.mod_client_portal_internal() then
    return new;
  end if;
  new.author_id := (select auth.uid());
  if public.mod_client_portal_is_staff() then
    new.author_kind := 'staff';
  else
    new.author_kind := 'client';
    new.is_internal := false;
  end if;
  new.channel := 'portal';
  new.created_at := now();
  return new;
end;
$$;

drop trigger if exists mod_client_portal_messages_a_stamp on public.mod_client_portal_messages;
create trigger mod_client_portal_messages_a_stamp
  before insert on public.mod_client_portal_messages
  for each row execute function public.mod_client_portal_message_stamp();

create or replace function public.mod_client_portal_thread_stamp()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if not public.mod_client_portal_internal() then
      new.created_by := (select auth.uid());
    end if;
    new.scope_id := (select a.scope_id from public.mod_crm_contacts a where a.id = new.contact_id);
    if new.account_id is null then
      new.account_id := (select a.account_id from public.mod_crm_contacts a where a.id = new.contact_id);
    end if;
  else
    new.contact_id := old.contact_id;
    new.scope_id := old.scope_id;
    new.created_by := old.created_by;
    new.created_at := old.created_at;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists mod_client_portal_threads_a_stamp on public.mod_client_portal_threads;
create trigger mod_client_portal_threads_a_stamp
  before insert or update on public.mod_client_portal_threads
  for each row execute function public.mod_client_portal_thread_stamp();

-- After a message: thread summary, assignment, notifications, CRM timeline.
create or replace function public.mod_client_portal_on_message()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  t public.mod_client_portal_threads;
  recipient uuid;
  url text;
  domain text := (select inbound_domain from public.mod_client_portal_site where id);
  author text := public.mod_client_portal_person_name(new.author_id);
  prev text;
begin
  select * into t from public.mod_client_portal_threads where id = new.thread_id;

  if not new.is_internal then
    update public.mod_client_portal_threads
       set last_message_at = new.created_at,
           last_message_preview = left(new.body, 200),
           last_message_kind = new.author_kind,
           status = case when new.author_kind = 'client' then 'open' else status end,
           assigned_to = case when new.author_kind = 'client' and assigned_to is null
                              then public.mod_client_portal_pick_owner(t.scope_id)
                              when new.author_kind = 'staff' and assigned_to is null
                              then new.author_id
                              else assigned_to end
     where id = t.id
     returning * into t;
  end if;

  -- The author has read their own message.
  if new.author_id is not null then
    insert into public.mod_client_portal_reads (thread_id, user_id, last_read_at)
    values (t.id, new.author_id, new.created_at)
    on conflict (thread_id, user_id) do update set last_read_at = excluded.last_read_at;
  end if;

  if new.is_internal then
    return null;
  end if;

  if new.author_kind = 'client' then
    if t.assigned_to is not null then
      perform public.mod_notifications_emit(
        _user => t.assigned_to,
        _category => 'client-portal.message.new',
        _title => 'Message from ' || coalesce((select k.name from public.mod_crm_contacts k where k.id = t.contact_id), 'a client'),
        _body => t.subject || ': ' || left(new.body, 240),
        _url => '/a/client-portal/staff/' || t.id,
        _entity_type => 'thread', _entity_id => t.id::text,
        _actor => new.author_id,
        _dedupe_key => 'message:' || new.id,
        _source_module => 'client-portal',
        _payload => jsonb_build_object('email', jsonb_build_object(
          'subject', t.subject, 'text', new.body,
          'action', jsonb_build_object('label', 'Open conversation', 'url', '/a/client-portal/staff/' || t.id))));
    end if;
  else
    recipient := (select k.linked_user_id from public.mod_crm_contacts k where k.id = t.contact_id);
    if recipient is not null and recipient <> new.author_id
       and not exists (select 1 from public.mod_client_portal_contacts pc
                        where pc.contact_id = t.contact_id and pc.status = 'disabled') then
      url := '/a/client-portal/messages/' || t.id;
      perform public.mod_notifications_emit(
        _user => recipient,
        _category => 'client-portal.message.reply',
        _title => author || ' replied',
        _body => t.subject || ': ' || left(new.body, 240),
        _url => url,
        _entity_type => 'thread', _entity_id => t.id::text,
        _actor => new.author_id,
        _dedupe_key => 'message:' || new.id,
        _source_module => 'client-portal',
        _payload => jsonb_strip_nulls(jsonb_build_object('email', jsonb_build_object(
          'subject', t.subject,
          'text', author || ' replied:' || E'\n\n' || new.body,
          'action', jsonb_build_object('label', 'View conversation', 'url', url),
          'replyTo', public.mod_client_portal_reply_address('t', t.id),
          'headers', case when domain is not null then jsonb_build_object(
            'messageId', '<message-' || new.id || '@' || domain || '>',
            'inReplyTo', '<thread-' || t.id || '@' || domain || '>',
            'references', jsonb_build_array('<thread-' || t.id || '@' || domain || '>')) end))));
    end if;
  end if;

  prev := coalesce(current_setting('mod_crm.internal', true), '');
  perform set_config('mod_crm.internal', 'on', true);
  perform public.mod_crm_log_event(
    t.scope_id, 'portal_message',
    case when new.author_kind = 'client' then 'Message in the portal' else 'Replied in the portal' end
      || ': ' || t.subject,
    left(new.body, 500), '/a/client-portal/staff/' || t.id,
    t.contact_id, t.account_id, null, 'client-portal', 'message:' || new.id,
    new.created_at, jsonb_build_object('author', author, 'via', new.channel), null, t.case_id);
  perform set_config('mod_crm.internal', prev, true);
  return null;
exception when others then
  return null;
end;
$$;

drop trigger if exists mod_client_portal_messages_after on public.mod_client_portal_messages;
create trigger mod_client_portal_messages_after
  after insert on public.mod_client_portal_messages
  for each row execute function public.mod_client_portal_on_message();

-- Names for threads (clients can't read CRM contacts or accounts).
create or replace function public.mod_client_portal_contact_name(_contact uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select k.name from public.mod_crm_contacts k
   where k.id = _contact and public.mod_client_portal_can_see(k.id, k.account_id);
$$;

create or replace function public.mod_client_portal_account_name(_account uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select a.name from public.mod_crm_accounts a
   where a.id = _account
     and (public.mod_client_portal_is_staff()
          or exists (select 1 from public.mod_client_portal_identity() i where a.id = any(i.account_ids)));
$$;

-- Threads with unread counts, for the client's Messages page and the staff
-- inbox (RLS decides which threads; this adds per-caller unread counts).
create or replace function public.mod_client_portal_threads_with_unread(
  _status text default null, _limit int default 50, _offset int default 0
)
returns table (
  id uuid, subject text, status text, contact_id uuid, contact_name text,
  account_id uuid, account_name text, assigned_to uuid, case_id uuid,
  last_message_at timestamptz, last_message_preview text, last_message_kind text,
  unread int, created_at timestamptz
)
language sql
stable
set search_path = ''
as $$
  select t.id, t.subject, t.status, t.contact_id,
         public.mod_client_portal_contact_name(t.contact_id),
         t.account_id, public.mod_client_portal_account_name(t.account_id),
         t.assigned_to, t.case_id, t.last_message_at, t.last_message_preview, t.last_message_kind,
         (select count(*)::int from public.mod_client_portal_messages m
           where m.thread_id = t.id and m.deleted_at is null
             and m.created_at > coalesce((select r.last_read_at from public.mod_client_portal_reads r
                                           where r.thread_id = t.id and r.user_id = (select auth.uid())),
                                         '-infinity'::timestamptz)
             and (m.author_id is distinct from (select auth.uid()))),
         t.created_at
    from public.mod_client_portal_threads t
   where (_status is null or t.status = _status)
   order by t.last_message_at desc
   limit greatest(1, least(coalesce(_limit, 50), 200)) offset greatest(0, coalesce(_offset, 0));
$$;

-- Staff: turn a conversation into a CRM case (the thread links to it).
create or replace function public.mod_client_portal_thread_to_case(_thread uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  t public.mod_client_portal_threads;
  body text;
  new_id uuid;
  num text;
begin
  if not public.mod_client_portal_is_staff() then
    raise exception 'Only staff create cases from conversations.' using errcode = '42501';
  end if;
  select * into t from public.mod_client_portal_threads where id = _thread;
  if not found then
    raise exception 'Conversation not found' using errcode = 'P0002';
  end if;
  if t.case_id is not null then
    return jsonb_build_object('id', t.case_id,
      'case_number', (select c.case_number from public.mod_crm_cases c where c.id = t.case_id));
  end if;
  select string_agg(
           case m.author_kind when 'client' then 'Client' else public.mod_client_portal_person_name(m.author_id) end
           || ' (' || to_char(m.created_at, 'YYYY-MM-DD HH24:MI') || '):' || E'\n' || m.body,
           E'\n\n' order by m.created_at)
    into body
    from public.mod_client_portal_messages m
   where m.thread_id = t.id and not m.is_internal and m.deleted_at is null;
  insert into public.mod_crm_cases (scope_id, subject, description, origin, contact_id, account_id)
  values (t.scope_id, left(t.subject, 255), left(body, 32000), 'Portal', t.contact_id, t.account_id)
  returning id, case_number into new_id, num;
  update public.mod_client_portal_threads set case_id = new_id where id = t.id;
  return jsonb_build_object('id', new_id, 'case_number', num);
end;
$$;

-- ============================================================================
-- Quotes (linked to CRM opportunities)
-- ============================================================================

create sequence if not exists public.mod_client_portal_quote_number_seq start 1001;

create table if not exists public.mod_client_portal_quotes (
  id uuid primary key default gen_random_uuid(),
  scope_id uuid not null references public.mod_crm_settings (scope_id) on delete cascade,
  number text not null unique default ('Q-' || lpad(nextval('public.mod_client_portal_quote_number_seq')::text, 5, '0')),
  opportunity_id uuid references public.mod_crm_opportunities (id) on delete set null,
  account_id uuid references public.mod_crm_accounts (id) on delete set null,
  contact_id uuid not null references public.mod_crm_contacts (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 200),
  status text not null default 'draft' check (status in ('draft', 'sent', 'accepted', 'declined', 'expired')),
  currency text not null default 'USD' check (currency ~ '^[A-Z]{3}$'),
  valid_until date,
  subtotal numeric(18, 2) not null default 0,
  discount numeric(18, 2) not null default 0 check (discount >= 0),
  tax_rate numeric(6, 3) not null default 0 check (tax_rate between 0 and 100),
  total numeric(18, 2) not null default 0,
  notes text,
  terms text,
  sent_at timestamptz,
  responded_at timestamptz,
  accepted_by_name text,
  decline_reason text,
  created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists mod_client_portal_quotes_contact_idx on public.mod_client_portal_quotes (contact_id);
create index if not exists mod_client_portal_quotes_account_idx on public.mod_client_portal_quotes (account_id);

create table if not exists public.mod_client_portal_quote_lines (
  id uuid primary key default gen_random_uuid(),
  quote_id uuid not null references public.mod_client_portal_quotes (id) on delete cascade,
  position int not null default 0,
  description text not null check (char_length(description) between 1 and 500),
  quantity numeric(18, 2) not null default 1 check (quantity > 0),
  unit_price numeric(18, 2) not null default 0,
  amount numeric(18, 2) generated always as (round(quantity * unit_price, 2)) stored
);
create index if not exists mod_client_portal_quote_lines_quote_idx on public.mod_client_portal_quote_lines (quote_id, position);

alter table public.mod_client_portal_quotes enable row level security;
alter table public.mod_client_portal_quote_lines enable row level security;

drop policy if exists "mod_client_portal_quotes: read" on public.mod_client_portal_quotes;
create policy "mod_client_portal_quotes: read" on public.mod_client_portal_quotes
  for select to authenticated using (
    public.mod_client_portal_is_staff()
    or (status <> 'draft' and public.mod_client_portal_can_see(contact_id, account_id)));
drop policy if exists "mod_client_portal_quotes: staff write" on public.mod_client_portal_quotes;
create policy "mod_client_portal_quotes: staff write" on public.mod_client_portal_quotes
  for all to authenticated
  using (public.mod_client_portal_is_staff()) with check (public.mod_client_portal_is_staff());

drop policy if exists "mod_client_portal_quote_lines: read" on public.mod_client_portal_quote_lines;
create policy "mod_client_portal_quote_lines: read" on public.mod_client_portal_quote_lines
  for select to authenticated using (exists (
    select 1 from public.mod_client_portal_quotes q where q.id = quote_id));
drop policy if exists "mod_client_portal_quote_lines: staff write" on public.mod_client_portal_quote_lines;
create policy "mod_client_portal_quote_lines: staff write" on public.mod_client_portal_quote_lines
  for all to authenticated
  using (public.mod_client_portal_is_staff()
         and exists (select 1 from public.mod_client_portal_quotes q where q.id = quote_id and q.status = 'draft'))
  with check (public.mod_client_portal_is_staff()
              and exists (select 1 from public.mod_client_portal_quotes q where q.id = quote_id and q.status = 'draft'));

do $$
declare
  t text;
begin
  foreach t in array array['quotes', 'quote_lines'] loop
    execute format('drop policy if exists "mod_client_portal_%1$s: no anon" on public.mod_client_portal_%1$s', t);
    execute format($p$create policy "mod_client_portal_%1$s: no anon" on public.mod_client_portal_%1$s
      as restrictive for all to authenticated
      using (coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false)
      with check (coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false)$p$, t);
  end loop;
end;
$$;

create or replace function public.mod_client_portal_quote_stamp()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.mod_client_portal_site;
begin
  select * into s from public.mod_client_portal_site where id;
  if tg_op = 'INSERT' then
    new.scope_id := (select k.scope_id from public.mod_crm_contacts k where k.id = new.contact_id);
    new.account_id := coalesce(new.account_id,
      (select o.account_id from public.mod_crm_opportunities o where o.id = new.opportunity_id),
      (select k.account_id from public.mod_crm_contacts k where k.id = new.contact_id));
    new.currency := coalesce(nullif(new.currency, 'USD'), s.quote_currency);
    new.terms := coalesce(new.terms, s.quote_terms);
    new.status := 'draft';
  else
    new.scope_id := old.scope_id;
    new.number := old.number;
    new.created_by := old.created_by;
    new.created_at := old.created_at;
    -- Sent quotes are frozen; only the response RPC and expiry change them.
    if old.status <> 'draft' and not public.mod_client_portal_internal() then
      raise exception 'Only draft quotes can be edited.' using errcode = '23514';
    end if;
  end if;
  new.total := round(greatest(new.subtotal - new.discount, 0) * (1 + new.tax_rate / 100), 2);
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists mod_client_portal_quotes_a_stamp on public.mod_client_portal_quotes;
create trigger mod_client_portal_quotes_a_stamp
  before insert or update on public.mod_client_portal_quotes
  for each row execute function public.mod_client_portal_quote_stamp();

create or replace function public.mod_client_portal_quote_lines_total()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  qid uuid := coalesce(new.quote_id, old.quote_id);
begin
  update public.mod_client_portal_quotes q
     set subtotal = coalesce((select sum(l.amount) from public.mod_client_portal_quote_lines l where l.quote_id = qid), 0)
   where q.id = qid;
  return null;
end;
$$;

drop trigger if exists mod_client_portal_quote_lines_total on public.mod_client_portal_quote_lines;
create trigger mod_client_portal_quote_lines_total
  after insert or update or delete on public.mod_client_portal_quote_lines
  for each row execute function public.mod_client_portal_quote_lines_total();

-- Staff: send a draft quote to the client.
create or replace function public.mod_client_portal_send_quote(_quote uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  q public.mod_client_portal_quotes;
  recipient uuid;
  url text;
begin
  if not public.mod_client_portal_is_staff() then
    raise exception 'Only staff send quotes.' using errcode = '42501';
  end if;
  select * into q from public.mod_client_portal_quotes where id = _quote;
  if not found then
    raise exception 'Quote not found' using errcode = 'P0002';
  end if;
  if q.status <> 'draft' then
    raise exception 'This quote was already sent.' using errcode = '23514';
  end if;
  if not exists (select 1 from public.mod_client_portal_quote_lines l where l.quote_id = q.id) then
    raise exception 'Add at least one line before sending.' using errcode = '23514';
  end if;
  perform set_config('mod_client_portal.internal', 'on', true);
  update public.mod_client_portal_quotes
     set status = 'sent', sent_at = now(),
         valid_until = coalesce(valid_until, current_date
           + (select s.quote_valid_days from public.mod_client_portal_site s where s.id))
   where id = q.id
  returning * into q;
  perform set_config('mod_client_portal.internal', '', true);

  recipient := (select k.linked_user_id from public.mod_crm_contacts k where k.id = q.contact_id);
  url := '/a/client-portal/quotes/' || q.id;
  -- Notifying someone else from a definer function (not a trigger) needs the
  -- contract's flag.
  perform set_config('mod_notifications.emit', 'on', true);
  if recipient is not null then
    perform public.mod_notifications_emit(
      _user => recipient,
      _category => 'client-portal.quote.sent',
      _title => 'Quote ' || q.number || ': ' || q.title,
      _body => 'Total ' || q.currency || ' ' || to_char(q.total, 'FM999,999,990.00')
               || coalesce(', valid until ' || to_char(q.valid_until, 'Mon DD, YYYY'), ''),
      _url => url,
      _entity_type => 'quote', _entity_id => q.id::text,
      _actor => (select auth.uid()),
      _dedupe_key => 'quote-sent:' || q.id,
      _source_module => 'client-portal',
      _payload => jsonb_build_object('email', jsonb_build_object(
        'subject', 'Quote ' || q.number || ': ' || q.title,
        'text', 'You have a new quote to review.',
        'action', jsonb_build_object('label', 'Review quote', 'url', url))));
  end if;
  perform set_config('mod_notifications.emit', '', true);
  perform set_config('mod_crm.internal', 'on', true);
  perform public.mod_crm_log_event(
    q.scope_id, 'portal_quote', 'Sent quote ' || q.number, q.title, url,
    q.contact_id, q.account_id, null, 'client-portal', 'quote-sent:' || q.id,
    now(), jsonb_build_object('total', q.total, 'currency', q.currency), q.opportunity_id, null);
  perform set_config('mod_crm.internal', '', true);
  return to_jsonb(q);
end;
$$;

-- Client: accept (with their typed name) or decline a sent quote.
create or replace function public.mod_client_portal_respond_quote(
  _quote uuid, _accept boolean, _name text default null, _reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  q public.mod_client_portal_quotes;
  me record;
  stage text := (select s.quote_accept_stage from public.mod_client_portal_site s where s.id);
  prev text;
begin
  perform public.mod_client_portal_assert_client();
  select * into me from public.mod_client_portal_identity();
  select * into q from public.mod_client_portal_quotes x
   where x.id = _quote and x.status <> 'draft'
     and (x.contact_id = me.contact_id
          or (me.visibility = 'account' and x.account_id = any(me.account_ids)));
  if not found then
    raise exception 'Quote not found' using errcode = 'P0002';
  end if;
  if q.status <> 'sent' then
    raise exception 'This quote was already %.', q.status using errcode = '23514';
  end if;
  if q.valid_until is not null and q.valid_until < current_date then
    perform set_config('mod_client_portal.internal', 'on', true);
    update public.mod_client_portal_quotes set status = 'expired' where id = q.id;
    perform set_config('mod_client_portal.internal', '', true);
    raise exception 'This quote has expired.' using errcode = '23514';
  end if;
  if _accept and char_length(btrim(coalesce(_name, ''))) < 2 then
    raise exception 'Type your full name to accept.' using errcode = '23514';
  end if;

  perform set_config('mod_client_portal.internal', 'on', true);
  update public.mod_client_portal_quotes
     set status = case when _accept then 'accepted' else 'declined' end,
         responded_at = now(),
         accepted_by_name = case when _accept then btrim(_name) end,
         decline_reason = case when not _accept then nullif(btrim(coalesce(_reason, '')), '') end
   where id = q.id
  returning * into q;

  prev := public.mod_client_portal_crm_internal(true);
  if _accept and q.opportunity_id is not null and stage is not null then
    update public.mod_crm_opportunities set stage_name = stage
     where id = q.opportunity_id and not is_closed;
  end if;
  perform public.mod_crm_log_event(
    q.scope_id, 'portal_quote',
    (case when _accept then 'Accepted' else 'Declined' end) || ' quote ' || q.number,
    case when _accept then 'Accepted by ' || q.accepted_by_name else q.decline_reason end,
    '/a/client-portal/staff/quotes/' || q.id, q.contact_id, q.account_id, null,
    'client-portal', 'quote-response:' || q.id, now(),
    jsonb_build_object('total', q.total, 'currency', q.currency), q.opportunity_id, null);
  perform set_config('mod_crm.internal', prev, true);
  perform set_config('mod_client_portal.internal', '', true);

  if q.created_by is not null then
    perform set_config('mod_notifications.emit', 'on', true);
    perform public.mod_notifications_emit(
      _user => q.created_by,
      _category => 'client-portal.quote.responded',
      _title => 'Quote ' || q.number || ' ' || q.status,
      _body => q.title || case when _accept then ' — accepted by ' || q.accepted_by_name
                               else coalesce(' — ' || q.decline_reason, '') end,
      _url => '/a/client-portal/staff/quotes/' || q.id,
      _entity_type => 'quote', _entity_id => q.id::text,
      _dedupe_key => 'quote-response:' || q.id,
      _source_module => 'client-portal');
    perform set_config('mod_notifications.emit', '', true);
  end if;
  return to_jsonb(q);
end;
$$;

-- ============================================================================
-- Form submissions → CRM (called by the forms server route as the client,
-- after it stored the Payload form-submission)
-- ============================================================================

create or replace function public.mod_client_portal_submit_form(
  _form_id text, _form_title text, _answers jsonb, _submission_id text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me record;
  r public.mod_client_portal_form_routes;
  k record;
  summary text;
  title text;
  prev text;
  new_id uuid;
  num text;
  stage text;
  result jsonb;
begin
  perform public.mod_client_portal_assert_client();
  if not (select forms_enabled from public.mod_client_portal_site where id) then
    raise exception 'Forms are turned off.' using errcode = '42501';
  end if;
  select * into me from public.mod_client_portal_identity();
  select * into r from public.mod_client_portal_form_routes where form_id = _form_id and show_in_portal;
  if not found then
    raise exception 'Form not found' using errcode = 'P0002';
  end if;
  if jsonb_typeof(_answers) <> 'array' then
    raise exception 'Answers must be a list' using errcode = '22023';
  end if;
  select string_agg((a ->> 'label') || ': ' || coalesce(a ->> 'value', ''), E'\n')
    into summary from jsonb_array_elements(_answers) a;
  title := left(coalesce(nullif(btrim(r.title), ''), nullif(btrim(_form_title), ''), 'Form submission'), 200);
  select c.name, c.email, c.account_id into k from public.mod_crm_contacts c where c.id = me.contact_id;

  perform set_config('mod_client_portal.internal', 'on', true);
  prev := public.mod_client_portal_crm_internal(true);
  if r.action = 'case' then
    insert into public.mod_crm_cases (scope_id, owner_id, subject, description, type, priority, origin,
                                      contact_id, supplied_name, supplied_email)
    values (me.scope_id, public.mod_client_portal_pick_owner(me.scope_id), title, left(summary, 32000),
            r.case_type, r.case_priority, 'Portal', me.contact_id, k.name, k.email)
    returning id, case_number into new_id, num;
    result := jsonb_build_object('kind', 'case', 'id', new_id, 'case_number', num);
  elsif r.action = 'opportunity' then
    stage := coalesce(r.opportunity_stage, (
      select p.value from public.mod_crm_picklist_values p
       where p.scope_id = me.scope_id and p.object = 'opportunity' and p.field = 'stage_name'
         and p.is_active and not p.is_closed
       order by p.sort_order limit 1), 'Qualify');
    insert into public.mod_crm_opportunities (scope_id, owner_id, name, account_id, contact_id,
                                              close_date, stage_name, lead_source, description)
    values (me.scope_id, public.mod_client_portal_pick_owner(me.scope_id),
            left(title || ' — ' || coalesce((select a.name from public.mod_crm_accounts a where a.id = k.account_id), k.name), 120),
            k.account_id, me.contact_id, current_date + 30, stage, 'Web', left(summary, 32000))
    returning id into new_id;
    result := jsonb_build_object('kind', 'opportunity', 'id', new_id);
  else
    result := jsonb_build_object('kind', 'store');
  end if;
  perform public.mod_crm_log_event(
    me.scope_id, 'form_submitted', 'Submitted "' || title || '" in the portal', left(summary, 2000),
    case r.action when 'case' then '/a/crm/cases/' || new_id
                  when 'opportunity' then '/a/crm/opportunities/' || new_id end,
    me.contact_id, k.account_id, null, 'client-portal',
    'form:' || coalesce(_submission_id, gen_random_uuid()::text), now(),
    jsonb_build_object('form_id', _form_id, 'submission_id', _submission_id),
    case when r.action = 'opportunity' then new_id end,
    case when r.action = 'case' then new_id end);
  perform set_config('mod_crm.internal', prev, true);
  perform set_config('mod_client_portal.internal', '', true);
  return result;
end;
$$;

-- ============================================================================
-- Inbound email (service role only: the inbound route verified the webhook)
-- ============================================================================

create or replace function public.mod_client_portal_apply_inbound_email(
  _provider text,
  _message_id text,
  _from text,
  _from_name text,
  _to text[],
  _subject text,
  _text text,
  _full_text text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.mod_client_portal_site;
  log_id uuid;
  t_kind text;
  t_id uuid;
  addr text;
  sender text := lower(btrim(coalesce(_from, '')));
  c public.mod_crm_cases;
  t public.mod_client_portal_threads;
  contact record;
  prev text;
  outcome jsonb;
begin
  if coalesce((select auth.role()), '') in ('authenticated', 'anon') then
    raise exception 'internal client portal function' using errcode = '42501';
  end if;
  select * into s from public.mod_client_portal_site where id;

  insert into public.mod_client_portal_inbound_emails (message_id, provider, from_address, to_addresses, subject, status)
  values (coalesce(nullif(btrim(_message_id), ''), 'no-id:' || gen_random_uuid()), _provider, sender,
          coalesce(_to, '{}'), left(_subject, 500), 'ignored')
  on conflict (message_id) do nothing
  returning id into log_id;
  if log_id is null then
    return jsonb_build_object('status', 'duplicate');
  end if;

  if not s.reply_by_email then
    outcome := jsonb_build_object('status', 'ignored', 'reason', 'reply by email is off');
  elsif char_length(btrim(coalesce(_text, ''))) = 0 then
    outcome := jsonb_build_object('status', 'ignored', 'reason', 'empty message');
  else
    foreach addr in array coalesce(_to, '{}') loop
      select r.kind, r.id into t_kind, t_id from public.mod_client_portal_parse_reply_address(addr) r;
      exit when t_kind is not null;
    end loop;

    perform set_config('mod_client_portal.internal', 'on', true);
    prev := public.mod_client_portal_crm_internal(true);

    if t_kind = 'c' then
      select * into c from public.mod_crm_cases where id = t_id and deleted_at is null;
      select k.id, k.linked_user_id, k.email, k.account_id into contact
        from public.mod_crm_contacts k where k.id = c.contact_id;
      if c.id is null then
        outcome := jsonb_build_object('status', 'rejected', 'reason', 'case not found');
      elsif sender is distinct from lower(contact.email)
            and sender is distinct from (select lower(p.email) from public.profiles p where p.id = contact.linked_user_id) then
        outcome := jsonb_build_object('status', 'rejected', 'reason', 'sender is not the case contact');
      else
        insert into public.mod_crm_case_comments (scope_id, case_id, comment_body, is_published, origin, created_by)
        values (c.scope_id, c.id, left(btrim(_text), 4000), true, 'email', contact.linked_user_id);
        insert into public.mod_crm_email_messages
          (scope_id, case_id, contact_id, account_id, subject, text_body, from_name, from_address,
           to_address, incoming, status, message_date, message_identifier, source, email_kind)
        values (c.scope_id, c.id, contact.id, c.account_id, left(_subject, 500),
                left(coalesce(_full_text, _text), 100000), _from_name, sender,
                array_to_string(_to, ', '), true, '0', now(), _message_id, 'inbound', 'case_reply');
        perform public.mod_client_portal_after_client_reply(c.id);
        outcome := jsonb_build_object('status', 'applied', 'kind', 'case', 'id', c.id);
      end if;
    elsif t_kind = 't' then
      select * into t from public.mod_client_portal_threads where id = t_id;
      select k.id, k.linked_user_id, k.email into contact
        from public.mod_crm_contacts k where k.id = t.contact_id;
      if t.id is null then
        outcome := jsonb_build_object('status', 'rejected', 'reason', 'conversation not found');
      elsif sender is distinct from lower(contact.email)
            and sender is distinct from (select lower(p.email) from public.profiles p where p.id = contact.linked_user_id) then
        outcome := jsonb_build_object('status', 'rejected', 'reason', 'sender is not the conversation''s contact');
      else
        insert into public.mod_client_portal_messages (thread_id, author_id, author_kind, body, channel, message_identifier)
        values (t.id, contact.linked_user_id, 'client', left(btrim(_text), 8000), 'email', _message_id);
        outcome := jsonb_build_object('status', 'applied', 'kind', 'thread', 'id', t.id);
      end if;
    elsif s.email_to_case then
      -- No token: a new case from a known contact (Email-to-Case).
      select k.id, k.scope_id, k.name, k.account_id into contact
        from public.mod_crm_contacts k
       where k.scope_id = public.mod_crm_company_scope() and lower(k.email) = sender and k.deleted_at is null
       order by k.linked_user_id is null, k.created_at limit 1;
      if contact.id is null then
        outcome := jsonb_build_object('status', 'rejected', 'reason', 'unknown sender');
      else
        insert into public.mod_crm_cases (scope_id, owner_id, subject, description, origin, contact_id,
                                          supplied_name, supplied_email)
        values (contact.scope_id, public.mod_client_portal_pick_owner(contact.scope_id),
                left(coalesce(nullif(btrim(_subject), ''), 'Email from ' || sender), 255),
                left(btrim(_text), 32000), 'Email', contact.id, coalesce(_from_name, contact.name), sender)
        returning * into c;
        insert into public.mod_crm_email_messages
          (scope_id, case_id, contact_id, account_id, subject, text_body, from_name, from_address,
           to_address, incoming, status, message_date, message_identifier, source, email_kind)
        values (c.scope_id, c.id, contact.id, c.account_id, left(_subject, 500),
                left(coalesce(_full_text, _text), 100000), _from_name, sender,
                array_to_string(_to, ', '), true, '0', now(), _message_id, 'inbound', 'case_new');
        outcome := jsonb_build_object('status', 'applied', 'kind', 'new_case', 'id', c.id);
      end if;
    else
      outcome := jsonb_build_object('status', 'rejected', 'reason', 'no valid reply address');
    end if;

    perform set_config('mod_crm.internal', prev, true);
    perform set_config('mod_client_portal.internal', '', true);
  end if;

  update public.mod_client_portal_inbound_emails
     set status = outcome ->> 'status',
         reason = outcome ->> 'reason',
         routed_kind = outcome ->> 'kind',
         routed_id = (outcome ->> 'id')::uuid
   where id = log_id;
  return outcome;
end;
$$;
