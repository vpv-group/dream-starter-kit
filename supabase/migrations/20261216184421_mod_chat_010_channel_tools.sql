-- AI Chat 1.8.3 · verified channel contacts and reply-code confirmations.
--
-- 1. mod_chat_channel_contacts.verified_at / verified_by — a contact is
--    verified once the person proved they own it: the web shows a 6-digit
--    code, and the person sends that code FROM the channel identity (phone
--    number, Slack user). Only verified contacts in 1:1 threads get the tools
--    other modules give AI Chat.
-- 2. mod_chat_channel_codes — those link codes: bound to the signed-in user,
--    the channel and the contact key; only a salted sha256 of the code is
--    kept, for 10 minutes, single use.
-- 3. mod_chat_pending_tool_calls — a tool that changes something, asked for
--    in a channel chat, waits here until the person replies with its 6-digit
--    code (salted sha256 only, 10 minutes, single use).
--
-- All three tables are server-only, like the other channel tables: RLS on,
-- no permissive policy (anon/authenticated read and write nothing), written
-- with the service-role client. A restrictive "no anon" policy is added as
-- on the module's other tables.
--
-- Expand-only and reattach-friendly (if not exists).

alter table public.mod_chat_channel_contacts
  add column if not exists verified_at timestamptz,
  add column if not exists verified_by text;

create table if not exists public.mod_chat_channel_codes (
  id uuid primary key default gen_random_uuid(),
  channel text not null,
  contact_key text not null,
  user_id uuid not null references public.profiles (id) on delete cascade,
  code_salt text not null,
  code_hash text not null,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);

comment on table public.mod_chat_channel_codes is
  'AI Chat channel link codes (hashed, 10 minutes, single use). Server-only (service role).';

create index if not exists mod_chat_channel_codes_contact_idx
  on public.mod_chat_channel_codes (channel, contact_key, expires_at desc);
create index if not exists mod_chat_channel_codes_user_idx
  on public.mod_chat_channel_codes (user_id);

alter table public.mod_chat_channel_codes enable row level security;

drop policy if exists "mod_chat_channel_codes: no anon" on public.mod_chat_channel_codes;
create policy "mod_chat_channel_codes: no anon"
  on public.mod_chat_channel_codes as restrictive for all to authenticated
  using (coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false)
  with check (coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false);

create table if not exists public.mod_chat_pending_tool_calls (
  id uuid primary key default gen_random_uuid(),
  thread_id uuid references public.mod_chat_threads (id) on delete cascade,
  channel text not null,
  contact_key text not null,
  user_id uuid not null references public.profiles (id) on delete cascade,
  provider text not null,
  tool_name text not null,
  input jsonb not null default '{}'::jsonb,
  summary text not null default '',
  code_salt text not null,
  code_hash text not null,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);

comment on table public.mod_chat_pending_tool_calls is
  'AI Chat tool calls from a channel chat waiting for the person''s reply code. Server-only (service role).';

create index if not exists mod_chat_pending_tool_calls_contact_idx
  on public.mod_chat_pending_tool_calls (channel, contact_key, expires_at desc);
create index if not exists mod_chat_pending_tool_calls_thread_idx
  on public.mod_chat_pending_tool_calls (thread_id);
create index if not exists mod_chat_pending_tool_calls_user_idx
  on public.mod_chat_pending_tool_calls (user_id);

alter table public.mod_chat_pending_tool_calls enable row level security;

drop policy if exists "mod_chat_pending_tool_calls: no anon" on public.mod_chat_pending_tool_calls;
create policy "mod_chat_pending_tool_calls: no anon"
  on public.mod_chat_pending_tool_calls as restrictive for all to authenticated
  using (coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false)
  with check (coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false);
