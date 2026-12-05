-- dream:expand Page analytics: view tracking, updated_by, and activity timeline.

alter table public.mod_notes_items
  add column if not exists updated_by uuid references public.profiles (id) on delete set null;

comment on column public.mod_notes_items.updated_by is
  'Profile that last edited the note (set by mod_notes_item_before).';

alter table public.mod_notes_note_reads
  add column if not exists last_viewed_at timestamptz not null default now(),
  add column if not exists view_count integer not null default 1;

comment on column public.mod_notes_note_reads.last_viewed_at is
  'Most recent time this user opened the note.';
comment on column public.mod_notes_note_reads.view_count is
  'How many times this user has opened the note.';

-- Workspace members can read view rows for notes they can access; writes stay own-row.
drop policy if exists "mod_notes_note_reads: own" on public.mod_notes_note_reads;
drop policy if exists "mod_notes_note_reads: select workspace" on public.mod_notes_note_reads;
drop policy if exists "mod_notes_note_reads: write own" on public.mod_notes_note_reads;

create policy "mod_notes_note_reads: select workspace"
  on public.mod_notes_note_reads for select to authenticated
  using (
    exists (
      select 1
        from public.mod_notes_items n
       where n.id = note_id
         and n.workspace_id = any (public.mod_notes_my_workspace_ids())
         and (
           n.visibility = 'workspace'
           or n.created_by = (select auth.uid())
           or public.mod_notes_is_staff()
         )
    )
  );

create policy "mod_notes_note_reads: write own"
  on public.mod_notes_note_reads for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create table if not exists public.mod_notes_activity (
  id uuid primary key default gen_random_uuid(),
  note_id uuid not null references public.mod_notes_items (id) on delete cascade,
  workspace_id uuid not null references public.mod_notes_workspaces (id) on delete cascade,
  actor_id uuid references public.profiles (id) on delete set null,
  kind text not null check (kind in ('created', 'viewed', 'edited')),
  created_at timestamptz not null default now()
);

create index if not exists mod_notes_activity_note_idx
  on public.mod_notes_activity (note_id, created_at desc);

alter table public.mod_notes_activity enable row level security;

drop policy if exists "mod_notes_activity: workspace" on public.mod_notes_activity;
create policy "mod_notes_activity: workspace"
  on public.mod_notes_activity for all to authenticated
  using (workspace_id = any (public.mod_notes_my_workspace_ids()))
  with check (workspace_id = any (public.mod_notes_my_workspace_ids()));

drop policy if exists "mod_notes_activity: no anon" on public.mod_notes_activity;
create policy "mod_notes_activity: no anon"
  on public.mod_notes_activity as restrictive for all to authenticated
  using (not coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false));

-- Stamp updated_by on note edits.
create or replace function public.mod_notes_item_before()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.created_by := coalesce(new.created_by, (select auth.uid()));
    new.updated_at := now();
    new.updated_by := coalesce(new.updated_by, new.created_by, (select auth.uid()));
    if new.visibility is null or new.visibility not in ('private', 'workspace') then
      if exists (
        select 1 from public.mod_notes_workspaces w
         where w.id = new.workspace_id and w.kind = 'personal'
      ) then
        new.visibility := 'private';
      else
        new.visibility := 'workspace';
      end if;
    end if;
  elsif tg_op = 'UPDATE' then
    new.created_by := old.created_by;
    new.workspace_id := old.workspace_id;
    new.updated_at := now();
    new.updated_by := coalesce((select auth.uid()), old.updated_by, old.created_by);
    if new.visibility is distinct from old.visibility
       and not (
         public.mod_notes_is_staff()
         or old.created_by = (select auth.uid())
       ) then
      new.visibility := old.visibility;
    end if;
  end if;
  if new.folder_id is not null and not exists (
    select 1 from public.mod_notes_folders f
     where f.id = new.folder_id and f.workspace_id = new.workspace_id
  ) then
    raise exception 'mod_notes_item: folder must be in the same workspace'
      using errcode = '23514';
  end if;
  return new;
end;
$$;

-- Seed a created activity for existing notes that lack one.
insert into public.mod_notes_activity (note_id, workspace_id, actor_id, kind, created_at)
select n.id, n.workspace_id, n.created_by, 'created', n.created_at
  from public.mod_notes_items n
 where not exists (
   select 1 from public.mod_notes_activity a
    where a.note_id = n.id and a.kind = 'created'
 );
