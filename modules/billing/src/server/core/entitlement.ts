import type { SupabaseClient, User } from "@supabase/supabase-js";

import type { Database } from "@acme/api";

import type { AdminClient } from "./types";

/** What the viewer may see, whatever store sold it. */
export interface ViewerEntitlement {
  isPremium: boolean;
  /** Signed in with a permanent account (anonymous users aren't members). */
  isLoggedIn: boolean;
  email: string | null;
}

const NONE: ViewerEntitlement = {
  isPremium: false,
  isLoggedIn: false,
  email: null,
};

/**
 * The viewer's entitlement from their OWN session (RLS read-own on the
 * mod_billing_entitlements view) — the server twin of `usePremium`. Fails
 * closed: any error means not premium, so locked content is never shipped.
 */
export async function entitlementFor(
  supabase: SupabaseClient<Database>,
  user?: User | null,
): Promise<ViewerEntitlement> {
  try {
    const viewer =
      user === undefined ? (await supabase.auth.getUser()).data.user : user;
    if (!viewer || viewer.is_anonymous) return NONE;
    // RLS (security_invoker view) returns the viewer's own entitlements and
    // those of every workspace they belong to — a company plan counts.
    const { data, error } = await supabase
      .from("mod_billing_entitlements")
      .select("entitlement")
      .eq("entitlement", "premium")
      .limit(1);
    return {
      isPremium: !error && data.length > 0,
      isLoggedIn: true,
      email: viewer.email ?? null,
    };
  } catch {
    return NONE;
  }
}

/**
 * Whether a given account holds a paid plan, read with the service-role client
 * (no session to read under): for server work done on someone's behalf, like a
 * linked chat contact messaging from Slack. The person's own purchases count,
 * and so do their workspaces' (a company plan covers every member), matching
 * what `entitlementFor` sees through RLS. Fails closed.
 */
export async function entitlementOfUser(
  admin: AdminClient,
  userId: string,
): Promise<ViewerEntitlement> {
  try {
    const own = await admin
      .from("mod_billing_entitlements")
      .select("entitlement")
      .eq("entitlement", "premium")
      .eq("user_id", userId)
      .limit(1);
    if (own.error) return { ...NONE, isLoggedIn: true };
    if (own.data.length > 0)
      return { isPremium: true, isLoggedIn: true, email: null };

    const { data: memberships, error } = await admin
      .from("memberships")
      .select("org_id")
      .eq("user_id", userId);
    const orgIds = (memberships ?? []).map((m) => m.org_id);
    if (error || orgIds.length === 0) return { ...NONE, isLoggedIn: true };
    const shared = await admin
      .from("mod_billing_entitlements")
      .select("entitlement")
      .eq("entitlement", "premium")
      .in("org_id", orgIds)
      .limit(1);
    return {
      isPremium: !shared.error && shared.data.length > 0,
      isLoggedIn: true,
      email: null,
    };
  } catch {
    return NONE;
  }
}
