/**
 * Direct DB-state assertions for specs that need to verify what a UI flow
 * actually persisted (e.g. founder.setup.ts asserting sign-up created the
 * auth user + profile). Uses the SERVICE ROLE key from `.env` — fine here
 * because this is server-side test tooling, the same trust level as
 * tooling/rls-tests (golden rule #2: the key never ships in app/client code).
 */
const SUPABASE_URL =
  process.env.NEXT_PUBLIC_SUPABASE_URL ?? "http://127.0.0.1:54321";

interface AdminUser {
  id: string;
  email?: string;
  email_confirmed_at?: string | null;
  is_anonymous?: boolean;
}

interface ProfileRow {
  id: string;
  display_name: string | null;
  is_staff: boolean;
  email: string | null;
  phone: string | null;
  phone_verified_at: string | null;
  phone_skipped_at: string | null;
  title: string | null;
  first_name: string | null;
  last_name: string | null;
  signup_completed_at: string | null;
}

interface ContentFavoriteRow {
  user_id: string;
  collection: string;
  item_id: string;
}

function serviceHeaders(): Record<string, string> {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) {
    throw new Error(
      "SUPABASE_SERVICE_ROLE_KEY missing from .env — required for DB-state " +
        "assertions. Locally `supabase status` prints it; CI provisions it.",
    );
  }
  return { apikey: key, Authorization: `Bearer ${key}` };
}

/** Look up the auth.users row for `email` via GoTrue's admin API. */
export async function fetchAuthUserByEmail(
  email: string,
): Promise<AdminUser | undefined> {
  const res = await fetch(`${SUPABASE_URL}/auth/v1/admin/users?per_page=1000`, {
    headers: serviceHeaders(),
  });
  if (!res.ok) {
    throw new Error(`GoTrue admin user list failed: ${res.status}`);
  }
  const { users } = (await res.json()) as { users: AdminUser[] };
  return users.find((u) => u.email === email);
}

/** Delete whoever holds a test number, so a run can verify it again. */
export async function releasePhone(phone: string): Promise<void> {
  const res = await fetch(
    `${SUPABASE_URL}/rest/v1/profiles?phone=eq.${encodeURIComponent(phone)}&select=id`,
    { headers: serviceHeaders() },
  );
  if (!res.ok) throw new Error(`profiles read failed: ${res.status}`);
  for (const { id } of (await res.json()) as { id: string }[]) {
    await deleteAuthUser(id);
  }
}

/** Read a public.profiles row by user id (PostgREST, service role). */
export async function fetchProfile(
  id: string,
): Promise<ProfileRow | undefined> {
  const res = await fetch(
    `${SUPABASE_URL}/rest/v1/profiles?id=eq.${id}&select=id,display_name,is_staff,email,phone,phone_verified_at,phone_skipped_at,title,first_name,last_name,signup_completed_at`,
    { headers: serviceHeaders() },
  );
  if (!res.ok) {
    throw new Error(`profiles read failed: ${res.status}`);
  }
  const rows = (await res.json()) as ProfileRow[];
  return rows[0];
}

/** Fetch an auth.users row by id (incl. `is_anonymous`) via GoTrue admin. */
export async function fetchAuthUser(
  id: string,
): Promise<AdminUser | undefined> {
  const res = await fetch(`${SUPABASE_URL}/auth/v1/admin/users/${id}`, {
    headers: serviceHeaders(),
  });
  if (!res.ok) return undefined;
  return (await res.json()) as AdminUser;
}

/** Read public.content_favorites rows matching a PostgREST query string. */
export async function fetchContentFavorites(
  query: string,
): Promise<ContentFavoriteRow[]> {
  const res = await fetch(
    `${SUPABASE_URL}/rest/v1/content_favorites?${query}`,
    { headers: serviceHeaders() },
  );
  if (!res.ok) throw new Error(`content_favorites read failed: ${res.status}`);
  return (await res.json()) as ContentFavoriteRow[];
}

/**
 * Webhook-style write of an active subscription for `userId` (the Stripe edge
 * webhook is the only writer in production; here we mimic it so specs can assert
 * the premium-gating outcome without depending on local webhook delivery).
 */
export async function grantActiveSubscription(userId: string): Promise<void> {
  const headers = {
    ...serviceHeaders(),
    "content-type": "application/json",
    Prefer: "resolution=merge-duplicates",
  };
  await fetch(`${SUPABASE_URL}/rest/v1/mod_billing_products`, {
    method: "POST",
    headers,
    body: JSON.stringify({ id: "prod_e2e_paywall", name: "E2E Paywall" }),
  });
  await fetch(`${SUPABASE_URL}/rest/v1/mod_billing_prices`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      id: "price_e2e_paywall",
      product_id: "prod_e2e_paywall",
      active: true,
      unit_amount: 3999,
      currency: "usd",
      type: "recurring",
      interval: "month",
    }),
  });
  const res = await fetch(`${SUPABASE_URL}/rest/v1/mod_billing_subscriptions`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      id: `sub_e2e_paywall_${userId}`,
      user_id: userId,
      price_id: "price_e2e_paywall",
      status: "active",
    }),
  });
  if (!res.ok) {
    throw new Error(`grantActiveSubscription failed: ${res.status}`);
  }
}

/** The names of the tags linked to a user (service role, like the admin UI). */
export async function fetchUserTagNames(userId: string): Promise<string[]> {
  const res = await fetch(
    `${SUPABASE_URL}/rest/v1/user_tags?user_id=eq.${userId}&select=tags(name)`,
    { headers: serviceHeaders() },
  );
  if (!res.ok) throw new Error(`fetchUserTagNames failed: ${res.status}`);
  const rows = (await res.json()) as { tags: { name: string } | null }[];
  return rows.flatMap((r) => (r.tags ? [r.tags.name] : [])).sort();
}

export interface BillingRow {
  id: string;
  status: string;
  kind: string | null;
  provider: string | null;
  plan_id: string | null;
  price_id: string | null;
  store: string | null;
}

/** A user's purchases in billing's ledger (service role). */
export async function fetchBillingRows(userId: string): Promise<BillingRow[]> {
  const res = await fetch(
    `${SUPABASE_URL}/rest/v1/mod_billing_subscriptions?user_id=eq.${userId}&select=id,status,kind,provider,plan_id,price_id,store`,
    { headers: serviceHeaders() },
  );
  if (!res.ok) throw new Error(`fetchBillingRows failed: ${res.status}`);
  return (await res.json()) as BillingRow[];
}

/**
 * A confirmed email+password user, created through GoTrue's admin API (no
 * Mailpit round-trip) — for specs that need extra accounts, e.g. workspace
 * members. Returns the auth user id.
 */
export async function createConfirmedUser(
  email: string,
  password: string,
  displayName: string,
): Promise<string> {
  const res = await fetch(`${SUPABASE_URL}/auth/v1/admin/users`, {
    method: "POST",
    headers: { ...serviceHeaders(), "content-type": "application/json" },
    body: JSON.stringify({
      email,
      password,
      email_confirm: true,
      user_metadata: {
        display_name: displayName,
        // Both names, so the sign-up name step doesn't stand in the way.
        first_name: displayName.split(" ")[0],
        last_name: displayName.split(" ").slice(1).join(" ") || "Tester",
      },
    }),
  });
  if (!res.ok) throw new Error(`createConfirmedUser failed: ${res.status}`);
  return ((await res.json()) as { id: string }).id;
}

/**
 * Make a user staff (profiles.is_staff) — for specs that act as staff
 * without the founder's saved session.
 */
export async function makeStaff(userId: string): Promise<void> {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/profiles?id=eq.${userId}`, {
    method: "PATCH",
    headers: { ...serviceHeaders(), "content-type": "application/json" },
    body: JSON.stringify({ is_staff: true }),
  });
  if (!res.ok) throw new Error(`makeStaff failed: ${res.status}`);
}

/** Delete an auth user (its profile, memberships and purchases cascade). */
export async function deleteAuthUser(id: string): Promise<void> {
  await fetch(`${SUPABASE_URL}/auth/v1/admin/users/${id}`, {
    method: "DELETE",
    headers: serviceHeaders(),
  });
}

/**
 * A workspace owned by `ownerId`, with `members` as [userId, role] pairs
 * (the owner included). Service-role writes, like the RLS suite's fixtures.
 */
export async function createWorkspace(
  name: string,
  slug: string,
  ownerId: string,
  members: [string, "owner" | "admin" | "member"][],
): Promise<string> {
  const headers = {
    ...serviceHeaders(),
    "content-type": "application/json",
    Prefer: "return=representation",
  };
  const res = await fetch(`${SUPABASE_URL}/rest/v1/organizations`, {
    method: "POST",
    headers,
    body: JSON.stringify({ name, slug, owner_id: ownerId }),
  });
  if (!res.ok) throw new Error(`createWorkspace failed: ${res.status}`);
  const [org] = (await res.json()) as { id: string }[];
  if (!org) throw new Error("createWorkspace returned no row");
  // Upsert: creating the organization already made the owner a member.
  const ms = await fetch(
    `${SUPABASE_URL}/rest/v1/memberships?on_conflict=org_id,user_id`,
    {
      method: "POST",
      headers: { ...headers, Prefer: "resolution=merge-duplicates" },
      body: JSON.stringify(
        members.map(([user_id, role]) => ({ org_id: org.id, user_id, role })),
      ),
    },
  );
  if (!ms.ok) throw new Error(`memberships insert failed: ${ms.status}`);
  return org.id;
}

/** Delete a workspace (memberships and its purchases cascade). */
export async function deleteWorkspace(id: string): Promise<void> {
  await fetch(`${SUPABASE_URL}/rest/v1/organizations?id=eq.${id}`, {
    method: "DELETE",
    headers: serviceHeaders(),
  });
}

/**
 * A connected MCP client for `supabaseUserId`, as the OAuth flow would leave
 * it: a registered client and one live refresh token (admin-ai-agents.spec).
 * Returns the client id; `deleteMcpClient` removes it again.
 */
export async function insertMcpConnection(
  clientName: string,
  supabaseUserId: string,
): Promise<string> {
  const clientId = `e2e-${Date.now()}-${crypto.randomUUID().slice(0, 6)}`;
  const post = async (table: string, row: Record<string, unknown>) => {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/${table}`, {
      method: "POST",
      headers: { ...serviceHeaders(), "Content-Type": "application/json" },
      body: JSON.stringify(row),
    });
    if (!res.ok) throw new Error(`${table}: ${res.status} ${await res.text()}`);
  };
  await post("mcp_oauth_clients", {
    id: clientId,
    client_name: clientName,
    redirect_uris: ["http://localhost/callback"],
    grant_types: ["authorization_code", "refresh_token"],
    token_endpoint_auth_method: "none",
  });
  await post("mcp_refresh_tokens", {
    token_hash: `${clientId}-token`,
    client_id: clientId,
    supabase_user_id: supabaseUserId,
    expires_at: new Date(Date.now() + 30 * 86_400_000).toISOString(),
  });
  return clientId;
}

/**
 * A live refresh token of `clientId` for `supabaseUserId`, stored as the
 * OAuth flow stores it (its SHA-256 hash). Returns the token a client would
 * hold, so a spec can try to refresh with it.
 */
export async function insertMcpRefreshToken(
  clientId: string,
  supabaseUserId: string,
): Promise<string> {
  const token = `e2e-${crypto.randomUUID()}${crypto.randomUUID()}`;
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(token),
  );
  const hash = [...new Uint8Array(digest)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  const res = await fetch(`${SUPABASE_URL}/rest/v1/mcp_refresh_tokens`, {
    method: "POST",
    headers: { ...serviceHeaders(), "Content-Type": "application/json" },
    body: JSON.stringify({
      token_hash: hash,
      client_id: clientId,
      supabase_user_id: supabaseUserId,
      scope: "mcp:read mcp:write",
      expires_at: new Date(Date.now() + 30 * 86_400_000).toISOString(),
    }),
  });
  if (!res.ok) {
    throw new Error(`mcp_refresh_tokens: ${res.status} ${await res.text()}`);
  }
  return token;
}

/** How many of a client's refresh tokens are not revoked. */
export async function countMcpUnrevokedTokens(
  clientId: string,
): Promise<number> {
  const res = await fetch(
    `${SUPABASE_URL}/rest/v1/mcp_refresh_tokens?client_id=eq.${encodeURIComponent(clientId)}&revoked_at=is.null&select=token_hash`,
    { headers: serviceHeaders() },
  );
  return ((await res.json()) as unknown[]).length;
}

export async function fetchMcpTokenRevokedAt(
  clientId: string,
): Promise<string | null> {
  const res = await fetch(
    `${SUPABASE_URL}/rest/v1/mcp_refresh_tokens?client_id=eq.${encodeURIComponent(clientId)}&select=revoked_at`,
    { headers: serviceHeaders() },
  );
  const rows = (await res.json()) as { revoked_at: string | null }[];
  return rows[0]?.revoked_at ?? null;
}

export async function deleteMcpClient(clientId: string): Promise<void> {
  await fetch(
    `${SUPABASE_URL}/rest/v1/mcp_oauth_clients?id=eq.${encodeURIComponent(clientId)}`,
    { method: "DELETE", headers: serviceHeaders() },
  );
}

/** The kinds of chat paywall events recorded for a user (service role). */
export async function fetchChatPaywallEvents(
  userId: string,
): Promise<string[]> {
  const res = await fetch(
    `${SUPABASE_URL}/rest/v1/mod_chat_paywall_events?user_id=eq.${userId}&select=kind&order=created_at`,
    { headers: serviceHeaders() },
  );
  if (!res.ok) throw new Error(`fetchChatPaywallEvents failed: ${res.status}`);
  return ((await res.json()) as { kind: string }[]).map((r) => r.kind);
}

/**
 * Site invites (/admin → Users, public.site_invitations — server-only, so
 * service role): read the invite for `email`, or move its expiry to test
 * that the kit token, not Supabase's email OTP, decides when it ends.
 */
export async function fetchSiteInvites(
  email: string,
): Promise<{ status: string; expires_at: string; created_at: string }[]> {
  const res = await fetch(
    `${SUPABASE_URL}/rest/v1/site_invitations?email=eq.${encodeURIComponent(email)}&select=status,expires_at,created_at&order=created_at.asc`,
    { headers: serviceHeaders() },
  );
  if (!res.ok) throw new Error(`site_invitations read failed: ${res.status}`);
  return (await res.json()) as {
    status: string;
    expires_at: string;
    created_at: string;
  }[];
}

export async function setSiteInviteExpiry(
  email: string,
  expiresAt: Date,
): Promise<void> {
  const res = await fetch(
    `${SUPABASE_URL}/rest/v1/site_invitations?email=eq.${encodeURIComponent(email)}&status=eq.pending`,
    {
      method: "PATCH",
      headers: { ...serviceHeaders(), "Content-Type": "application/json" },
      body: JSON.stringify({ expires_at: expiresAt.toISOString() }),
    },
  );
  if (!res.ok) throw new Error(`site_invitations update failed: ${res.status}`);
}

/**
 * An invite as sent before kit 2.21.2 (and still by billing's guest
 * checkout): straight from GoTrue, no kit token, no `invite_expiry_days`, so
 * the template gives it the one-hour /accept-invite?token_hash=… link.
 */
export async function sendLegacyInvite(email: string): Promise<string> {
  const res = await fetch(`${SUPABASE_URL}/auth/v1/invite`, {
    method: "POST",
    headers: { ...serviceHeaders(), "Content-Type": "application/json" },
    body: JSON.stringify({ email }),
  });
  if (!res.ok) throw new Error(`GoTrue invite failed: ${res.status}`);
  return ((await res.json()) as { id: string }).id;
}
