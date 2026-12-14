-- The remote MCP server's signing secret, provisioned in Supabase Vault so
-- /mcp works on a fresh site with no manual step (docs/MCP.md → Signing
-- secret). MCP_JWT_SECRET in the env still wins; MCP_ENABLED=off still turns
-- the server off.
--
-- kit_mcp_signing_secret() returns the Vault secret `kit_mcp_jwt_secret`,
-- creating a random 256-bit one the first time it is asked for. Two app
-- instances that ask together get the same secret: the loser of the insert
-- race reads the winner's. Service role only (the app's server code).
--
-- Append-only + idempotent-friendly.

create or replace function public.kit_mcp_signing_secret()
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  _secret text;
begin
  if coalesce((select auth.role()), '') in ('authenticated', 'anon') then
    raise exception 'kit_mcp_signing_secret: not allowed' using errcode = '42501';
  end if;

  select s.decrypted_secret into _secret
  from vault.decrypted_secrets s
  where s.name = 'kit_mcp_jwt_secret';
  if coalesce(_secret, '') <> '' then
    return _secret;
  end if;

  _secret := translate(
    rtrim(encode(extensions.gen_random_bytes(32), 'base64'), '='),
    '+/', '-_'
  );
  begin
    perform vault.create_secret(
      _secret,
      'kit_mcp_jwt_secret',
      'Signs the remote MCP server''s OAuth access tokens (created by the kit; MCP_JWT_SECRET overrides it)'
    );
  exception when unique_violation then
    -- Another instance created it first (or an empty one exists): use it,
    -- or fill in the empty one.
    select s.decrypted_secret into strict _secret
    from vault.decrypted_secrets s
    where s.name = 'kit_mcp_jwt_secret';
    if coalesce(_secret, '') = '' then
      _secret := translate(
        rtrim(encode(extensions.gen_random_bytes(32), 'base64'), '='),
        '+/', '-_'
      );
      perform vault.update_secret(
        (select s.id from vault.secrets s where s.name = 'kit_mcp_jwt_secret'),
        _secret
      );
    end if;
  end;
  return _secret;
end;
$$;

revoke execute on function public.kit_mcp_signing_secret() from public, anon, authenticated;
grant execute on function public.kit_mcp_signing_secret() to service_role;
