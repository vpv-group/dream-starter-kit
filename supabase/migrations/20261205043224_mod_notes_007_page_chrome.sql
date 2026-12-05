-- Notes page chrome: cover, place/tags/link, lock, comment reactions,
-- per-user comment read cursor, and version snapshots for history.

alter table public.mod_notes_items
  add column if not exists cover_url text;

alter table public.mod_notes_items
  add column if not exists place text;

alter table public.mod_notes_items
  add column if not exists tags text[] not null default '{}'::text[];

alter table public.mod_notes_items
  add column if not exists link_url text;

alter table public.mod_notes_items
  add column if not exists locked_by uuid references public.profiles (id) on delete set null;

alter table public.mod_notes_items
  add column if not exists locked_at timestamptz;

comment on column public.mod_notes_items.cover_url is
  'Optional full-bleed cover image URL for the note page.';
comment on column public.mod_notes_items.place is
  'Notion-style Place property (free text).';
comment on column public.mod_notes_items.tags is
  'Notion-style Tags property.';
comment on column public.mod_notes_items.link_url is
  'Notion-style URL property.';
comment on column public.mod_notes_items.locked_by is
  'Staff/partner who locked the page (hides editor toolbars).';

alter table public.mod_notes_comments
  add column if not exists reactions jsonb not null default '{}'::jsonb;

comment on column public.mod_notes_comments.reactions is
  'Map of emoji → array of profile ids who reacted.';

create table if not exists public.mod_notes_note_reads (
  user_id uuid not null references public.profiles (id) on delete cascade,
  note_id uuid not null references public.mod_notes_items (id) on delete cascade,
  comments_seen_at timestamptz not null default now(),
  primary key (user_id, note_id)
);

alter table public.mod_notes_note_reads enable row level security;

drop policy if exists "mod_notes_note_reads: own" on public.mod_notes_note_reads;
create policy "mod_notes_note_reads: own"
  on public.mod_notes_note_reads for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists "mod_notes_note_reads: no anon" on public.mod_notes_note_reads;
create policy "mod_notes_note_reads: no anon"
  on public.mod_notes_note_reads as restrictive for all to authenticated
  using (not coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false));

create table if not exists public.mod_notes_versions (
  id uuid primary key default gen_random_uuid(),
  note_id uuid not null references public.mod_notes_items (id) on delete cascade,
  workspace_id uuid not null references public.mod_notes_workspaces (id) on delete cascade,
  title text not null,
  content jsonb not null default '[]'::jsonb,
  icon text,
  cover_url text,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists mod_notes_versions_note_idx
  on public.mod_notes_versions (note_id, created_at desc);

alter table public.mod_notes_versions enable row level security;

drop policy if exists "mod_notes_versions: workspace" on public.mod_notes_versions;
create policy "mod_notes_versions: workspace"
  on public.mod_notes_versions for all to authenticated
  using (workspace_id = any (public.mod_notes_my_workspace_ids()))
  with check (workspace_id = any (public.mod_notes_my_workspace_ids()));

drop policy if exists "mod_notes_versions: no anon" on public.mod_notes_versions;
create policy "mod_notes_versions: no anon"
  on public.mod_notes_versions as restrictive for all to authenticated
  using (not coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false));
