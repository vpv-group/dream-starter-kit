-- Notes · database views + properties for Notion-like layouts
-- (Table, Board, Timeline, Calendar, List, Gallery, Chart, Feed, Dashboard).

-- ---------------------------------------------------------------------------
-- Properties used by Board / Timeline / Calendar / Chart groupings
-- ---------------------------------------------------------------------------

alter table public.mod_notes_items
  add column if not exists status text not null default 'no_status'
    check (status in (
      'no_status', 'not_started', 'in_progress', 'done', 'canceled'
    ));

alter table public.mod_notes_items
  add column if not exists priority text not null default 'none'
    check (priority in ('none', 'low', 'medium', 'high', 'urgent'));

alter table public.mod_notes_items
  add column if not exists due_at timestamptz;

alter table public.mod_notes_items
  add column if not exists start_at timestamptz;

create index if not exists mod_notes_items_status_idx
  on public.mod_notes_items (workspace_id, status);
create index if not exists mod_notes_items_due_idx
  on public.mod_notes_items (workspace_id, due_at);

-- ---------------------------------------------------------------------------
-- Saved views (per workspace) — tabs on View All Notes
-- ---------------------------------------------------------------------------

create table if not exists public.mod_notes_views (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.mod_notes_workspaces (id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 80),
  icon text,
  -- layout kinds match Notion database views (help/category/database-views)
  layout text not null check (layout in (
    'table', 'board', 'timeline', 'calendar', 'list',
    'gallery', 'chart', 'feed', 'dashboard'
  )),
  -- view options: groupBy, dateProperty, showIcon, showTable, openIn, chartType…
  config jsonb not null default '{}'::jsonb,
  position integer not null default 0,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists mod_notes_views_workspace_idx
  on public.mod_notes_views (workspace_id, position);

alter table public.mod_notes_views enable row level security;

drop policy if exists "mod_notes_views: all" on public.mod_notes_views;
create policy "mod_notes_views: all"
  on public.mod_notes_views for all to authenticated
  using (workspace_id = any (public.mod_notes_my_workspace_ids()))
  with check (workspace_id = any (public.mod_notes_my_workspace_ids()));

drop policy if exists "mod_notes_views: no anon" on public.mod_notes_views;
create policy "mod_notes_views: no anon"
  on public.mod_notes_views as restrictive for all to authenticated
  using (not coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false));

drop policy if exists "mod_notes_views: no write in preview" on public.mod_notes_views;
create policy "mod_notes_views: no write in preview"
  on public.mod_notes_views as restrictive for insert to authenticated
  with check (
    coalesce(public.staff_member_preview_org(), public.staff_partner_preview_org()) is null
  );

drop policy if exists "mod_notes_views: no update in preview" on public.mod_notes_views;
create policy "mod_notes_views: no update in preview"
  on public.mod_notes_views as restrictive for update to authenticated
  using (
    coalesce(public.staff_member_preview_org(), public.staff_partner_preview_org()) is null
  );

drop policy if exists "mod_notes_views: no delete in preview" on public.mod_notes_views;
create policy "mod_notes_views: no delete in preview"
  on public.mod_notes_views as restrictive for delete to authenticated
  using (
    coalesce(public.staff_member_preview_org(), public.staff_partner_preview_org()) is null
  );

create or replace function public.mod_notes_view_before()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.updated_at := now();
  if tg_op = 'INSERT' then
    new.created_by := coalesce(new.created_by, (select auth.uid()));
  end if;
  return new;
end;
$$;

drop trigger if exists mod_notes_views_before on public.mod_notes_views;
create trigger mod_notes_views_before
  before insert or update on public.mod_notes_views
  for each row execute function public.mod_notes_view_before();

-- Seed starter tabs aligned with the reference Notes DB (+ Calendar).
insert into public.mod_notes_views (workspace_id, name, icon, layout, position)
select w.id, s.name, s.icon, s.layout, s.position
  from public.mod_notes_workspaces w
  cross join (
    values
      ('List view', 'list', 'list', 0),
      ('List', 'list', 'list', 1),
      ('Feed', 'feed', 'feed', 2),
      ('Timeline', 'timeline', 'timeline', 3),
      ('Calendar', 'calendar', 'calendar', 4),
      ('Gallery', 'gallery', 'gallery', 5)
  ) as s(name, icon, layout, position)
 where not exists (
   select 1 from public.mod_notes_views v
    where v.workspace_id = w.id and v.name = s.name and v.layout = s.layout
 );
