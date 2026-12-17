import { describe, expect, it, vi } from "vitest";

import { authenticateRequest, isSessionBearer } from "./route-auth-core";

const b64 = (value: unknown) =>
  Buffer.from(JSON.stringify(value)).toString("base64url");
/** An unsigned JWT-shaped token with these claims. */
const jwt = (claims: Record<string, unknown>) =>
  `${b64({ alg: "HS256", typ: "JWT" })}.${b64(claims)}.c2lnbmF0dXJl`;

const SESSION = `Bearer ${jwt({
  sub: "5b1f6f0e-8a52-4d0f-9d3a-0c7f2f0a9b11",
  role: "authenticated",
  aud: "authenticated",
})}`;
// What a module might take on a public route of its own.
const BASIC = `Basic ${Buffer.from("client-id:client-secret").toString("base64")}`;
const OPAQUE = "Bearer a-cron-or-api-secret";
const MODULE_JWT = `Bearer ${jwt({ sub: "client-1", scope: "read", iss: "a-module" })}`;

describe("isSessionBearer", () => {
  it("accepts a bearer JWT that names a user and a role", () => {
    expect(isSessionBearer(SESSION)).toBe(true);
    expect(isSessionBearer(SESSION.replace("Bearer", "bearer"))).toBe(true);
    // An anonymous visitor's session is still a session.
    expect(
      isSessionBearer(
        `Bearer ${jwt({ sub: "u1", role: "authenticated", is_anonymous: true })}`,
      ),
    ).toBe(true);
  });

  it("refuses credentials that aren't a session", () => {
    expect(isSessionBearer(null)).toBe(false);
    expect(isSessionBearer("")).toBe(false);
    expect(isSessionBearer(BASIC)).toBe(false);
    expect(isSessionBearer(OPAQUE)).toBe(false);
    expect(isSessionBearer(MODULE_JWT)).toBe(false);
    // An API key in JWT form names a role but no user.
    expect(isSessionBearer(`Bearer ${jwt({ role: "anon", iss: "x" })}`)).toBe(
      false,
    );
    expect(isSessionBearer("Bearer a.b.c")).toBe(false);
    expect(isSessionBearer("Bearer a..c")).toBe(false);
    expect(isSessionBearer(`Bearer ${b64("text")}.${b64("text")}.sig`)).toBe(
      false,
    );
    expect(isSessionBearer(SESSION.replace("Bearer ", "Token "))).toBe(false);
  });
});

interface FakeUser {
  id: string;
  is_anonymous?: boolean;
}

function fakeDeps(user: FakeUser | null) {
  const client = (kind: string, header?: string) => ({
    kind,
    header,
    auth: {
      getUser: vi.fn(() =>
        Promise.resolve(
          user
            ? { data: { user }, error: null }
            : { data: { user: null }, error: new Error("no session") },
        ),
      ),
    },
  });
  const made: ReturnType<typeof client>[] = [];
  const make = (kind: string, header?: string) => {
    const c = client(kind, header);
    made.push(c);
    return c;
  };
  return {
    made,
    /** How many times the auth server was asked who the caller is. */
    lookups: () =>
      made.reduce((n, c) => n + c.auth.getUser.mock.calls.length, 0),
    deps: {
      bearerClient: vi.fn((header: string) => make("bearer", header)),
      cookieClient: vi.fn(() => Promise.resolve(make("cookie"))),
      anonClient: vi.fn(() => make("anon")),
    },
  };
}

const member: FakeUser = { id: "u1" };
const visitor: FakeUser = { id: "v1", is_anonymous: true };

describe("authenticateRequest", () => {
  it("uses the session cookie when there is no Authorization header", async () => {
    const { deps, lookups } = fakeDeps(member);
    const auth = await authenticateRequest(null, deps);
    expect(auth.user).toEqual(member);
    expect(auth.supabase.kind).toBe("cookie");
    expect(lookups()).toBe(1);
    expect(deps.bearerClient).not.toHaveBeenCalled();
  });

  it("uses a session bearer (native), sent as it arrived", async () => {
    const { deps, lookups } = fakeDeps(member);
    const auth = await authenticateRequest(SESSION, deps);
    expect(auth.user).toEqual(member);
    expect(auth.supabase).toMatchObject({ kind: "bearer", header: SESSION });
    expect(lookups()).toBe(1);
    expect(deps.cookieClient).not.toHaveBeenCalled();
  });

  it("answers no user when the auth server refuses the bearer", async () => {
    const { deps } = fakeDeps(null);
    expect((await authenticateRequest(SESSION, deps)).user).toBeNull();
  });

  it("keeps anonymous visitors out unless the route allows them", async () => {
    expect(
      (await authenticateRequest(SESSION, fakeDeps(visitor).deps)).user,
    ).toBeNull();
    expect(
      (
        await authenticateRequest(SESSION, fakeDeps(visitor).deps, {
          allowAnonymous: true,
        })
      ).user,
    ).toEqual(visitor);
  });

  // A public route that takes its own credentials in `Authorization`.
  for (const [name, header] of [
    ["Basic client credentials", BASIC],
    ["an opaque bearer secret", OPAQUE],
    ["a bearer token the module signed itself", MODULE_JWT],
  ] as const) {
    it(`never sends ${name} to the auth server (public route)`, async () => {
      const { deps, lookups, made } = fakeDeps(member);
      const auth = await authenticateRequest(header, deps, {
        allowAnonymous: true,
      });
      // No session, no lookup, and no client built around the header.
      expect(auth.user).toBeNull();
      expect(lookups()).toBe(0);
      expect(deps.bearerClient).not.toHaveBeenCalled();
      // The session cookie is not used in its place either.
      expect(deps.cookieClient).not.toHaveBeenCalled();
      expect(auth.supabase.kind).toBe("anon");
      expect(made.every((c) => c.header === undefined)).toBe(true);
    });
  }

  it("refuses a non-session header on a signed-in route without a lookup", async () => {
    const { deps, lookups } = fakeDeps(member);
    const auth = await authenticateRequest(OPAQUE, deps);
    expect(auth.user).toBeNull();
    expect(lookups()).toBe(0);
  });
});
