/**
 * The staff grants list: listGrants() (filters, counts, paging) and the
 * GET /admin/grants route (staff only, query parsing, audit).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { ModRouteContext } from "@acme/mod-kit/server";

import { GRANT_PAGE_MAX, listGrants } from "../src/server/core/grants";
import { memoryDb } from "./memory-db";

const NOW = Date.parse("2030-06-01T00:00:00.000Z");
const ORG = "00000000-0000-4000-8000-0000000000aa";

function grant(
  n: number,
  extra: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    id: `manual:${n}`,
    provider: "manual",
    user_id: `u${n}`,
    org_id: null,
    status: "active",
    current_period_end: null,
    created_at: new Date(NOW - n * 60_000).toISOString(),
    price_id: "manual:price:7",
    note: null,
    ...extra,
  };
}

function seed() {
  return {
    mod_billing_subscriptions: [
      grant(1, { note: "Provided by Acme: project 1" }),
      grant(2, { note: "Provided by Acme: project 2" }),
      grant(3, { note: "Provided by Globex: ref" }),
      grant(4, { note: "Staff comp" }),
      grant(5, { org_id: ORG, user_id: "owner", note: "Provided by acme: w" }),
      // Ended: past its end date, or revoked.
      grant(6, {
        note: "Provided by Acme: old",
        current_period_end: "2030-01-01T00:00:00.000Z",
      }),
      grant(7, { note: "Provided by Globex: gone", status: "canceled" }),
      // Paid purchases never show.
      {
        ...grant(8, { note: "Provided by Acme: x" }),
        provider: "stripe",
        id: "sub_8",
      },
    ],
    mod_billing_prices: [{ id: "manual:price:7", product_id: "manual:plan:7" }],
    mod_billing_products: [{ id: "manual:plan:7", name: "Pro" }],
    profiles: [
      { id: "u1", email: "one@example.com" },
      { id: "u2", email: "two@example.com" },
    ],
    organizations: [{ id: ORG, name: "Workspace A", owner_id: "owner" }],
  };
}

describe("listGrants", () => {
  it("lists grants in effect with plan, subject, provider and counts", async () => {
    const db = memoryDb(seed());
    const list = await listGrants(db.admin, { now: NOW });
    expect(list.total).toBe(5);
    expect(list.matched).toBe(5);
    expect(list.providers).toEqual([
      { name: "Acme", count: 3 },
      { name: "Globex", count: 1 },
    ]);
    expect(list.grants[0]).toMatchObject({
      id: "manual:1",
      planName: "Pro",
      status: "active",
      endsAt: null,
      providedBy: "Acme",
      subject: { kind: "user", id: "u1", email: "one@example.com" },
    });
    expect(list.grants.find((g) => g.id === "manual:5")?.subject).toEqual({
      kind: "org",
      id: ORG,
      name: "Workspace A",
    });
    expect(list.grants.find((g) => g.id === "manual:4")?.providedBy).toBeNull();
    expect(list.nextOffset).toBeNull();
  });

  it("filters by provider, case-insensitively", async () => {
    const db = memoryDb(seed());
    const list = await listGrants(db.admin, { providedBy: "ACME", now: NOW });
    expect(list.grants.map((g) => g.id)).toEqual([
      "manual:1",
      "manual:2",
      "manual:5",
    ]);
    expect(list.matched).toBe(3);
    expect(list.total).toBe(5);
  });

  it("status=all adds ended grants, marking expired ones", async () => {
    const db = memoryDb(seed());
    const list = await listGrants(db.admin, { status: "all", now: NOW });
    expect(list.total).toBe(7);
    const byId = new Map(list.grants.map((g) => [g.id, g.status]));
    expect(byId.get("manual:6")).toBe("expired");
    expect(byId.get("manual:7")).toBe("canceled");
    expect(byId.has("sub_8")).toBe(false);
  });

  it("pages with limit and offset, capping the page size", async () => {
    const db = memoryDb(seed());
    const first = await listGrants(db.admin, { limit: 2, now: NOW });
    expect(first.grants.map((g) => g.id)).toEqual(["manual:1", "manual:2"]);
    expect(first.nextOffset).toBe(2);
    const last = await listGrants(db.admin, { limit: 2, offset: 4, now: NOW });
    expect(last.grants.map((g) => g.id)).toEqual(["manual:5"]);
    expect(last.nextOffset).toBeNull();

    const many = memoryDb({
      mod_billing_subscriptions: Array.from({ length: 150 }, (_, i) =>
        grant(i + 1),
      ),
    });
    const big = await listGrants(many.admin, { limit: 1000, now: NOW });
    expect(big.grants).toHaveLength(GRANT_PAGE_MAX);
    expect(big.nextOffset).toBe(GRANT_PAGE_MAX);
  });
});

// ---- The route -------------------------------------------------------------

const state = vi.hoisted((): { db: unknown } => ({ db: null }));

vi.mock("../src/server/admin-client", () => ({
  createAdminClient: () => (state.db as { admin: unknown }).admin,
}));

const { staffRoutes } = await import("../src/server/staff");

function ctx(isStaff: boolean): ModRouteContext {
  const supabase = {
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: () =>
            Promise.resolve({ data: { is_staff: isStaff }, error: null }),
        }),
      }),
    }),
  };
  return {
    user: { id: "staff-1", is_anonymous: false },
    supabase,
    params: {},
  } as unknown as ModRouteContext;
}

const route = staffRoutes["GET /admin/grants"];
const call = (qs: string, staff = true) => {
  if (!route) throw new Error("route missing");
  return route(
    new Request(`http://localhost/api/mod/billing/admin/grants${qs}`),
    ctx(staff),
  );
};

describe("GET /admin/grants", () => {
  let db: ReturnType<typeof memoryDb>;
  beforeEach(() => {
    db = memoryDb(seed());
    state.db = db;
  });

  it("is staff only", async () => {
    const res = await call("", false);
    expect(res.status).toBe(403);
    expect(db.rpcCalls).toHaveLength(0);
  });

  it("filters by provider and audits the view", async () => {
    const res = await call("?providedBy=Globex");
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      grants: { id: string; providedBy: string }[];
      matched: number;
      providers: unknown[];
      nextCursor: string | null;
    };
    expect(body.grants.map((g) => g.id)).toEqual(["manual:3"]);
    expect(body.matched).toBe(1);
    expect(body.providers).toHaveLength(2);
    expect(body.nextCursor).toBeNull();
    expect(db.rpcCalls).toContainEqual({
      fn: "audit_log_event",
      args: expect.objectContaining({
        _action: "billing.grants_viewed",
        _actor_id: "staff-1",
        _meta: { providedBy: "Globex", status: "active" },
      }) as unknown,
    });
  });

  it("pages with limit and cursor", async () => {
    const first = (await (await call("?limit=2")).json()) as {
      grants: { id: string }[];
      nextCursor: string | null;
    };
    expect(first.grants).toHaveLength(2);
    expect(first.nextCursor).toBe("2");
    const next = (await (
      await call(`?limit=2&cursor=${first.nextCursor}&status=all`)
    ).json()) as { grants: { id: string }[] };
    expect(next.grants.map((g) => g.id)).toEqual(["manual:3", "manual:4"]);
  });

  it("rejects a bad query", async () => {
    expect((await call("?limit=101")).status).toBe(400);
    expect((await call("?limit=0")).status).toBe(400);
    expect((await call("?status=expired")).status).toBe(400);
    expect((await call("?cursor=-1")).status).toBe(400);
  });
});
