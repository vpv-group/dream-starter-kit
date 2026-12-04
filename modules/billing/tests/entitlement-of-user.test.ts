/**
 * The entitlement of a named account (no session to read under): the person's
 * own purchases and their workspaces', never someone else's.
 */
import { describe, expect, it } from "vitest";

import { entitlementOfUser } from "../src/server/core/entitlement";
import { memoryDb } from "./memory-db";

const ORG = "org-1";

function db() {
  return memoryDb({
    memberships: [
      { id: "m1", org_id: ORG, user_id: "member" },
      { id: "m2", org_id: "org-2", user_id: "outsider" },
    ],
    mod_billing_entitlements: [
      { user_id: "payer", entitlement: "premium", org_id: null },
      { user_id: "owner", entitlement: "premium", org_id: ORG },
    ],
  }).admin;
}

describe("entitlementOfUser", () => {
  it("is premium for the person who paid", async () => {
    expect(await entitlementOfUser(db(), "payer")).toEqual({
      isPremium: true,
      isLoggedIn: true,
      email: null,
    });
  });

  it("covers every member of a workspace that holds a plan", async () => {
    expect((await entitlementOfUser(db(), "member")).isPremium).toBe(true);
  });

  it("is not premium for an account with no plan of its own or its workspaces", async () => {
    expect(await entitlementOfUser(db(), "outsider")).toEqual({
      isPremium: false,
      isLoggedIn: true,
      email: null,
    });
    expect((await entitlementOfUser(db(), "nobody")).isPremium).toBe(false);
  });
});
