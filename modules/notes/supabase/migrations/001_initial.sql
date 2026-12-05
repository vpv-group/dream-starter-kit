-- Notes · core schema (workspace sharing, same model as dream-mod-projects).
--
-- Sharing modes (mod_notes_site.mode, staff-set):
--   individual  every user has a personal notes workspace
--   workspace   one site-wide workspace shared by every signed-in user
--   companies   one workspace per kit organization; members of that org share it
--
-- When Client Portal tenancy is "workspace", portal locks Projects to
-- companies via mod_projects_lock_mode. Notes follows that lock when present
-- (mod_notes_effective_mode) and also exposes mod_notes_lock_mode so portal
-- (or staff) can lock Notes the same way. Clients reach shared notes at
-- /a/notes; Notes also fills client-portal.notes / overview-notes slots.
--
-- Every row carries workspace_id. RLS compares it with
-- mod_notes_my_workspace_ids() (initplan). Anonymous sessions are refused.

-- ---------------------------------------------------------------------------
-- Site settings (single row)
-- ---------------------------------------------------------------------------

create table if not exists public.mod_notes_site (
  id boolean primary key default true check (id),
  mode text not null default 'individual'
    check (mode in ('individual', 'workspace', 'companies')),
  locked_mode text
    check (locked_mode is null or locked_mode in ('individual', 'workspace', 'companies')),
  locked_by text,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id) on delete set null
);

insert into public.mod_notes_site (id) values (true) on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- Workspaces (sharing boundary)
-- ---------------------------------------------------------------------------

create table if not exists public.mod_notes_workspaces (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('personal', 'site', 'company')),
  owner_id uuid references public.profiles (id) on delete cascade,
  org_id uuid references public.organizations (id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 120),
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  constraint mod_notes_workspaces_kind_shape check (
    (kind = 'personal' and owner_id is not null and org_id is null)
    or (kind = 'site' and owner_id is null and org_id is null)
    or (kind = 'company' and org_id is not null and owner_id is null)
  )
);

create unique index if not exists mod_notes_workspaces_personal_uq
  on public.mod_notes_workspaces (owner_id) where kind = 'personal';
create unique index if not exists mod_notes_workspaces_site_uq
  on public.mod_notes_workspaces (kind) where kind = 'site';
create unique index if not exists mod_notes_workspaces_company_uq
  on public.mod_notes_workspaces (org_id) where kind = 'company';

-- ---------------------------------------------------------------------------
-- Folders + notes
-- ---------------------------------------------------------------------------

create table if not exists public.mod_notes_folders (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.mod_notes_workspaces (id) on delete cascade,
  parent_id uuid references public.mod_notes_folders (id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 200),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists mod_notes_folders_workspace_idx
  on public.mod_notes_folders (workspace_id);
create index if not exists mod_notes_folders_parent_idx
  on public.mod_notes_folders (parent_id);

create table if not exists public.mod_notes_items (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.mod_notes_workspaces (id) on delete cascade,
  folder_id uuid references public.mod_notes_folders (id) on delete set null,
  created_by uuid not null references public.profiles (id) on delete cascade,
  title text not null check (length(btrim(title)) between 1 and 300),
  -- Plate/Slate JSON Value
  content jsonb not null default '[]'::jsonb,
  icon text,
  -- private = author (+ staff) only; workspace = everyone in the notes workspace
  -- (default for site/company workspaces). Public view links are separate
  -- (mod_notes_share_links) and can be disabled by staff in /admin.
  visibility text not null default 'workspace'
    check (visibility in ('private', 'workspace')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Public view-only share links (token in URL). Anyone with the link can read
-- the note through a public route; writes still require workspace membership.
create table if not exists public.mod_notes_share_links (
  id uuid primary key default gen_random_uuid(),
  note_id uuid not null references public.mod_notes_items (id) on delete cascade,
  workspace_id uuid not null references public.mod_notes_workspaces (id) on delete cascade,
  token_hash text not null unique,
  created_by uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz,
  revoked_at timestamptz
);

create index if not exists mod_notes_share_links_note_idx
  on public.mod_notes_share_links (note_id)
  where revoked_at is null;

create index if not exists mod_notes_items_workspace_idx
  on public.mod_notes_items (workspace_id);
create index if not exists mod_notes_items_folder_idx
  on public.mod_notes_items (folder_id);
create index if not exists mod_notes_items_updated_idx
  on public.mod_notes_items (workspace_id, updated_at desc);

-- ---------------------------------------------------------------------------
-- Caller helpers
-- ---------------------------------------------------------------------------

create or replace function public.mod_notes_is_staff()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select p.is_staff
       from public.profiles p
      where p.id = (select auth.uid()))
    and not coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false)
    and coalesce(public.staff_member_preview_org(),
                 public.staff_partner_preview_org()) is null,
    false
  );
$$;

-- Staff-set mode, ignoring locks.
create or replace function public.mod_notes_mode()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when coalesce((select auth.role()), '') = 'anon' then null
    else coalesce((select s.mode from public.mod_notes_site s where s.id), 'individual')
  end;
$$;

-- Effective mode: Notes lock wins; else follow Projects lock from client-portal;
-- else Notes mode.
create or replace function public.mod_notes_effective_mode()
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  notes_lock text;
  projects_lock text;
  notes_mode text;
begin
  if coalesce((select auth.role()), '') = 'anon' then
    return null;
  end if;

  select s.locked_mode into notes_lock
    from public.mod_notes_site s
   where s.id and s.locked_by is not null and s.locked_mode is not null;
  if notes_lock is not null then
    return notes_lock;
  end if;

  -- Projects may not be installed. A static reference fails at parse time
  -- even behind to_regclass, so the lookup is dynamic SQL.
  if to_regclass('public.mod_projects_site') is not null then
    execute $q$
      select p.locked_mode
        from public.mod_projects_site p
       where p.id
         and p.locked_by = 'client-portal'
         and p.locked_mode is not null
    $q$ into projects_lock;
    if projects_lock is not null then
      return projects_lock;
    end if;
  end if;

  select s.mode into notes_mode from public.mod_notes_site s where s.id;
  return coalesce(notes_mode, 'individual');
end;
$$;

create or replace function public.mod_notes_my_workspace_ids()
returns uuid[]
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  _uid uuid := (select auth.uid());
  _mode text;
  _preview uuid;
begin
  if _uid is null
     or coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) then
    return '{}';
  end if;

  -- Staff preview: see what members of that org see (read-only elsewhere).
  _preview := coalesce(
    public.staff_member_preview_org(),
    public.staff_partner_preview_org());

  if public.mod_notes_is_staff() then
    return coalesce(array(select w.id from public.mod_notes_workspaces w), '{}');
  end if;

  _mode := public.mod_notes_effective_mode();

  if _preview is not null then
    return coalesce(array(
      select w.id from public.mod_notes_workspaces w
       where w.archived_at is null
         and w.kind = 'company' and w.org_id = _preview
    ), '{}');
  end if;

  return coalesce(array(
    select w.id
      from public.mod_notes_workspaces w
     where w.archived_at is null
       and (
         (_mode = 'individual' and w.kind = 'personal' and w.owner_id = _uid)
         or (_mode = 'workspace' and w.kind = 'site')
         or (_mode = 'companies' and w.kind = 'company'
             and w.org_id in (select m.org_id from public.memberships m
                               where m.user_id = _uid))
       )
  ), '{}');
end;
$$;

create or replace function public.mod_notes_access_ok()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when (select auth.uid()) is null
      or coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) then false
    when public.mod_notes_is_staff() then true
    when public.mod_notes_effective_mode() in ('individual', 'workspace') then true
    else exists (select 1 from public.memberships m where m.user_id = (select auth.uid()))
  end;
$$;

create or replace function public.mod_notes_can_manage(_ws uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when (select auth.uid()) is null then false
    when public.mod_notes_is_staff() then true
    when not (_ws = any (public.mod_notes_my_workspace_ids())) then false
    else exists (
      select 1 from public.mod_notes_workspaces w
       where w.id = _ws
         and (w.kind <> 'company'
              or exists (
                select 1 from public.memberships m
                 where m.org_id = w.org_id
                   and m.user_id = (select auth.uid())
                   and m.role in ('owner', 'admin'))))
  end;
$$;

create or replace function public.mod_notes_set_mode(_mode text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.mod_notes_site;
begin
  if not public.mod_notes_is_staff() then
    raise exception 'mod_notes_set_mode: staff only' using errcode = '42501';
  end if;
  if _mode is null or _mode not in ('individual', 'workspace', 'companies') then
    raise exception 'mod_notes_set_mode: unknown mode' using errcode = '22023';
  end if;
  select * into s from public.mod_notes_site where id;
  if s.locked_by is not null and s.locked_mode is distinct from _mode then
    raise exception 'mode_locked' using errcode = 'P0001',
      hint = 'Set by ' || s.locked_by;
  end if;
  update public.mod_notes_site
     set mode = _mode, updated_at = now(), updated_by = (select auth.uid())
   where id;
end;
$$;

create or replace function public.mod_notes_lock_mode(_mode text, _by text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce((select auth.role()), '') in ('anon', 'authenticated')
     and not public.mod_notes_is_staff() then
    raise exception 'mod_notes_lock_mode: staff only' using errcode = '42501';
  end if;
  if _by is null or btrim(_by) = '' then
    raise exception 'mod_notes_lock_mode: name the module' using errcode = '22023';
  end if;
  if _mode is null then
    update public.mod_notes_site
       set locked_mode = null, locked_by = null, updated_at = now()
     where id and locked_by = _by;
    return;
  end if;
  if _mode not in ('individual', 'workspace', 'companies') then
    raise exception 'mod_notes_lock_mode: unknown mode' using errcode = '22023';
  end if;
  update public.mod_notes_site
     set mode = _mode, locked_mode = _mode, locked_by = _by, updated_at = now()
   where id;
end;
$$;

-- Create (or return) the caller's workspace for the effective mode.
create or replace function public.mod_notes_ensure_workspace(_org uuid default null)
returns public.mod_notes_workspaces
language plpgsql
security definer
set search_path = ''
as $$
declare
  _uid uuid := (select auth.uid());
  _mode text := public.mod_notes_effective_mode();
  ws public.mod_notes_workspaces;
  org uuid;
  preview uuid;
begin
  if _uid is null
     or coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) then
    raise exception 'mod_notes_ensure_workspace: signed in only' using errcode = '42501';
  end if;

  preview := coalesce(
    public.staff_member_preview_org(),
    public.staff_partner_preview_org());

  -- During staff preview, never create — return the company workspace if any.
  if preview is not null then
    select * into ws from public.mod_notes_workspaces w
     where w.kind = 'company' and w.org_id = preview;
    return ws;
  end if;

  if _mode = 'individual' then
    select * into ws from public.mod_notes_workspaces w
     where w.kind = 'personal' and w.owner_id = _uid;
    if ws.id is null and public.mod_notes_is_staff() is not null then
      insert into public.mod_notes_workspaces (kind, owner_id, name)
      values ('personal', _uid, 'Personal')
      on conflict (owner_id) where kind = 'personal' do nothing;
      select * into ws from public.mod_notes_workspaces w
       where w.kind = 'personal' and w.owner_id = _uid;
    elsif ws.id is null then
      insert into public.mod_notes_workspaces (kind, owner_id, name)
      values ('personal', _uid, 'Personal')
      on conflict (owner_id) where kind = 'personal' do nothing;
      select * into ws from public.mod_notes_workspaces w
       where w.kind = 'personal' and w.owner_id = _uid;
    end if;
    return ws;
  end if;

  if _mode = 'workspace' then
    select * into ws from public.mod_notes_workspaces w where w.kind = 'site';
    if ws.id is null then
      insert into public.mod_notes_workspaces (kind, name)
      values ('site', 'Team')
      on conflict (kind) where kind = 'site' do nothing;
      select * into ws from public.mod_notes_workspaces w where w.kind = 'site';
    end if;
    return ws;
  end if;

  -- companies
  org := coalesce(
    _org,
    (select p.last_org_id from public.profiles p where p.id = _uid));
  if org is null
     or not exists (
       select 1 from public.memberships m
        where m.org_id = org and m.user_id = _uid
     ) and not public.mod_notes_is_staff() then
    return ws; -- all-null row
  end if;
  if public.mod_notes_is_staff() is false
     and not exists (
       select 1 from public.memberships m
        where m.org_id = org and m.user_id = _uid
     ) then
    return ws;
  end if;

  select * into ws from public.mod_notes_workspaces w
   where w.kind = 'company' and w.org_id = org;
  if ws.id is null then
    insert into public.mod_notes_workspaces (kind, org_id, name)
    select 'company', o.id, left(o.name, 120)
      from public.organizations o where o.id = org
    on conflict (org_id) where kind = 'company' do nothing;
    select * into ws from public.mod_notes_workspaces w
     where w.kind = 'company' and w.org_id = org;
  end if;
  return ws;
end;
$$;

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------

alter table public.mod_notes_site enable row level security;
alter table public.mod_notes_workspaces enable row level security;
alter table public.mod_notes_folders enable row level security;
alter table public.mod_notes_items enable row level security;

drop policy if exists "mod_notes_site: read" on public.mod_notes_site;
create policy "mod_notes_site: read"
  on public.mod_notes_site for select to authenticated
  using ((select auth.uid()) is not null);

drop policy if exists "mod_notes_workspaces: select" on public.mod_notes_workspaces;
create policy "mod_notes_workspaces: select"
  on public.mod_notes_workspaces for select to authenticated
  using (id = any ((select unnest((select public.mod_notes_my_workspace_ids())))));

drop policy if exists "mod_notes_folders: all" on public.mod_notes_folders;
create policy "mod_notes_folders: all"
  on public.mod_notes_folders for all to authenticated
  using (workspace_id = any ((select unnest((select public.mod_notes_my_workspace_ids())))))
  with check (workspace_id = any ((select unnest((select public.mod_notes_my_workspace_ids())))));

drop policy if exists "mod_notes_items: select" on public.mod_notes_items;
create policy "mod_notes_items: select"
  on public.mod_notes_items for select to authenticated
  using (
    workspace_id = any ((select unnest((select public.mod_notes_my_workspace_ids()))))
    and (
      visibility = 'workspace'
      or public.mod_notes_is_staff()
      or created_by = (select auth.uid())
    )
  );

drop policy if exists "mod_notes_items: insert" on public.mod_notes_items;
create policy "mod_notes_items: insert"
  on public.mod_notes_items for insert to authenticated
  with check (
    workspace_id = any ((select unnest((select public.mod_notes_my_workspace_ids()))))
    and created_by = (select auth.uid())
  );

-- Same visibility rule as select: a private note is editable by its author
-- and staff. Workspace-visible notes are editable by anyone in the workspace.
drop policy if exists "mod_notes_items: update" on public.mod_notes_items;
create policy "mod_notes_items: update"
  on public.mod_notes_items for update to authenticated
  using (
    workspace_id = any ((select unnest((select public.mod_notes_my_workspace_ids()))))
    and (
      visibility = 'workspace'
      or public.mod_notes_is_staff()
      or created_by = (select auth.uid())
    )
  )
  with check (
    workspace_id = any ((select unnest((select public.mod_notes_my_workspace_ids()))))
  );

drop policy if exists "mod_notes_items: delete" on public.mod_notes_items;
create policy "mod_notes_items: delete"
  on public.mod_notes_items for delete to authenticated
  using (
    workspace_id = any ((select unnest((select public.mod_notes_my_workspace_ids()))))
    and (created_by = (select auth.uid()) or public.mod_notes_is_staff())
  );

-- Restrictive: no anonymous (Turnstile) sessions.
drop policy if exists "mod_notes_site: no anon" on public.mod_notes_site;
create policy "mod_notes_site: no anon"
  on public.mod_notes_site as restrictive for all to authenticated
  using (not coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false));

drop policy if exists "mod_notes_workspaces: no anon" on public.mod_notes_workspaces;
create policy "mod_notes_workspaces: no anon"
  on public.mod_notes_workspaces as restrictive for all to authenticated
  using (not coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false));

drop policy if exists "mod_notes_folders: no anon" on public.mod_notes_folders;
create policy "mod_notes_folders: no anon"
  on public.mod_notes_folders as restrictive for all to authenticated
  using (not coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false));

drop policy if exists "mod_notes_items: no anon" on public.mod_notes_items;
create policy "mod_notes_items: no anon"
  on public.mod_notes_items as restrictive for all to authenticated
  using (not coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false));

-- Preview: no writes while staff preview a workspace.
drop policy if exists "mod_notes_folders: no write in preview" on public.mod_notes_folders;
create policy "mod_notes_folders: no write in preview"
  on public.mod_notes_folders as restrictive for insert to authenticated
  with check (
    coalesce(public.staff_member_preview_org(), public.staff_partner_preview_org()) is null
  );

drop policy if exists "mod_notes_folders: no update in preview" on public.mod_notes_folders;
create policy "mod_notes_folders: no update in preview"
  on public.mod_notes_folders as restrictive for update to authenticated
  using (
    coalesce(public.staff_member_preview_org(), public.staff_partner_preview_org()) is null
  );

drop policy if exists "mod_notes_folders: no delete in preview" on public.mod_notes_folders;
create policy "mod_notes_folders: no delete in preview"
  on public.mod_notes_folders as restrictive for delete to authenticated
  using (
    coalesce(public.staff_member_preview_org(), public.staff_partner_preview_org()) is null
  );

drop policy if exists "mod_notes_items: no write in preview" on public.mod_notes_items;
create policy "mod_notes_items: no write in preview"
  on public.mod_notes_items as restrictive for insert to authenticated
  with check (
    coalesce(public.staff_member_preview_org(), public.staff_partner_preview_org()) is null
  );

drop policy if exists "mod_notes_items: no update in preview" on public.mod_notes_items;
create policy "mod_notes_items: no update in preview"
  on public.mod_notes_items as restrictive for update to authenticated
  using (
    coalesce(public.staff_member_preview_org(), public.staff_partner_preview_org()) is null
  );

drop policy if exists "mod_notes_items: no delete in preview" on public.mod_notes_items;
create policy "mod_notes_items: no delete in preview"
  on public.mod_notes_items as restrictive for delete to authenticated
  using (
    coalesce(public.staff_member_preview_org(), public.staff_partner_preview_org()) is null
  );

-- Internal visibility: only staff (or author) may set visibility = internal.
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
    -- Personal workspaces default to private; site/company to workspace-shared.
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
    -- Only author or staff change visibility.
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

alter table public.mod_notes_share_links enable row level security;

drop policy if exists "mod_notes_share_links: select" on public.mod_notes_share_links;
create policy "mod_notes_share_links: select"
  on public.mod_notes_share_links for select to authenticated
  using (
    workspace_id = any ((select unnest((select public.mod_notes_my_workspace_ids()))))
    and (
      created_by = (select auth.uid())
      or public.mod_notes_is_staff()
      or exists (
        select 1 from public.mod_notes_items n
         where n.id = note_id
           and (n.created_by = (select auth.uid()) or n.visibility = 'workspace')
      )
    )
  );

drop policy if exists "mod_notes_share_links: insert" on public.mod_notes_share_links;
create policy "mod_notes_share_links: insert"
  on public.mod_notes_share_links for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and workspace_id = any ((select unnest((select public.mod_notes_my_workspace_ids()))))
    and exists (
      select 1 from public.mod_notes_items n
       where n.id = note_id
         and n.workspace_id = workspace_id
         and (n.created_by = (select auth.uid()) or public.mod_notes_is_staff())
    )
  );

drop policy if exists "mod_notes_share_links: update" on public.mod_notes_share_links;
create policy "mod_notes_share_links: update"
  on public.mod_notes_share_links for update to authenticated
  using (
    created_by = (select auth.uid()) or public.mod_notes_is_staff()
  )
  with check (
    created_by = (select auth.uid()) or public.mod_notes_is_staff()
  );

drop policy if exists "mod_notes_share_links: delete" on public.mod_notes_share_links;
create policy "mod_notes_share_links: delete"
  on public.mod_notes_share_links for delete to authenticated
  using (
    created_by = (select auth.uid()) or public.mod_notes_is_staff()
  );

drop policy if exists "mod_notes_share_links: no anon" on public.mod_notes_share_links;
create policy "mod_notes_share_links: no anon"
  on public.mod_notes_share_links as restrictive for all to authenticated
  using (not coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false));

-- Resolve a share token for the public viewer (service/definer; hashed token).
create or replace function public.mod_notes_resolve_share(_token_hash text)
returns table (
  note_id uuid,
  title text,
  content jsonb,
  icon text,
  updated_at timestamptz,
  workspace_id uuid
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if _token_hash is null or length(_token_hash) < 16 then
    return;
  end if;
  -- Refuse interactive anon/authenticated callers without going through the
  -- module's public route (which uses the service role / internal flag).
  if coalesce((select auth.role()), '') in ('anon', 'authenticated')
     and coalesce(current_setting('mod_notes.share', true), '') <> 'on' then
    raise exception 'mod_notes_resolve_share: forbidden' using errcode = '42501';
  end if;
  return query
    select n.id, n.title, n.content, n.icon, n.updated_at, n.workspace_id
      from public.mod_notes_share_links l
      join public.mod_notes_items n on n.id = l.note_id
     where l.token_hash = _token_hash
       and l.revoked_at is null
       and (l.expires_at is null or l.expires_at > now());
end;
$$;

drop trigger if exists mod_notes_items_before on public.mod_notes_items;
create trigger mod_notes_items_before
  before insert or update on public.mod_notes_items
  for each row execute function public.mod_notes_item_before();

create or replace function public.mod_notes_folder_before()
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
  if new.parent_id is not null and not exists (
    select 1 from public.mod_notes_folders p
     where p.id = new.parent_id and p.workspace_id = new.workspace_id
  ) then
    raise exception 'mod_notes_folder: parent must be in the same workspace'
      using errcode = '23514';
  end if;
  return new;
end;
$$;

drop trigger if exists mod_notes_folders_before on public.mod_notes_folders;
create trigger mod_notes_folders_before
  before insert or update on public.mod_notes_folders
  for each row execute function public.mod_notes_folder_before();

-- ---------------------------------------------------------------------------
-- Templates (Notion-style: New ▾ picker, default, Empty, + New template)
-- ---------------------------------------------------------------------------

create table if not exists public.mod_notes_templates (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.mod_notes_workspaces (id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 200),
  icon text,
  -- Plate JSON seeded into a new note when this template is picked
  content jsonb not null default '[]'::jsonb,
  position integer not null default 0,
  is_default boolean not null default false,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists mod_notes_templates_workspace_idx
  on public.mod_notes_templates (workspace_id, position);

-- At most one default template per workspace
create unique index if not exists mod_notes_templates_default_uq
  on public.mod_notes_templates (workspace_id)
  where is_default;

alter table public.mod_notes_templates enable row level security;

drop policy if exists "mod_notes_templates: all" on public.mod_notes_templates;
create policy "mod_notes_templates: all"
  on public.mod_notes_templates for all to authenticated
  using (workspace_id = any ((select unnest((select public.mod_notes_my_workspace_ids())))))
  with check (workspace_id = any ((select unnest((select public.mod_notes_my_workspace_ids())))));

drop policy if exists "mod_notes_templates: no anon" on public.mod_notes_templates;
create policy "mod_notes_templates: no anon"
  on public.mod_notes_templates as restrictive for all to authenticated
  using (not coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false));

drop policy if exists "mod_notes_templates: no write in preview" on public.mod_notes_templates;
create policy "mod_notes_templates: no write in preview"
  on public.mod_notes_templates as restrictive for insert to authenticated
  with check (
    coalesce(public.staff_member_preview_org(), public.staff_partner_preview_org()) is null
  );

drop policy if exists "mod_notes_templates: no update in preview" on public.mod_notes_templates;
create policy "mod_notes_templates: no update in preview"
  on public.mod_notes_templates as restrictive for update to authenticated
  using (
    coalesce(public.staff_member_preview_org(), public.staff_partner_preview_org()) is null
  );

drop policy if exists "mod_notes_templates: no delete in preview" on public.mod_notes_templates;
create policy "mod_notes_templates: no delete in preview"
  on public.mod_notes_templates as restrictive for delete to authenticated
  using (
    coalesce(public.staff_member_preview_org(), public.staff_partner_preview_org()) is null
  );

create or replace function public.mod_notes_template_before()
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
  -- Clearing a previous default when this row becomes the default.
  if new.is_default then
    update public.mod_notes_templates t
       set is_default = false, updated_at = now()
     where t.workspace_id = new.workspace_id
       and t.id is distinct from new.id
       and t.is_default;
  end if;
  return new;
end;
$$;

drop trigger if exists mod_notes_templates_before on public.mod_notes_templates;
create trigger mod_notes_templates_before
  before insert or update on public.mod_notes_templates
  for each row execute function public.mod_notes_template_before();

-- Optional link from a note back to the template it was created from
alter table public.mod_notes_items
  add column if not exists template_id uuid
    references public.mod_notes_templates (id) on delete set null;
