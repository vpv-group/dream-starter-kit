/**
 * The CMS copy of the ledger (mod-billing-subscriptions): payments fill the
 * Amount column without moving backwards, and ledger-only purchases (staff
 * grants) get a copy.
 */
import type { Payload } from "payload";
import { describe, expect, it } from "vitest";

import {
  projectLedgerRowToCms,
  projectPaymentToCms,
} from "../src/payload/project";
import { memoryDb } from "./memory-db";

type Doc = Record<string, unknown> & { id: number };

function fakePayload(initial: Doc[] = []) {
  const subs = initial.map((d) => ({ ...d }));
  const users: Doc[] = [{ id: 5, supabaseUserId: "u1" }];
  let nextId = 100;
  const payload = {
    logger: { warn: () => undefined },
    find: ({ collection }: { collection: string }) => {
      if (collection === "users") {
        return Promise.resolve({ docs: users });
      }
      return Promise.resolve({ docs: subs.slice(0, 1) });
    },
    create: ({ data }: { data: Record<string, unknown> }) => {
      const doc = { id: nextId++, ...data };
      subs.push(doc);
      return Promise.resolve(doc);
    },
    update: ({ id, data }: { id: number; data: Record<string, unknown> }) => {
      const doc = subs.find((d) => d.id === id);
      Object.assign(doc ?? {}, data);
      return Promise.resolve(doc);
    },
  } as unknown as Payload;
  return { payload, subs };
}

describe("projectPaymentToCms", () => {
  const payment = { provider: "stripe", id: "sub_1", at: "", amount: 1900 };

  it("fills the last payment on an existing copy", async () => {
    const { payload, subs } = fakePayload([{ id: 1 }]);
    const done = await projectPaymentToCms(payload, {
      ...payment,
      at: "2026-02-01T00:00:00.000Z",
    });
    expect(done).toBe(true);
    expect(subs[0]).toMatchObject({
      lastPaymentAt: "2026-02-01T00:00:00.000Z",
      lastPaymentAmount: 1900,
    });
  });

  it("never replaces a newer payment with an older one", async () => {
    const { payload, subs } = fakePayload([
      {
        id: 1,
        lastPaymentAt: "2026-03-01T00:00:00.000Z",
        lastPaymentAmount: 7,
      },
    ]);
    const done = await projectPaymentToCms(payload, {
      ...payment,
      at: "2026-02-01T00:00:00.000Z",
    });
    expect(done).toBe(false);
    expect(subs[0]?.lastPaymentAmount).toBe(7);
  });

  it("skips a purchase with no copy yet", async () => {
    const { payload } = fakePayload();
    expect(
      await projectPaymentToCms(payload, {
        ...payment,
        at: "2026-02-01T00:00:00.000Z",
      }),
    ).toBe(false);
  });
});

describe("projectLedgerRowToCms", () => {
  it("copies a staff grant into the CMS list", async () => {
    const db = memoryDb({
      mod_billing_subscriptions: [
        {
          id: "manual:1",
          provider: "manual",
          user_id: "u1",
          org_id: null,
          price_id: "manual:7",
          plan_id: "7",
          status: "active",
          kind: "subscription",
          quantity: 1,
          cancel_at_period_end: false,
          current_period_end: "2027-01-01T00:00:00.000Z",
          created_at: "2026-01-01T00:00:00.000Z",
        },
      ],
    });
    const { payload, subs } = fakePayload();
    await projectLedgerRowToCms(payload, db.admin, "manual:1");
    expect(subs).toEqual([
      expect.objectContaining({
        provider: "manual",
        providerSubscriptionId: "manual:1",
        status: "active",
        plan: 7,
        user: 5,
        currentPeriodEnd: "2027-01-01T00:00:00.000Z",
        startedAt: "2026-01-01T00:00:00.000Z",
      }),
    ]);
    expect(subs[0]).not.toHaveProperty("lastPaymentAt");
  });

  it("does nothing for an unknown id", async () => {
    const { payload, subs } = fakePayload();
    await projectLedgerRowToCms(payload, memoryDb().admin, "manual:nope");
    expect(subs).toEqual([]);
  });
});
