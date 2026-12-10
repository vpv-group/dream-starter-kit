import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { issueInvite } from "./issue-invite";
import { siteInviteStatus } from "./site-invite";
import { hashInviteToken, inviteExpiresAt, newInviteToken } from "./tokens";

const inviteUserByEmail =
  vi.fn<
    (
      email: string,
      opts: { redirectTo?: string; data?: unknown },
    ) => Promise<unknown>
  >();

const getUserById = vi.fn<(id: string) => Promise<unknown>>();
const updateUserById =
  vi.fn<(id: string, attrs: { user_metadata?: unknown }) => Promise<unknown>>();
let profileRow: { id: string } | null = null;

vi.mock("~/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    auth: { admin: { inviteUserByEmail, getUserById, updateUserById } },
    from: () => ({
      select: () => ({
        ilike: () => ({
          maybeSingle: () => Promise.resolve({ data: profileRow }),
        }),
      }),
    }),
  }),
}));
vi.mock("~/lib/site-url", () => ({
  getSiteUrl: () => "https://app.example.com",
}));

describe("invite tokens", () => {
  it("are 43-char base64url, the shape /invite/{token} accepts", () => {
    const token = newInviteToken();
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(newInviteToken()).not.toBe(token);
  });

  it("hash like public.sha256_hex (SHA-256 hex of the UTF-8 text)", () => {
    expect(hashInviteToken("abc")).toBe(
      createHash("sha256").update("abc").digest("hex"),
    );
    expect(hashInviteToken("abc")).toHaveLength(64);
  });

  it("expire Invite Expiry Days later", () => {
    const now = new Date("2026-12-10T12:00:00.000Z");
    expect(inviteExpiresAt(7, now)).toBe("2026-12-17T12:00:00.000Z");
  });
});

describe("siteInviteStatus", () => {
  const now = new Date("2026-12-10T12:00:00Z");
  it("is valid until it expires, then expired", () => {
    expect(
      siteInviteStatus(
        { status: "pending", expires_at: "2026-12-10T12:00:01Z" },
        now,
      ),
    ).toBe("valid");
    expect(
      siteInviteStatus(
        { status: "pending", expires_at: "2026-12-10T12:00:00Z" },
        now,
      ),
    ).toBe("expired");
  });

  it("reports accepted as used and revoked as revoked", () => {
    const later = "2027-01-01T00:00:00Z";
    expect(
      siteInviteStatus({ status: "accepted", expires_at: later }, now),
    ).toBe("used");
    expect(
      siteInviteStatus({ status: "revoked", expires_at: later }, now),
    ).toBe("revoked");
  });
});

describe("issueInvite", () => {
  beforeEach(() => {
    inviteUserByEmail.mockReset();
    getUserById.mockReset();
    updateUserById.mockReset();
    updateUserById.mockResolvedValue({ error: null });
    profileRow = null;
  });

  it("refreshes a pending account's metadata so a re-invite gets the new link", async () => {
    profileRow = { id: "u9" };
    getUserById.mockResolvedValue({
      data: { user: { id: "u9", email_confirmed_at: null } },
    });
    inviteUserByEmail.mockResolvedValue({
      data: { user: { id: "u9" } },
      error: null,
    });
    await issueInvite({
      email: "old@test.local",
      token: "t",
      metadata: { invite_expiry_days: 7 },
    });
    expect(updateUserById).toHaveBeenCalledWith("u9", {
      user_metadata: { invite_expiry_days: 7 },
    });
    expect(updateUserById.mock.invocationCallOrder[0]).toBeLessThan(
      inviteUserByEmail.mock.invocationCallOrder[0] ?? 0,
    );
  });

  it("leaves a confirmed account's metadata alone", async () => {
    profileRow = { id: "u8" };
    getUserById.mockResolvedValue({
      data: { user: { id: "u8", email_confirmed_at: "2026-01-01T00:00:00Z" } },
    });
    inviteUserByEmail.mockResolvedValue({
      data: { user: null },
      error: { code: "email_exists", message: "exists" },
    });
    await issueInvite({
      email: "member@test.local",
      token: "t",
      metadata: { display_name: "Other" },
    });
    expect(updateUserById).not.toHaveBeenCalled();
  });

  it("links the email to the kit's /invite/{token} page", async () => {
    inviteUserByEmail.mockResolvedValue({
      data: { user: { id: "u1" } },
      error: null,
    });
    const out = await issueInvite({
      email: "a@test.local",
      token: "tok_123456789012345",
      metadata: { invite_expiry_days: 7 },
    });
    expect(out).toEqual({ delivery: "sent", userId: "u1" });
    expect(inviteUserByEmail).toHaveBeenCalledWith("a@test.local", {
      redirectTo: "https://app.example.com/invite/tok_123456789012345",
      data: { invite_expiry_days: 7 },
    });
  });

  it("reports an existing account instead of failing", async () => {
    inviteUserByEmail.mockResolvedValue({
      data: { user: null },
      error: { code: "email_exists", message: "exists" },
    });
    const out = await issueInvite({ email: "b@test.local", token: "t" });
    expect(out).toEqual({ delivery: "existing_account" });
  });
});
