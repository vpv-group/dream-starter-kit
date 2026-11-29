-- AI Chat 1.3 · knowledge index + paywall activity.
--
-- 1. mod_chat_content_chunks — the semantic index of the CMS content the chat
--    may answer from (staff choose the collections on Modules → AI Chat →
--    Knowledge). Each published document is split into passages and embedded
--    through the AI Gateway; each passage keeps its document's access level so
--    retrieval can gate premium/members content per viewer. Server-only: RLS
--    is on with no policies, so anon/authenticated read nothing. The
--    indexer and the chat's retrieval use the service-role client (golden
--    rule #2), because a non-premium viewer's turn still needs to know that a
--    premium passage matched (to answer at summary level and link to it).
-- 2. mod_chat_match_content() — cosine-similarity search over the index.
--    SECURITY INVOKER: called by anyone but service_role it sees no rows.
-- 3. mod_chat_paywall_events — what the chat paywall did (blocked a turn,
--    answered from gated content, an upgrade click, a conversion). Members
--    insert their own rows; staff see totals on the module page (service-role
--    counts, numbers only).
-- 4. The indexer runs every 5 minutes through the kit's scheduler.
--
-- Reattach-friendly (if not exists / or replace).

create table if not exists public.mod_chat_content_chunks (
  id uuid primary key default gen_random_uuid(),
  collection text not null,
  doc_id text not null,
  chunk_index integer not null,
  title text not null default '',
  url text,
  access_level text not null default 'public'
    check (access_level in ('public', 'members', 'premium')),
  content text not null,
  embedding extensions.vector(1536) not null,
  source_updated_at timestamptz,
  indexed_at timestamptz not null default now(),
  unique (collection, doc_id, chunk_index)
);

comment on table public.mod_chat_content_chunks is
  'AI Chat knowledge index: embedded passages of CMS content. Server-only (service role).';

create index if not exists mod_chat_content_chunks_embedding_idx
  on public.mod_chat_content_chunks
  using hnsw (embedding extensions.vector_cosine_ops);

-- No policies on purpose: only the service role (which bypasses RLS) reads
-- or writes the index.
alter table public.mod_chat_content_chunks enable row level security;

create or replace function public.mod_chat_match_content(
  query_embedding extensions.vector(1536),
  match_count integer default 8,
  min_similarity double precision default 0.25
)
returns table (
  id uuid,
  collection text,
  doc_id text,
  title text,
  url text,
  access_level text,
  content text,
  similarity double precision
)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    c.id,
    c.collection,
    c.doc_id,
    c.title,
    c.url,
    c.access_level,
    c.content,
    1 - (c.embedding operator(extensions.<=>) query_embedding) as similarity
  from public.mod_chat_content_chunks c
  where 1 - (c.embedding operator(extensions.<=>) query_embedding) >= min_similarity
  order by c.embedding operator(extensions.<=>) query_embedding
  limit least(greatest(match_count, 1), 50);
$$;


create table if not exists public.mod_chat_paywall_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null
    check (kind in ('blocked_hard', 'blocked_metered', 'gated_answer', 'cta_click', 'converted')),
  detail text,
  created_at timestamptz not null default now()
);

comment on table public.mod_chat_paywall_events is
  'AI Chat paywall activity, for the conversion numbers on the module page.';

create index if not exists mod_chat_paywall_events_user_kind_idx
  on public.mod_chat_paywall_events (user_id, kind, created_at desc);
create index if not exists mod_chat_paywall_events_created_idx
  on public.mod_chat_paywall_events (created_at);

alter table public.mod_chat_paywall_events enable row level security;

drop policy if exists "mod_chat_paywall_events: insert own" on public.mod_chat_paywall_events;
create policy "mod_chat_paywall_events: insert own"
  on public.mod_chat_paywall_events for insert to authenticated
  with check (user_id = (select auth.uid()));

drop policy if exists "mod_chat_paywall_events: read own" on public.mod_chat_paywall_events;
create policy "mod_chat_paywall_events: read own"
  on public.mod_chat_paywall_events for select to authenticated
  using (user_id = (select auth.uid()));

-- Anonymous sessions never reach the chat (like the other chat tables).
drop policy if exists "mod_chat_paywall_events: no anon" on public.mod_chat_paywall_events;
create policy "mod_chat_paywall_events: no anon"
  on public.mod_chat_paywall_events as restrictive for all to authenticated
  using (coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false)
  with check (coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false);

select public.kit_register_app_schedule(
  'mod-chat-index-content',
  '*/5 * * * *',
  '/api/mod/chat/cron/index'
);
