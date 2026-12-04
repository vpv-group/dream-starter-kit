-- ============================================================================
-- kit_define_role() — for module migrations (docs/ROLES.md → Modules).
--
-- Modules may not write the kit's role tables, so a module that needs a role
-- (e.g. the CRM turning its old per-person CRM roles into roles once access
-- moved to Roles & Permissions) asks the kit: create `_key` (if missing),
-- copying `_based_on`'s levels, then set `_levels` on it. Only runs outside a
-- signed-in session (migrations, the service role). Returns the key.
-- Expand-only.
-- ============================================================================

create or replace function public.kit_define_role(
  _key text,
  _label text,
  _description text,
  _kind text,
  _based_on text,
  _levels jsonb default '{}'::jsonb
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  base public.kit_roles;
  item record;
begin
  if (select auth.uid()) is not null and coalesce((select auth.role()) <> 'service_role', true) then
    raise exception 'kit_define_role is for migrations and server code' using errcode = '42501';
  end if;
  select * into base from public.kit_roles where key = _based_on;
  if not found or base.kind <> _kind or _kind not in ('staff', 'partner') then
    raise exception 'Base a % role on another % role.', _kind, _kind using errcode = '22023';
  end if;
  if not exists (select 1 from public.kit_roles where key = _key) then
    insert into public.kit_roles (key, label, description, kind, is_system, rank, based_on)
    values (_key, left(_label, 60), _description, _kind, false, greatest(base.rank - 1, 1), base.key);
    insert into public.kit_role_permissions (role_key, permission_key, level, customized)
    select _key, rp.permission_key, rp.level, true
      from public.kit_role_permissions rp where rp.role_key = base.key
    on conflict do nothing;
  end if;
  for item in select * from jsonb_each_text(coalesce(_levels, '{}'::jsonb)) loop
    if exists (select 1 from public.kit_permissions p where p.key = item.key and item.value = any (p.levels)) then
      insert into public.kit_role_permissions (role_key, permission_key, level, customized)
      values (_key, item.key, item.value, true)
      on conflict (role_key, permission_key) do update set level = excluded.level, customized = true;
    end if;
  end loop;
  return _key;
end;
$$;

revoke all on function public.kit_define_role(text, text, text, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.kit_define_role(text, text, text, text, text, jsonb) to service_role;

-- A role's level for a key, for module migrations deciding what to convert
-- (no session: reads as the definer).
create or replace function public.kit_role_level(_role text, _key text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(private.role_level(_role, _key), 'none');
$$;

revoke all on function public.kit_role_level(text, text) from public, anon, authenticated;
grant execute on function public.kit_role_level(text, text) to service_role;
