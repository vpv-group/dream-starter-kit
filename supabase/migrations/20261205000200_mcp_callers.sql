-- ============================================================================
-- MCP callers (docs/MCP.md → Who can connect; docs/ROLES.md).
--
-- The /mcp route verifies its own OAuth token (no Supabase session), so it
-- asks for the caller's access with the service-role client:
--   public.user_access(_user) → {role, kind, partner_org_id, mcp}
-- Server-only (service_role).
-- Expand-only.
-- ============================================================================

create or replace function public.user_access(_user uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'role', r.key,
    'kind', r.kind,
    'partner_org_id', (
      select m.org_id from public.memberships m
        join public.organizations o on o.id = m.org_id and o.kind = 'partner'
       where m.user_id = _user
       order by m.created_at
       limit 1
    ),
    'mcp', private.level_rank(private.role_level(r.key, 'mcp.use')) >= 1
  )
  from public.kit_roles r
  where r.key = private.role_of(_user)
    and exists (select 1 from public.profiles p where p.id = _user and not p.is_anonymous);
$$;

revoke all on function public.user_access(uuid) from public, anon, authenticated;
grant execute on function public.user_access(uuid) to service_role;
