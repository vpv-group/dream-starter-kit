-- Site invitations · docs/AUTH.md → Invites, docs/ERD.md
--
-- Invites sent from /admin → Users (staff and member accounts) now link to
-- the kit's own /invite/{token} page, like workspace invites, instead of
-- Supabase's one-time invite token. The kit token lasts the
-- authentication-settings global's Invite Expiry Days (default 7); the
-- Supabase sign-in token is only minted when the invitee clicks Continue
-- (apps/nextjs/src/lib/invites).
--
-- Server-only, like the mcp_oauth_* tables: RLS enabled with NO policies and
-- privileges revoked from the API roles, so only the service-role client
-- reads or writes it. The plaintext token is never stored (SHA-256 hex, the
-- same as public.invitations.token_hash).
--
-- Expand-only and idempotent.

create table if not exists public.site_invitations (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  -- The invited account (created by the invite). Null only between the row
  -- being written and the Supabase invite returning the new user's id.
  user_id uuid references auth.users (id) on delete cascade,
  role_key text not null default 'member',
  token_hash text not null unique,
  invited_by uuid references auth.users (id) on delete set null,
  status text not null default 'pending'
    check (status in ('pending', 'accepted', 'revoked')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  accepted_at timestamptz
);

-- One live invite per address: sending again rotates it.
create unique index if not exists site_invitations_one_pending_idx
  on public.site_invitations (lower(email))
  where status = 'pending';
create index if not exists site_invitations_user_id_idx
  on public.site_invitations (user_id);
create index if not exists site_invitations_invited_by_idx
  on public.site_invitations (invited_by);

comment on table public.site_invitations is
  'Invites sent from /admin → Users. Server-only (deny-all RLS); the token lives only in the emailed /invite/{token} link.';
comment on column public.site_invitations.token_hash is
  'SHA-256 (hex) of the 32-byte random invite token.';

alter table public.site_invitations enable row level security;

revoke all on public.site_invitations from anon, authenticated;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'payload_cms') then
    revoke all on public.site_invitations from payload_cms;
  end if;
end;
$$;
