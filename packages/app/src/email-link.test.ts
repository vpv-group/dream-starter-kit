import { describe, expect, it, vi } from "vitest";

import type { AppSupabaseClient } from "@acme/api";

import { emailLinkType, verifyEmailLink } from "./auth";

describe("emailLinkType", () => {
  it("defaults to signup like the web page", () => {
    expect(emailLinkType(null)).toBe("signup");
    expect(emailLinkType(undefined)).toBe("signup");
  });

  it("accepts the kit templates' types and refuses others", () => {
    for (const t of ["signup", "magiclink", "email", "email_change"]) {
      expect(emailLinkType(t)).toBe(t);
    }
    expect(emailLinkType("recovery")).toBeNull();
    expect(emailLinkType("invite")).toBeNull();
    expect(emailLinkType("nonsense")).toBeNull();
  });
});

describe("verifyEmailLink", () => {
  const clientWith = (result: unknown) => {
    const verifyOtp = vi.fn().mockResolvedValue(result);
    return {
      client: { auth: { verifyOtp } } as unknown as AppSupabaseClient,
      verifyOtp,
    };
  };

  it("verifies the token hash and reports the session", async () => {
    const { client, verifyOtp } = clientWith({
      data: { session: { access_token: "x" } },
      error: null,
    });
    await expect(verifyEmailLink(client, "hash", "magiclink")).resolves.toEqual(
      { signedIn: true },
    );
    expect(verifyOtp).toHaveBeenCalledWith({
      token_hash: "hash",
      type: "magiclink",
    });
  });

  it("reports the first email-change confirmation as not signed in", async () => {
    const { client } = clientWith({ data: { session: null }, error: null });
    await expect(
      verifyEmailLink(client, "hash", "email_change"),
    ).resolves.toEqual({ signedIn: false });
  });

  it("throws the auth error (used or expired link)", async () => {
    const { client } = clientWith({
      data: { session: null },
      error: new Error("Token has expired or is invalid"),
    });
    await expect(verifyEmailLink(client, "hash", "signup")).rejects.toThrow(
      /expired/,
    );
  });
});
