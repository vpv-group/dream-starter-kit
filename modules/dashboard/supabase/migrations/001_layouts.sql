-- Dashboard layouts (kit 2.13): which widgets show on /a, in what order and at
-- what size. One row per person per workspace (org_id null = Personal), and
-- the default staff set in /admin (mod_dashboard_defaults, org_id null = the
-- whole site; a row per workspace is reserved for later).
--
-- layout is { "v": 1, "items": [{ "w": "<module>:<widget id>", "size": "2x1" }] },
-- an ordered list the page places with a dense CSS grid. Unknown or disabled
-- widgets are skipped when it's read, so rows never need migrating when
-- modules come and go.

create table if not exists public.mod_dashboard_layouts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid()
    references public.profiles (id) on delete cascade,
  org_id uuid references public.organizations (id) on delete cascade,
  layout jsonb not null,
  updated_at timestamptz not null default now(),
  constraint mod_dashboard_layouts_one_per_scope unique nulls not distinct (user_id, org_id),
  constraint mod_dashboard_layouts_shape check (
    coalesce(jsonb_typeof(layout -> 'items') = 'array', false)
    and pg_column_size(layout) <= 16384
  )
);

create index if not exists mod_dashboard_layouts_org_id_idx
  on public.mod_dashboard_layouts (org_id);

alter table public.mod_dashboard_layouts enable row level security;

drop policy if exists "mod_dashboard_layouts: own" on public.mod_dashboard_layouts;
create policy "mod_dashboard_layouts: own"
  on public.mod_dashboard_layouts for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- Anonymous visitors have no dashboard to save.
drop policy if exists "mod_dashboard_layouts: no anon" on public.mod_dashboard_layouts;
create policy "mod_dashboard_layouts: no anon"
  on public.mod_dashboard_layouts as restrictive for all to authenticated
  using (not coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false))
  with check (not coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false));

create table if not exists public.mod_dashboard_defaults (
  id uuid primary key default gen_random_uuid(),
  org_id uuid references public.organizations (id) on delete cascade,
  layout jsonb not null,
  updated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now(),
  constraint mod_dashboard_defaults_one_per_scope unique nulls not distinct (org_id),
  constraint mod_dashboard_defaults_shape check (
    coalesce(jsonb_typeof(layout -> 'items') = 'array', false)
    and pg_column_size(layout) <= 16384
  )
);

create index if not exists mod_dashboard_defaults_updated_by_idx
  on public.mod_dashboard_defaults (updated_by);

alter table public.mod_dashboard_defaults enable row level security;

-- Everyone signed in reads the site default (and their workspaces' defaults);
-- only staff change them.
drop policy if exists "mod_dashboard_defaults: read" on public.mod_dashboard_defaults;
create policy "mod_dashboard_defaults: read"
  on public.mod_dashboard_defaults for select to authenticated
  using (org_id is null or org_id in (select private.user_org_ids()));

drop policy if exists "mod_dashboard_defaults: staff insert" on public.mod_dashboard_defaults;
create policy "mod_dashboard_defaults: staff insert"
  on public.mod_dashboard_defaults for insert to authenticated
  with check ((select private.is_staff_caller()));

drop policy if exists "mod_dashboard_defaults: staff update" on public.mod_dashboard_defaults;
create policy "mod_dashboard_defaults: staff update"
  on public.mod_dashboard_defaults for update to authenticated
  using ((select private.is_staff_caller()))
  with check ((select private.is_staff_caller()));

drop policy if exists "mod_dashboard_defaults: staff delete" on public.mod_dashboard_defaults;
create policy "mod_dashboard_defaults: staff delete"
  on public.mod_dashboard_defaults for delete to authenticated
  using ((select private.is_staff_caller()));
