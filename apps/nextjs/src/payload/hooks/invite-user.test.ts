import type { PayloadRequest } from "payload";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { adminsDeleteOthers } from "../access";
import { inviteMetadata, inviteUserOnCreate } from "./invite-user";

const sendSiteInvite =
  vi.fn<
    (input: {
      email: string;
      role: string;
      expiryDays: number;
      metadata?: unknown;
    }) => unknown
  >();

vi.mock("~/lib/invites/site-invite", () => ({
  sendSiteInvite: (input: never) => sendSiteInvite(input),
}));
vi.mock("~/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    rpc: () => Promise.resolve({ error: null }),
    from: () => ({
      select: () =>
        Promise.resolve({
          data: [{ key: "member", kind: "member", based_on: null }],
          error: null,
        }),
    }),
  }),
}));
vi.mock("~/lib/site-url", () => ({
  getSiteUrl: () => "http://localhost:3000",
}));

describe("inviteMetadata", () => {
  it("sends the Display Name the admin typed", () => {
    expect(inviteMetadata({ displayName: " Riley ", name: "Acct" })).toEqual({
      display_name: "Riley",
    });
  });

  it("falls back to the Account Name, then to nothing", () => {
    expect(inviteMetadata({ displayName: "  ", name: "Acct" })).toEqual({
      display_name: "Acct",
    });
    expect(inviteMetadata({})).toBeUndefined();
  });
});

describe("inviteUserOnCreate", () => {
  beforeEach(() => {
    sendSiteInvite.mockReset();
    sendSiteInvite.mockResolvedValue({ delivery: "sent", userId: "u1" });
  });

  it("invites with the Display Name, so the mirror keeps it", async () => {
    const run = inviteUserOnCreate as (a: Record<string, unknown>) => unknown;
    const out = await run({
      data: { email: "r@test.local", displayName: "Riley", role: "member" },
      operation: "create",
      req: {
        user: { id: 1, role: "admin", roles: ["admin"] },
        payload: {
          logger: { info: vi.fn() },
          findGlobal: () => Promise.resolve({ inviteExpiryDays: 10 }),
        },
      },
    });
    expect(sendSiteInvite).toHaveBeenCalledWith(
      expect.objectContaining({
        email: "r@test.local",
        role: "member",
        metadata: { display_name: "Riley" },
      }),
    );
    expect(out).toMatchObject({ supabaseUserId: "u1" });
  });

  it("gives the invite the Invite Expiry Days from Authentication", async () => {
    const run = inviteUserOnCreate as (a: Record<string, unknown>) => unknown;
    await run({
      data: { email: "e@test.local", role: "member" },
      operation: "create",
      req: {
        user: { id: 1, role: "admin", roles: ["admin"] },
        payload: {
          logger: { info: vi.fn() },
          findGlobal: () => Promise.resolve({ inviteExpiryDays: 10 }),
        },
      },
    });
    expect(sendSiteInvite).toHaveBeenCalledWith(
      expect.objectContaining({ expiryDays: 10 }),
    );
  });
});

describe("adminsDeleteOthers", () => {
  const req = (roles: string[]) =>
    ({ user: { id: 7, roles } }) as unknown as PayloadRequest;
  const check = (args: { req: PayloadRequest; id?: number }) =>
    (adminsDeleteOthers as (a: unknown) => unknown)(args);

  it("lets an admin remove other accounts, never their own", () => {
    expect(check({ req: req(["admin"]), id: 8 })).toBe(true);
    expect(check({ req: req(["admin"]), id: 7 })).toBe(false);
    expect(check({ req: req(["admin"]) })).toEqual({
      id: { not_equals: 7 },
    });
  });

  it("refuses everyone else", () => {
    expect(check({ req: req(["editor"]), id: 8 })).toBe(false);
  });
});
