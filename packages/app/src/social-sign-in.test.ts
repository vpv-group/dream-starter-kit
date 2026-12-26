import { describe, expect, it, vi } from "vitest";

import type { AppSupabaseClient } from "@acme/api";

import { readOAuthCallback, signInWithAppleToken } from "./social-sign-in";

const read = (query: string) => readOAuthCallback(new URLSearchParams(query));

describe("readOAuthCallback", () => {
  it("returns the code", () => {
    expect(read("code=abc")).toEqual({ kind: "code", code: "abc" });
  });

  it("tells cancelling apart from failing", () => {
    expect(
      read("error=access_denied&error_description=Permissions+error").kind,
    ).toBe("cancelled");
    expect(
      read(
        "error=access_denied&error_code=signup_disabled&error_description=Signups+not+allowed",
      ).kind,
    ).toBe("signups-closed");
    expect(read("error=server_error&error_code=unexpected_failure").kind).toBe(
      "failed",
    );
    expect(read("").kind).toBe("failed");
  });

  it("recognizes an account with no email", () => {
    expect(
      read(
        "error=server_error&error_code=unexpected_failure&error_description=Error+getting+user+email+from+external+provider",
      ).kind,
    ).toBe("no-email");
  });
});

describe("signInWithAppleToken", () => {
  function fakeClient({ refuse }: { refuse?: Error } = {}) {
    const is = vi.fn();
    const chain = { eq: vi.fn(), is, then: undefined };
    chain.eq.mockReturnValue(chain);
    is.mockReturnValue(chain);
    const update = vi.fn().mockReturnValue(chain);
    const signInWithIdToken = vi.fn().mockResolvedValue({
      data: { user: { id: "u1" } },
      error: refuse ?? null,
    });
    const client = {
      auth: { signInWithIdToken },
      from: () => ({ update }),
    } as unknown as AppSupabaseClient;
    return { client, update, is, signInWithIdToken };
  }
  const token = { identityToken: "jwt", nonce: "raw" };

  it("saves the name Apple gives once, only where there is none", async () => {
    const { client, update, is, signInWithIdToken } = fakeClient();
    await signInWithAppleToken(client, {
      ...token,
      firstName: " Ada ",
      lastName: "Lovelace",
    });
    expect(signInWithIdToken).toHaveBeenCalledWith({
      provider: "apple",
      token: "jwt",
      nonce: "raw",
    });
    expect(update).toHaveBeenCalledWith({
      first_name: "Ada",
      last_name: "Lovelace",
    });
    expect(is.mock.calls).toEqual([
      ["first_name", null],
      ["last_name", null],
    ]);
  });

  it("writes nothing when Apple sends no name, or refuses", async () => {
    const later = fakeClient();
    await signInWithAppleToken(later.client, { ...token, firstName: null });
    expect(later.update).not.toHaveBeenCalled();

    const refused = fakeClient({ refuse: new Error("Bad ID token") });
    await expect(
      signInWithAppleToken(refused.client, { ...token, firstName: "Ada" }),
    ).rejects.toThrow("Bad ID token");
    expect(refused.update).not.toHaveBeenCalled();
  });
});
