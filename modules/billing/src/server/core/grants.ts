import type { AdminClient, BillingSubject } from "./types";
import { grantProvidedBy } from "../../provided-grant";
import { applySubscription, upsertPrice, upsertProduct } from "./ledger";

/**
 * Staff grants ("comp" plans): a no-charge entitlement staff give a person or
 * a workspace from the billing support view. Stored in the ledger like any
 * purchase — provider "manual", store "promotional", who granted it and why —
 * so entitlements, tags and the CMS read them with no special case. A grant
 * may end on a date (the entitlements view stops counting it then, and the
 * daily run marks it canceled). Paid subscriptions are never touched here.
 */

export const GRANT_PROVIDER = "manual";

export interface GrantInput {
  subject: BillingSubject;
  /** The Payload plan it stands for (its name becomes the plan tag). */
  plan: { id: string | number; name: string; entitlement?: string | null };
  /** ISO time it ends; null = until revoked. */
  expiresAt: string | null;
  note?: string | null;
  /** The staff member granting it. */
  grantedBy: string;
  /** Update an existing grant (extend / change) instead of adding one. */
  grantId?: string;
}

/** A workspace's owner (purchases are filed under a user; for a workspace
 *  that nobody in particular bought, it's the owner). */
export async function workspaceOwnerId(
  admin: AdminClient,
  orgId: string,
): Promise<string> {
  const { data, error } = await admin
    .from("organizations")
    .select("owner_id")
    .eq("id", orgId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error("Workspace not found");
  // Staff can set a workspace up before anyone owns it (kit ≥ 2.11).
  if (!data.owner_id) {
    throw new Error("This workspace has no owner yet. Invite an owner first.");
  }
  return data.owner_id;
}

/**
 * The catalog row a grant points at, so tags and /billing show the plan's
 * name. No interval: a grant has no billing cycle.
 */
async function grantPrice(
  admin: AdminClient,
  plan: GrantInput["plan"],
): Promise<string> {
  const productId = `manual:plan:${String(plan.id)}`;
  const priceId = `manual:price:${String(plan.id)}`;
  await upsertProduct(admin, {
    provider: GRANT_PROVIDER,
    id: productId,
    active: true,
    name: plan.name,
  });
  await upsertPrice(admin, {
    provider: GRANT_PROVIDER,
    id: priceId,
    productId,
    active: true,
    unitAmount: 0,
    currency: "usd",
    type: "one_time",
    interval: null,
    intervalCount: null,
  });
  return priceId;
}

/** Add (or update) a grant. Returns its id. */
export async function grantPlan(
  admin: AdminClient,
  input: GrantInput,
): Promise<string> {
  const id = input.grantId ?? `manual:${crypto.randomUUID()}`;
  if (input.grantId && !input.grantId.startsWith("manual:")) {
    throw new Error("Only staff grants can be changed here");
  }
  const userId =
    input.subject.orgId !== undefined
      ? await workspaceOwnerId(admin, input.subject.orgId)
      : input.subject.userId;
  await applySubscription(
    admin,
    {
      provider: GRANT_PROVIDER,
      id,
      userId,
      orgId: input.subject.orgId ?? null,
      priceId: await grantPrice(admin, input.plan),
      status: "active",
      quantity: 1,
      cancelAtPeriodEnd: false,
      currentPeriodEnd: input.expiresAt,
      kind: "subscription",
      planId: String(input.plan.id),
      entitlement: input.plan.entitlement === "members" ? "members" : "premium",
      store: "promotional",
      grantedBy: input.grantedBy,
      note: input.note ?? null,
    },
    null,
  );
  return id;
}

/** End a grant now. Only staff grants; paid purchases are the provider's. */
export async function revokeGrant(
  admin: AdminClient,
  grantId: string,
): Promise<{ userId: string | null; orgId: string | null } | null> {
  if (!grantId.startsWith("manual:")) {
    throw new Error("Only staff grants can be revoked here");
  }
  const { data, error } = await admin
    .from("mod_billing_subscriptions")
    .update({
      status: "canceled",
      current_period_end: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("id", grantId)
    .eq("provider", GRANT_PROVIDER)
    .select("user_id, org_id")
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data ? { userId: data.user_id, orgId: data.org_id } : null;
}

/**
 * Mark grants whose end date passed as canceled (the daily run). Returns the
 * subjects whose tags need a refresh.
 */
export async function expireGrants(
  admin: AdminClient,
): Promise<{ id: string; userId: string | null; orgId: string | null }[]> {
  const { data, error } = await admin
    .from("mod_billing_subscriptions")
    .update({ status: "canceled", updated_at: new Date().toISOString() })
    .eq("provider", GRANT_PROVIDER)
    .in("status", ["active", "trialing"])
    .lt("current_period_end", new Date().toISOString())
    .select("id, user_id, org_id");
  if (error) throw new Error(error.message);
  return data.map((r) => ({ id: r.id, userId: r.user_id, orgId: r.org_id }));
}

/** The most grants the staff list scans (newest first). */
export const GRANT_SCAN_LIMIT = 5000;
/** The most grants one page of the staff list returns. */
export const GRANT_PAGE_MAX = 100;

export type GrantStatusFilter = "active" | "all";

export interface ListGrantsOptions {
  /** Keep grants provided by this name (case-insensitive); empty = all. */
  providedBy?: string | null;
  /** "active" (default): grants in effect now. "all": every grant. */
  status?: GrantStatusFilter;
  /** Page size, 1–{@link GRANT_PAGE_MAX} (default 50). */
  limit?: number;
  /** Rows to skip (the previous page's `nextOffset`). */
  offset?: number;
  now?: number;
}

export type GrantSubject =
  | { kind: "user"; id: string; email: string | null }
  | { kind: "org"; id: string; name: string | null };

export interface GrantListItem {
  id: string;
  subject: GrantSubject | null;
  planName: string | null;
  /** The ledger status; an active grant past its end date reads "expired". */
  status: string;
  /** When it ends (ISO), null when open-ended. */
  endsAt: string | null;
  createdAt: string;
  note: string | null;
  /** Who provides it, from the note (`Provided by <name>: …`). */
  providedBy: string | null;
}

export interface GrantList {
  grants: GrantListItem[];
  /** Grants matching `status`, before the `providedBy` filter. */
  total: number;
  /** Grants matching both filters (what the pages walk through). */
  matched: number;
  /** Grants matching `status` per provider (names compared
   *  case-insensitively), most first. */
  providers: { name: string; count: number }[];
  /** Offset of the next page, null on the last one. */
  nextOffset: number | null;
}

const isLive = (status: string | null, endsAt: string | null, now: number) =>
  (status === "active" || status === "trialing") &&
  (endsAt === null || Date.parse(endsAt) > now);

/**
 * The staff grants list (/billing → Granted plans): no-charge grants, newest
 * first, with who each one is for, its plan's name and who provides it (read
 * from the note, `../../provided-grant.ts`), plus counts per provider.
 * Filtering and paging happen over the newest {@link GRANT_SCAN_LIMIT}
 * grants, so the counts and the provider filter agree.
 */
export async function listGrants(
  admin: AdminClient,
  options: ListGrantsOptions = {},
): Promise<GrantList> {
  const now = options.now ?? Date.now();
  const status = options.status ?? "active";
  const limit = Math.min(
    Math.max(Math.trunc(options.limit ?? 50), 1),
    GRANT_PAGE_MAX,
  );
  const offset = Math.max(Math.trunc(options.offset ?? 0), 0);

  const { data, error } = await admin
    .from("mod_billing_subscriptions")
    .select(
      "id, provider, user_id, org_id, status, current_period_end, created_at, price_id, note",
    )
    .eq("provider", GRANT_PROVIDER)
    .order("created_at", { ascending: false })
    .limit(GRANT_SCAN_LIMIT);
  if (error) throw new Error(error.message);

  const inStatus = data
    .filter(
      (r) => status === "all" || isLive(r.status, r.current_period_end, now),
    )
    .map((r) => ({ ...r, providedBy: grantProvidedBy(r) }));

  // Counted case-insensitively (the filter matches that way too), under the
  // newest grant's spelling.
  const counts = new Map<string, { name: string; count: number }>();
  for (const r of inStatus) {
    if (!r.providedBy) continue;
    const key = r.providedBy.toLowerCase();
    const entry = counts.get(key) ?? { name: r.providedBy, count: 0 };
    entry.count += 1;
    counts.set(key, entry);
  }
  const want = options.providedBy?.trim().toLowerCase() ?? "";
  const matched = want
    ? inStatus.filter((r) => r.providedBy?.toLowerCase() === want)
    : inStatus;
  const page = matched.slice(offset, offset + limit);

  // Plan names (price → product), emails and workspace names for this page.
  const priceIds = [
    ...new Set(page.flatMap((r) => (r.price_id ? [r.price_id] : []))),
  ];
  const planNames = new Map<string, string>();
  if (priceIds.length > 0) {
    const { data: prices } = await admin
      .from("mod_billing_prices")
      .select("id, product_id")
      .in("id", priceIds);
    const productIds = [
      ...new Set(
        (prices ?? []).flatMap((p) => (p.product_id ? [p.product_id] : [])),
      ),
    ];
    const { data: products } =
      productIds.length > 0
        ? await admin
            .from("mod_billing_products")
            .select("id, name")
            .in("id", productIds)
        : { data: [] as { id: string; name: string | null }[] };
    const productName = new Map(
      (products ?? []).map((p) => [p.id, p.name ?? p.id]),
    );
    for (const p of prices ?? []) {
      const name = p.product_id ? productName.get(p.product_id) : undefined;
      if (name) planNames.set(p.id, name);
    }
  }
  const userIds = [
    ...new Set(
      page.flatMap((r) => (!r.org_id && r.user_id ? [r.user_id] : [])),
    ),
  ];
  const emails = new Map<string, string | null>();
  if (userIds.length > 0) {
    const { data: people } = await admin
      .from("profiles")
      .select("id, email")
      .in("id", userIds);
    for (const p of people ?? []) emails.set(p.id, p.email);
  }
  const orgIds = [
    ...new Set(page.flatMap((r) => (r.org_id ? [r.org_id] : []))),
  ];
  const orgNames = new Map<string, string | null>();
  if (orgIds.length > 0) {
    const { data: orgs } = await admin
      .from("organizations")
      .select("id, name")
      .in("id", orgIds);
    for (const o of orgs ?? []) orgNames.set(o.id, o.name);
  }

  const grants: GrantListItem[] = page.map((r) => ({
    id: r.id,
    subject: r.org_id
      ? { kind: "org", id: r.org_id, name: orgNames.get(r.org_id) ?? null }
      : r.user_id
        ? { kind: "user", id: r.user_id, email: emails.get(r.user_id) ?? null }
        : null,
    planName: r.price_id ? (planNames.get(r.price_id) ?? null) : null,
    status:
      (r.status === "active" || r.status === "trialing") &&
      !isLive(r.status, r.current_period_end, now)
        ? "expired"
        : (r.status ?? ""),
    endsAt: r.current_period_end,
    createdAt: r.created_at,
    note: r.note,
    providedBy: r.providedBy,
  }));

  return {
    grants,
    total: inStatus.length,
    matched: matched.length,
    providers: [...counts.values()].sort(
      (a, b) => b.count - a.count || a.name.localeCompare(b.name),
    ),
    nextOffset: offset + limit < matched.length ? offset + limit : null,
  };
}
