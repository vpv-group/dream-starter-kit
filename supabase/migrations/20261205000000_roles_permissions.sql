-- ============================================================================
-- Roles & Permissions (docs/ROLES.md; admin PLAN §25, #45).
--
-- One role per person, owner/admin-editable permissions, and a second kind of
-- signed-in user besides staff and members: the Partner, an outside
-- collaborator who sees only the records assigned to their partner company.
--
--   kit_roles             the roles: built-in (owner, admin, editor, author,
--                         partner, member) and custom ones; each has a KIND —
--                         staff (may enter /admin), partner, or member
--   kit_permissions       the permission catalog: core keys (admin.*,
--                         roles.manage, partners.manage, mcp.use) and the keys
--                         modules register (kit_register_permissions)
--   kit_role_permissions  role × permission → none | own | all
--   kit_user_roles        a person's role (the source of truth RLS reads)
--   organizations.kind    'workspace' | 'partner' (a partner company)
--
-- `profiles.is_staff` stays, now DERIVED from the role's kind (a trigger keeps
-- it in step), so every existing is_staff gate — proxy.ts, the Payload SSO
-- strategy, private.is_staff_caller(), modules' helpers — keeps partners and
-- members out without any change.
--
-- Helpers for policies and RPCs (wrap in `(select …)` in policies):
--   public.has_permission(key, level default 'own') → boolean
--   public.permission_level(key)                     → 'none' | 'own' | 'all'
--   public.caller_role() / public.caller_role_kind()
--   public.is_partner_caller()
--
-- Expand-only: new tables, functions and columns; nothing dropped.
-- ============================================================================

create schema if not exists private;

-- ----------------------------------------------------------------------------
-- Tables
-- ----------------------------------------------------------------------------
create table if not exists public.kit_roles (
  key text primary key check (key ~ '^[a-z][a-z0-9_-]{1,39}$'),
  label text not null check (length(btrim(label)) between 1 and 60),
  description text check (description is null or length(description) <= 500),
  kind text not null check (kind in ('staff', 'partner', 'member')),
  is_system boolean not null default false,
  -- Higher manages lower. Built-ins: owner 100 · admin 90 · editor 60 ·
  -- author 40 · partner 20 · member 0. Custom roles sit just under the role
  -- they're based on.
  rank integer not null default 10 check (rank between 0 and 100),
  based_on text references public.kit_roles (key) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.kit_roles is
  'Roles (docs/ROLES.md). kind: staff (enters /admin), partner (outside collaborator, assigned records only) or member (app user).';

create table if not exists public.kit_permissions (
  key text primary key check (key ~ '^[a-z][a-z0-9-]*(\.[a-z0-9_-]+)+$'),
  -- The module that registered it; null = the kit.
  module text,
  label text not null,
  description text,
  -- Where the Roles & Permissions matrix lists it (e.g. 'Admin', 'CRM · Accounts').
  category text not null,
  sort integer not null default 0,
  -- The levels that make sense for it: none/all (a switch) or none/own/all.
  levels text[] not null default array['none', 'all']::text[]
    check (levels <@ array['none', 'own', 'all']::text[] and 'none' = any (levels)),
  -- Whether a partner-kind role may hold it at all.
  partner_ok boolean not null default false,
  -- Built-in role → level for new installs and new keys: {"admin":"all",…}.
  defaults jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

comment on table public.kit_permissions is
  'Permission catalog: core keys plus the keys modules register with kit_register_permissions() (docs/ROLES.md).';

create table if not exists public.kit_role_permissions (
  role_key text not null references public.kit_roles (key) on delete cascade on update cascade,
  permission_key text not null references public.kit_permissions (key) on delete cascade,
  level text not null check (level in ('none', 'own', 'all')),
  -- Set once someone edits it in /admin: defaults never overwrite it again.
  customized boolean not null default false,
  primary key (role_key, permission_key)
);

create index if not exists kit_role_permissions_key_idx
  on public.kit_role_permissions (permission_key);

create table if not exists public.kit_user_roles (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  role_key text not null references public.kit_roles (key) on update cascade,
  updated_at timestamptz not null default now(),
  updated_by uuid
);

create index if not exists kit_user_roles_role_idx on public.kit_user_roles (role_key);

comment on table public.kit_user_roles is
  'Each person''s role (one per person). The source of truth RLS reads; profiles.is_staff follows the role''s kind.';

-- Partner companies are workspaces of kind ''partner'' (docs/ROLES.md → Partners).
alter table public.organizations
  add column if not exists kind text not null default 'workspace';

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'organizations_kind_check'
  ) then
    alter table public.organizations
      add constraint organizations_kind_check check (kind in ('workspace', 'partner'));
  end if;
end;
$$;

alter table public.organizations
  add column if not exists partner_default_role text
    references public.kit_roles (key) on update cascade on delete set null;

comment on column public.organizations.kind is
  'workspace (a customer or team workspace) or partner (a partner company: its members are Partner users).';
comment on column public.organizations.partner_default_role is
  'Partner companies: the role a person gets when they accept an invite (default: partner).';

-- ----------------------------------------------------------------------------
-- Built-in roles
-- ----------------------------------------------------------------------------
insert into public.kit_roles (key, label, description, kind, is_system, rank, based_on) values
  ('owner', 'Owner', 'Everything, including managing owners and admins. There is always at least one.', 'staff', true, 100, null),
  ('admin', 'Admin', 'Everything except managing owners and admins.', 'staff', true, 90, null),
  ('editor', 'Editor', 'Content, community, marketing and every module''s records; no people, commerce or settings.', 'staff', true, 60, null),
  ('author', 'Author', 'Writes their own content; reads module records and edits their own.', 'staff', true, 40, null),
  ('partner', 'Partner', 'An outside collaborator: the Author''s access, on the accounts and contacts assigned to their partner company only. No /admin.', 'partner', true, 20, null),
  ('member', 'Member', 'An app user (customer). No staff access.', 'member', true, 0, null)
on conflict (key) do nothing;

-- ----------------------------------------------------------------------------
-- Levels
-- ----------------------------------------------------------------------------
create or replace function private.level_rank(_level text)
returns integer
language sql
immutable
set search_path = ''
as $$
  select case _level when 'all' then 2 when 'own' then 1 else 0 end;
$$;

-- ----------------------------------------------------------------------------
-- The caller's role (definer: reads kit_user_roles without RLS recursion).
-- No row → derived from is_staff the way the CMS bridge always did (a staff
-- profile with no CMS row was provisioned as admin); everyone else member.
-- ----------------------------------------------------------------------------
create or replace function private.role_of(_user uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select ur.role_key from public.kit_user_roles ur where ur.user_id = _user),
    (select case when p.is_staff and not p.is_anonymous then 'admin' else 'member' end
       from public.profiles p where p.id = _user),
    'member'
  );
$$;

create or replace function public.caller_role()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case when (select auth.uid()) is null then null
              when coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) then 'member'
              else private.role_of((select auth.uid())) end;
$$;

create or replace function public.caller_role_kind()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select r.kind from public.kit_roles r where r.key = public.caller_role();
$$;

create or replace function public.is_partner_caller()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(public.caller_role_kind() = 'partner', false);
$$;

-- A role's level for a key. Partner-kind roles never hold a key that isn't
-- partner_ok, whatever the table says.
create or replace function private.role_level(_role text, _key text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when r.kind = 'partner' and not coalesce(p.partner_ok, false) then 'none'
    when r.kind = 'member' then 'none'
    else coalesce(rp.level, 'none')
  end
  from public.kit_roles r
  left join public.kit_permissions p on p.key = _key
  left join public.kit_role_permissions rp on rp.role_key = r.key and rp.permission_key = _key
  where r.key = _role;
$$;

create or replace function public.permission_level(_key text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(private.role_level(public.caller_role(), _key), 'none');
$$;

create or replace function public.has_permission(_key text, _level text default 'own')
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.level_rank(public.permission_level(_key)) >= greatest(private.level_rank(_level), 1);
$$;

-- Server code (service role) asks for someone else, e.g. the MCP resolver.
create or replace function public.user_permission_level(_user uuid, _key text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(private.role_level(private.role_of(_user), _key), 'none');
$$;

-- Every key with the caller's level: the Payload strategy and the app shell
-- load this once per request.
create or replace function public.my_permissions()
returns table (key text, level text)
language sql
stable
security definer
set search_path = ''
as $$
  select p.key, private.role_level(public.caller_role(), p.key)
    from public.kit_permissions p
   where (select auth.uid()) is not null;
$$;

create or replace function public.user_permissions(_user uuid)
returns table (key text, level text)
language sql
stable
security definer
set search_path = ''
as $$
  select p.key, private.role_level(private.role_of(_user), p.key)
    from public.kit_permissions p;
$$;

revoke all on function private.level_rank(text) from public, anon;
revoke all on function private.role_of(uuid) from public, anon, authenticated;
revoke all on function private.role_level(text, text) from public, anon, authenticated;
grant execute on function private.level_rank(text) to authenticated, service_role;
grant execute on function private.role_of(uuid) to service_role;
grant execute on function private.role_level(text, text) to service_role;
revoke all on function public.caller_role() from public, anon;
revoke all on function public.caller_role_kind() from public, anon;
revoke all on function public.is_partner_caller() from public, anon;
revoke all on function public.permission_level(text) from public, anon;
revoke all on function public.has_permission(text, text) from public, anon;
revoke all on function public.my_permissions() from public, anon;
revoke all on function public.user_permission_level(uuid, text) from public, anon, authenticated;
revoke all on function public.user_permissions(uuid) from public, anon, authenticated;
grant execute on function public.caller_role() to authenticated, service_role;
grant execute on function public.caller_role_kind() to authenticated, service_role;
grant execute on function public.is_partner_caller() to authenticated, service_role;
grant execute on function public.permission_level(text) to authenticated, service_role;
grant execute on function public.has_permission(text, text) to authenticated, service_role;
grant execute on function public.my_permissions() to authenticated, service_role;
grant execute on function public.user_permission_level(uuid, text) to service_role;
grant execute on function public.user_permissions(uuid) to service_role;

-- ----------------------------------------------------------------------------
-- Defaults: a new key gets each role's default level; a new custom role
-- copies its base role. Never overwrites a customized level.
-- ----------------------------------------------------------------------------
create or replace function private.default_level(_role text, _key text)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  r public.kit_roles;
  p public.kit_permissions;
  lvl text;
  hops integer := 0;
begin
  select * into p from public.kit_permissions where key = _key;
  if not found then
    return 'none';
  end if;
  select * into r from public.kit_roles where key = _role;
  -- Custom roles follow their base (walking up to a built-in).
  while found and not r.is_system and r.based_on is not null and hops < 10 loop
    -- A custom role's base may itself be custom and already customized:
    -- take that role's current level.
    select rp.level into lvl from public.kit_role_permissions rp
     where rp.role_key = r.based_on and rp.permission_key = _key;
    if lvl is not null then
      exit;
    end if;
    select * into r from public.kit_roles where key = r.based_on;
    hops := hops + 1;
  end loop;
  if lvl is null and r.key is not null then
    lvl := coalesce(p.defaults ->> r.key, 'none');
  end if;
  lvl := coalesce(lvl, 'none');
  if not (lvl = any (p.levels)) then
    -- e.g. 'own' on a switch-only key → the nearest allowed level below.
    lvl := case when lvl = 'own' and 'all' = any (p.levels) then 'none' else 'none' end;
  end if;
  return lvl;
end;
$$;

revoke all on function private.default_level(text, text) from public, anon, authenticated;

create or replace function private.apply_permission_defaults(_key text default null, _role text default null)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.kit_role_permissions (role_key, permission_key, level)
  select r.key, p.key, private.default_level(r.key, p.key)
    from public.kit_roles r
    cross join public.kit_permissions p
   where (_key is null or p.key = _key)
     and (_role is null or r.key = _role)
  on conflict (role_key, permission_key) do update
     set level = excluded.level
   where not public.kit_role_permissions.customized
     and public.kit_role_permissions.level is distinct from excluded.level
     and _role is null; -- a role's own (re)seed never rewrites existing rows
$$;

revoke all on function private.apply_permission_defaults(text, text) from public, anon, authenticated;

-- ----------------------------------------------------------------------------
-- Registration: core keys below; modules call this from their migrations.
--   select public.kit_register_permissions('crm', '[{"key":"crm.account.read",
--     "label":"Read accounts","category":"CRM · Accounts","levels":["none","all"],
--     "partner_ok":true,"defaults":{"owner":"all",…}}]');
-- Upserts labels/levels/defaults; applies defaults to every role where the
-- level wasn't customized. Not callable by app users.
-- ----------------------------------------------------------------------------
create or replace function public.kit_register_permissions(_module text, _perms jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  item jsonb;
  n integer := 0;
begin
  for item in select * from jsonb_array_elements(coalesce(_perms, '[]'::jsonb)) loop
    insert into public.kit_permissions (key, module, label, description, category, sort, levels, partner_ok, defaults)
    values (
      item ->> 'key',
      _module,
      coalesce(item ->> 'label', item ->> 'key'),
      item ->> 'description',
      coalesce(item ->> 'category', coalesce(_module, 'General')),
      coalesce((item ->> 'sort')::integer, n),
      coalesce(
        (select array_agg(v) from jsonb_array_elements_text(item -> 'levels') v),
        array['none', 'all']::text[]
      ),
      coalesce((item ->> 'partner_ok')::boolean, false),
      coalesce(item -> 'defaults', '{}'::jsonb)
    )
    on conflict (key) do update set
      module = excluded.module,
      label = excluded.label,
      description = excluded.description,
      category = excluded.category,
      sort = excluded.sort,
      levels = excluded.levels,
      partner_ok = excluded.partner_ok,
      defaults = excluded.defaults;
    perform private.apply_permission_defaults(item ->> 'key');
    n := n + 1;
  end loop;
  return n;
end;
$$;

-- A module's drop.sql: forget its keys (role rows cascade).
create or replace function public.kit_unregister_permissions(_module text)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.kit_permissions where module = _module;
$$;

revoke all on function public.kit_register_permissions(text, jsonb) from public, anon, authenticated;
revoke all on function public.kit_unregister_permissions(text) from public, anon, authenticated;
grant execute on function public.kit_register_permissions(text, jsonb) to service_role;
grant execute on function public.kit_unregister_permissions(text) to service_role;

-- Core keys. Defaults reproduce the kit's behaviour before roles were
-- editable (role-visibility.ts SECTION_MIN_ROLE + payload/access).
select public.kit_register_permissions(null, $json$[
  {"key":"admin.access","label":"Open /admin","category":"Admin","sort":0,
   "defaults":{"owner":"all","admin":"all","editor":"all","author":"all"}},
  {"key":"admin.content","label":"Content (posts, videos, courses, …)","category":"Admin","sort":10,
   "levels":["none","own","all"],
   "description":"Own: write and edit their own items (Author). All: every item (Editor).",
   "defaults":{"owner":"all","admin":"all","editor":"all","author":"own"}},
  {"key":"admin.community","label":"Community and moderation","category":"Admin","sort":20,
   "defaults":{"owner":"all","admin":"all","editor":"all"}},
  {"key":"admin.marketing","label":"Marketing","category":"Admin","sort":30,
   "defaults":{"owner":"all","admin":"all","editor":"all"}},
  {"key":"admin.channels","label":"Channels (pages, legal, onboarding)","category":"Admin","sort":40,
   "defaults":{"owner":"all","admin":"all","editor":"all"}},
  {"key":"admin.navigation","label":"Navigation menus and AI agents","category":"Admin","sort":45,
   "defaults":{"owner":"all","admin":"all"}},
  {"key":"admin.business","label":"Sales, Support, Operations and Insights sections","category":"Admin","sort":50,
   "defaults":{"owner":"all","admin":"all","editor":"all"}},
  {"key":"admin.modules","label":"Module tools (Modules zone)","category":"Admin","sort":55,
   "defaults":{"owner":"all","admin":"all","editor":"all"}},
  {"key":"admin.people","label":"People (users, invites, roles of people)","category":"Admin","sort":60,
   "defaults":{"owner":"all","admin":"all"}},
  {"key":"admin.commerce","label":"Commerce (plans, coupons, subscriptions)","category":"Admin","sort":70,
   "defaults":{"owner":"all","admin":"all"}},
  {"key":"admin.settings","label":"Settings and System","category":"Admin","sort":80,
   "defaults":{"owner":"all","admin":"all"}},
  {"key":"roles.manage","label":"Manage roles and permissions","category":"Admin","sort":90,
   "description":"Create roles and edit permissions. Only owners change the Owner and Admin roles.",
   "defaults":{"owner":"all","admin":"all"}},
  {"key":"partners.manage","label":"Manage partners (companies, invites, assignments)","category":"Partners","sort":0,
   "defaults":{"owner":"all","admin":"all","editor":"all"}},
  {"key":"mcp.use","label":"Connect an AI assistant (MCP)","category":"AI","sort":0,"partner_ok":true,
   "description":"Use the site's MCP server with the same access as in the app.",
   "defaults":{"owner":"all","admin":"all","editor":"all","author":"all","partner":"all"}}
]$json$::jsonb);

-- ----------------------------------------------------------------------------
-- is_staff follows the role's kind. Legacy writers of is_staff (older code,
-- modules, tests) are reconciled the other way: setting is_staff gives a
-- non-staff person the Admin role (what the CMS bridge provisioned for a
-- staff profile before roles existed); clearing it makes a staff person a
-- Member.
-- ----------------------------------------------------------------------------
create or replace function private.sync_staff_from_role()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  staff boolean;
begin
  select r.kind = 'staff' into staff from public.kit_roles r where r.key = new.role_key;
  perform set_config('kit.role_sync', 'on', true);
  update public.profiles p
     set is_staff = coalesce(staff, false)
   where p.id = new.user_id
     and p.is_staff is distinct from coalesce(staff, false);
  perform set_config('kit.role_sync', '', true);
  return new;
end;
$$;

drop trigger if exists kit_user_roles_sync_staff on public.kit_user_roles;
create trigger kit_user_roles_sync_staff
  after insert or update of role_key on public.kit_user_roles
  for each row execute function private.sync_staff_from_role();

create or replace function private.sync_role_from_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  cur text;
  cur_kind text;
begin
  if coalesce(current_setting('kit.role_sync', true), '') = 'on' or new.is_anonymous then
    return new;
  end if;
  select ur.role_key, r.kind into cur, cur_kind
    from public.kit_user_roles ur join public.kit_roles r on r.key = ur.role_key
   where ur.user_id = new.id;

  if tg_op = 'INSERT' then
    if cur is null then
      insert into public.kit_user_roles (user_id, role_key)
      values (
        new.id,
        case
          -- The founder (handle_new_user flags the first permanent signup).
          when new.is_staff and not exists (select 1 from public.kit_user_roles where role_key = 'owner') then 'owner'
          when new.is_staff then 'admin'
          else 'member'
        end
      )
      on conflict (user_id) do nothing;
    end if;
    return new;
  end if;

  -- UPDATE of is_staff by a legacy writer.
  if new.is_staff and coalesce(cur_kind, 'member') <> 'staff' then
    insert into public.kit_user_roles (user_id, role_key) values (new.id, 'admin')
    on conflict (user_id) do update set role_key = 'admin', updated_at = now();
  elsif not new.is_staff and cur_kind = 'staff' then
    insert into public.kit_user_roles (user_id, role_key) values (new.id, 'member')
    on conflict (user_id) do update set role_key = 'member', updated_at = now();
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_sync_role_insert on public.profiles;
create trigger profiles_sync_role_insert
  after insert on public.profiles
  for each row execute function private.sync_role_from_profile();

drop trigger if exists profiles_sync_role_update on public.profiles;
create trigger profiles_sync_role_update
  after update of is_staff on public.profiles
  for each row
  when (old.is_staff is distinct from new.is_staff)
  execute function private.sync_role_from_profile();

revoke all on function private.sync_staff_from_role() from public, anon, authenticated;
revoke all on function private.sync_role_from_profile() from public, anon, authenticated;

-- There is always an owner while anyone else is staff.
create or replace function private.keep_an_owner()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.role_key = 'owner'
     and (tg_op = 'DELETE' or new.role_key <> 'owner')
     and not exists (
       select 1 from public.kit_user_roles ur
        where ur.role_key = 'owner' and ur.user_id <> old.user_id
     )
     and exists (
       select 1 from public.kit_user_roles ur
         join public.kit_roles r on r.key = ur.role_key and r.kind = 'staff'
        where ur.user_id <> old.user_id
     )
     -- The profile itself being deleted (account deletion) is allowed.
     and (tg_op <> 'DELETE' or exists (select 1 from public.profiles where id = old.user_id))
  then
    raise exception 'There must always be at least one owner. Make someone else an owner first.'
      using errcode = 'P0001';
  end if;
  return coalesce(new, old);
end;
$$;

drop trigger if exists kit_user_roles_keep_owner on public.kit_user_roles;
create trigger kit_user_roles_keep_owner
  before update of role_key or delete on public.kit_user_roles
  for each row execute function private.keep_an_owner();

revoke all on function private.keep_an_owner() from public, anon, authenticated;

-- ----------------------------------------------------------------------------
-- Backfill existing users. cms.users (Payload) holds today's roles when this
-- runs on an existing install; a fresh database has no users yet.
-- ----------------------------------------------------------------------------
do $$
begin
  if to_regclass('cms.users_roles') is not null and to_regclass('cms.users') is not null then
    execute $q$
      insert into public.kit_user_roles (user_id, role_key)
      select p.id,
             case
               when bool_or(ur.value = 'admin') then 'admin'
               when bool_or(ur.value = 'editor') then 'editor'
               when bool_or(ur.value = 'author') then 'author'
               else 'member'
             end
        from public.profiles p
        join cms.users u on u.supabase_user_id = p.id::text
        left join cms.users_roles ur on ur.parent_id = u.id
       where not p.is_anonymous
       group by p.id
      on conflict (user_id) do nothing
    $q$;
  end if;
exception when others then
  -- The CMS schema differs (older Payload); the per-user fallback covers it.
  raise notice 'kit roles: cms.users backfill skipped (%)', sqlerrm;
end;
$$;

insert into public.kit_user_roles (user_id, role_key)
select p.id, case when p.is_staff then 'admin' else 'member' end
  from public.profiles p
 where not p.is_anonymous
on conflict (user_id) do nothing;

-- The founder (oldest staff profile) becomes the owner; is_staff follows.
update public.kit_user_roles ur
   set role_key = 'owner'
 where ur.user_id = (
         select p.id from public.profiles p
           join public.kit_user_roles k on k.user_id = p.id
           join public.kit_roles r on r.key = k.role_key and r.kind = 'staff'
          where not p.is_anonymous
          order by (k.role_key = 'admin') desc, p.created_at
          limit 1)
   and not exists (select 1 from public.kit_user_roles where role_key = 'owner');

-- ----------------------------------------------------------------------------
-- RLS: catalog and roles are readable by signed-in users (the app shell and
-- Payload read them); people see their own role row, and people managers
-- see everyone's. Writes only through the RPCs below.
-- ----------------------------------------------------------------------------
alter table public.kit_roles enable row level security;
alter table public.kit_permissions enable row level security;
alter table public.kit_role_permissions enable row level security;
alter table public.kit_user_roles enable row level security;

drop policy if exists "kit_roles: read" on public.kit_roles;
create policy "kit_roles: read" on public.kit_roles
  for select to authenticated using (true);

drop policy if exists "kit_permissions: read" on public.kit_permissions;
create policy "kit_permissions: read" on public.kit_permissions
  for select to authenticated using (true);

drop policy if exists "kit_role_permissions: read" on public.kit_role_permissions;
create policy "kit_role_permissions: read" on public.kit_role_permissions
  for select to authenticated using (true);

drop policy if exists "kit_user_roles: read own or people managers" on public.kit_user_roles;
create policy "kit_user_roles: read own or people managers" on public.kit_user_roles
  for select to authenticated
  using (user_id = (select auth.uid()) or (select public.has_permission('admin.people', 'all')));

revoke insert, update, delete on public.kit_roles, public.kit_permissions,
  public.kit_role_permissions, public.kit_user_roles from anon, authenticated;
grant select on public.kit_roles, public.kit_permissions,
  public.kit_role_permissions, public.kit_user_roles to authenticated;

-- ----------------------------------------------------------------------------
-- RPCs (Roles & Permissions page, Users). Each checks the caller and writes
-- an audit event.
-- ----------------------------------------------------------------------------
create or replace function private.assert_signed_in()
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
begin
  if me is null or coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) then
    raise exception 'Sign in first.' using errcode = '42501';
  end if;
  return me;
end;
$$;

revoke all on function private.assert_signed_in() from public, anon;
grant execute on function private.assert_signed_in() to authenticated, service_role;

-- Whether the caller may edit this role: roles.manage, and only owners touch
-- the owner and admin roles.
create or replace function private.can_edit_role(_role text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.has_permission('roles.manage', 'all')
     and (_role not in ('owner', 'admin') or public.caller_role() = 'owner');
$$;

revoke all on function private.can_edit_role(text) from public, anon, authenticated;

create or replace function private.audit_roles(_action text, _details jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.audit_emit(
    _action, (select auth.uid()), 'user', 'role',
    coalesce(_details ->> 'role', _details ->> 'user'), null, _details
  );
exception when others then
  -- Auditing never blocks the change.
  raise warning 'kit roles: audit failed (%)', sqlerrm;
end;
$$;

revoke all on function private.audit_roles(text, jsonb) from public, anon, authenticated;

-- Create or edit a role. New roles copy their base role's permissions
-- (partner-kind roles only keep partner_ok keys).
create or replace function public.kit_save_role(
  _key text,
  _label text,
  _description text default null,
  _kind text default null,
  _based_on text default null
)
returns public.kit_roles
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := private.assert_signed_in();
  existing public.kit_roles;
  base public.kit_roles;
  result public.kit_roles;
begin
  if not public.has_permission('roles.manage', 'all') then
    raise exception 'You can''t manage roles.' using errcode = '42501';
  end if;
  select * into existing from public.kit_roles where key = _key;
  if found then
    if not private.can_edit_role(_key) then
      raise exception 'Only owners can change the Owner and Admin roles.' using errcode = '42501';
    end if;
    update public.kit_roles
       set label = coalesce(nullif(btrim(_label), ''), label),
           description = _description,
           updated_at = now()
     where key = _key
     returning * into result;
    perform private.audit_roles('roles.update', jsonb_build_object('role', _key));
    return result;
  end if;

  if _kind not in ('staff', 'partner') then
    raise exception 'A new role is a staff role or a partner role.' using errcode = '22023';
  end if;
  select * into base from public.kit_roles where key = coalesce(_based_on, case when _kind = 'partner' then 'partner' else 'author' end);
  if not found or base.kind <> _kind then
    raise exception 'Base a % role on another % role.', _kind, _kind using errcode = '22023';
  end if;
  if base.key in ('owner') then
    raise exception 'Roles can''t be based on Owner.' using errcode = '22023';
  end if;
  -- A role can't outrank its creator's.
  insert into public.kit_roles (key, label, description, kind, is_system, rank, based_on)
  values (_key, btrim(_label), _description, _kind, false, greatest(base.rank - 1, 1), base.key)
  returning * into result;

  insert into public.kit_role_permissions (role_key, permission_key, level, customized)
  select _key, p.key,
         case when _kind = 'partner' and not p.partner_ok then 'none'
              else coalesce(rp.level, 'none') end,
         false
    from public.kit_permissions p
    left join public.kit_role_permissions rp on rp.role_key = base.key and rp.permission_key = p.key
  on conflict do nothing;

  perform private.audit_roles('roles.create', jsonb_build_object('role', _key, 'based_on', base.key, 'kind', _kind));
  return result;
end;
$$;

-- Delete a custom role that nobody holds.
create or replace function public.kit_delete_role(_key text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := private.assert_signed_in();
  r public.kit_roles;
begin
  select * into r from public.kit_roles where key = _key;
  if not found then
    return;
  end if;
  if r.is_system then
    raise exception 'Built-in roles can''t be deleted.' using errcode = '42501';
  end if;
  if not private.can_edit_role(_key) then
    raise exception 'You can''t manage roles.' using errcode = '42501';
  end if;
  if exists (select 1 from public.kit_user_roles where role_key = _key) then
    raise exception 'People still have this role. Give them another role first.' using errcode = 'P0001';
  end if;
  update public.organizations set partner_default_role = null where partner_default_role = _key;
  delete from public.kit_roles where key = _key;
  perform private.audit_roles('roles.delete', jsonb_build_object('role', _key));
end;
$$;

-- Set levels: {"crm.account.read":"all", …}. Owner's levels are fixed
-- (everything) so the site can't lock itself out.
create or replace function public.kit_set_role_permissions(_role text, _levels jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := private.assert_signed_in();
  r public.kit_roles;
  item record;
  p public.kit_permissions;
  n integer := 0;
begin
  select * into r from public.kit_roles where key = _role;
  if not found then
    raise exception 'No such role.' using errcode = 'P0002';
  end if;
  if r.key = 'owner' then
    raise exception 'The Owner role always has every permission.' using errcode = '42501';
  end if;
  if r.kind = 'member' then
    raise exception 'Members have no staff permissions.' using errcode = '42501';
  end if;
  if not private.can_edit_role(_role) then
    raise exception 'Only owners can change the Owner and Admin roles.' using errcode = '42501';
  end if;
  for item in select * from jsonb_each_text(coalesce(_levels, '{}'::jsonb)) loop
    select * into p from public.kit_permissions where key = item.key;
    if not found then
      raise exception 'Unknown permission %.', item.key using errcode = '22023';
    end if;
    if not (item.value = any (p.levels)) then
      raise exception '% can''t be set to %.', item.key, item.value using errcode = '22023';
    end if;
    if r.kind = 'partner' and item.value <> 'none' and not p.partner_ok then
      raise exception 'Partner roles can''t have %.', item.key using errcode = '22023';
    end if;
    -- Nobody removes their own way back in.
    if item.key = 'roles.manage' and item.value <> 'all' and r.key = public.caller_role() then
      raise exception 'You can''t take Manage roles away from your own role.' using errcode = '42501';
    end if;
    insert into public.kit_role_permissions (role_key, permission_key, level, customized)
    values (_role, item.key, item.value, true)
    on conflict (role_key, permission_key) do update set level = excluded.level, customized = true;
    n := n + 1;
  end loop;
  update public.kit_roles set updated_at = now() where key = _role;
  perform private.audit_roles('roles.permissions', jsonb_build_object('role', _role, 'levels', _levels));
  return n;
end;
$$;

-- Put a role's permissions back to the defaults.
create or replace function public.kit_reset_role_permissions(_role text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := private.assert_signed_in();
begin
  if not private.can_edit_role(_role) or _role = 'owner' then
    raise exception 'You can''t reset this role.' using errcode = '42501';
  end if;
  update public.kit_role_permissions set customized = false where role_key = _role;
  delete from public.kit_role_permissions where role_key = _role;
  -- Custom roles copy their base again; built-ins take the catalog defaults.
  insert into public.kit_role_permissions (role_key, permission_key, level)
  select _role, p.key, private.default_level(_role, p.key) from public.kit_permissions p
  on conflict do nothing;
  perform private.audit_roles('roles.reset', jsonb_build_object('role', _role));
end;
$$;

-- Give someone a role. People managers may; Owner and Admin (granting or
-- taking away) need an owner. Nobody changes their own role except an owner
-- handing over (the owner invariant still holds).
create or replace function public.kit_set_user_role(_user uuid, _role text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  cur text;
  service boolean := coalesce((select auth.role()) = 'service_role', false) or me is null;
begin
  if not exists (select 1 from public.kit_roles where key = _role) then
    raise exception 'No such role.' using errcode = 'P0002';
  end if;
  select role_key into cur from public.kit_user_roles where user_id = _user;
  if not service then
    perform private.assert_signed_in();
    if not public.has_permission('admin.people', 'all') then
      raise exception 'You can''t change people''s roles.' using errcode = '42501';
    end if;
    if (coalesce(cur, '') in ('owner', 'admin') or _role in ('owner', 'admin'))
       and public.caller_role() <> 'owner' then
      raise exception 'Only owners can grant or remove Owner and Admin.' using errcode = '42501';
    end if;
    if _user = me and public.caller_role() <> 'owner' then
      raise exception 'You can''t change your own role. Ask an owner.' using errcode = '42501';
    end if;
  end if;
  if exists (select 1 from public.profiles where id = _user and is_anonymous) then
    raise exception 'Guests can''t have a role.' using errcode = '22023';
  end if;
  insert into public.kit_user_roles (user_id, role_key, updated_by)
  values (_user, _role, me)
  on conflict (user_id) do update
    set role_key = excluded.role_key, updated_at = now(), updated_by = excluded.updated_by;
  perform private.audit_roles('roles.assign', jsonb_build_object('user', _user, 'from', cur, 'to', _role));
end;
$$;

revoke all on function public.kit_save_role(text, text, text, text, text) from public, anon;
revoke all on function public.kit_delete_role(text) from public, anon;
revoke all on function public.kit_set_role_permissions(text, jsonb) from public, anon;
revoke all on function public.kit_reset_role_permissions(text) from public, anon;
revoke all on function public.kit_set_user_role(uuid, text) from public, anon;
grant execute on function public.kit_save_role(text, text, text, text, text) to authenticated, service_role;
grant execute on function public.kit_delete_role(text) to authenticated, service_role;
grant execute on function public.kit_set_role_permissions(text, jsonb) to authenticated, service_role;
grant execute on function public.kit_reset_role_permissions(text) to authenticated, service_role;
grant execute on function public.kit_set_user_role(uuid, text) to authenticated, service_role;
