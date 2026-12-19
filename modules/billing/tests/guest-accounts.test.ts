/**
 * Guest buyers: a payment from an email with no account creates one (and
 * emails an invite) only while Authentication → Create Accounts For New
 * Buyers is on. An existing account is always linked.
 */
import { afterEach, describe, expect, it } from "vitest";

import type { AuthSettings } from "@acme/app";
import type { HostServices } from "@acme/mod-kit/server";
import { DEFAULT_AUTH_SETTINGS } from "@acme/app";
import { registerHostServices } from "@acme/mod-kit/server";

import type { AdminClient } from "../src/server/core/types";
import {
  paymentsMayCreateAccounts,
  resolveOrInviteGuest,
} from "../src/server/core/users";

/** Just the calls resolveOrInviteGuest makes: email lookup + invite. */
function fakeAdmin(accounts: Record<string, string>) {
  const invites: {
    email: string;
    redirectTo?: string;
    data?: Record<string, unknown>;
  }[] = [];
  const admin = {
    rpc: (_fn: string, args: { _email: string }) =>
      Promise.resolve({ data: accounts[args._email] ?? null, error: null }),
    auth: {
      admin: {
        getUserById: (id: string) =>
          Promise.resolve({
            data: {
              user: { id, email_confirmed_at: "2026-01-01", user_metadata: {} },
            },
            error: null,
          }),
        inviteUserByEmail: (
          email: string,
          opts?: { redirectTo?: string; data?: Record<string, unknown> },
        ) => {
          invites.push({
            email,
            redirectTo: opts?.redirectTo,
            data: opts?.data,
          });
          return Promise.resolve({
            data: { user: { id: `new-${email}` } },
            error: null,
          });
        },
      },
    },
  };
  return { admin: admin as unknown as AdminClient, invites };
}

function hostWith(paymentsCreateAccounts: boolean | undefined): HostServices {
  return {
    getSessionClient: () => Promise.reject(new Error("unused")),
    getBranding: () => Promise.resolve({ appName: "Test" }),
    getAuthSettings: () =>
      // undefined: a host from before the setting existed.
      Promise.resolve({
        ...DEFAULT_AUTH_SETTINGS,
        paymentsCreateAccounts,
      } as AuthSettings),
  };
}

afterEach(() => registerHostServices(null as unknown as HostServices));

describe("paymentsMayCreateAccounts", () => {
  it("is on with no host services, and for a host without the setting", async () => {
    expect(await paymentsMayCreateAccounts()).toBe(true);
    registerHostServices(hostWith(undefined));
    expect(await paymentsMayCreateAccounts()).toBe(true);
  });

  it("follows the setting", async () => {
    registerHostServices(hostWith(false));
    expect(await paymentsMayCreateAccounts()).toBe(false);
    registerHostServices(hostWith(true));
    expect(await paymentsMayCreateAccounts()).toBe(true);
  });

  it("keeps the default when the settings can't be read", async () => {
    registerHostServices({
      ...hostWith(false),
      getAuthSettings: () => Promise.reject(new Error("payload down")),
    });
    expect(await paymentsMayCreateAccounts()).toBe(true);
  });
});

describe("resolveOrInviteGuest", () => {
  const origin = "https://app.example.com";

  it("creates the account and sends an invite when the setting is on", async () => {
    registerHostServices(hostWith(true));
    const { admin, invites } = fakeAdmin({});
    expect(await resolveOrInviteGuest(admin, "new@x.com", "Ada", origin)).toBe(
      "new-new@x.com",
    );
    // The flag makes the invite template link to the redirect (this app),
    // not Supabase's Site URL.
    expect(invites).toEqual([
      {
        email: "new@x.com",
        redirectTo: `${origin}/accept-invite`,
        data: { redirect_is_accept_invite: true, display_name: "Ada" },
      },
    ]);
  });

  it("sends nothing and returns null for an unknown email when off", async () => {
    registerHostServices(hostWith(false));
    const { admin, invites } = fakeAdmin({});
    expect(
      await resolveOrInviteGuest(admin, "new@x.com", null, origin),
    ).toBeNull();
    expect(invites).toEqual([]);
  });

  it("still links an existing account when off", async () => {
    registerHostServices(hostWith(false));
    const { admin, invites } = fakeAdmin({ "known@x.com": "u1" });
    expect(await resolveOrInviteGuest(admin, "known@x.com", null, origin)).toBe(
      "u1",
    );
    expect(invites).toEqual([]);
  });

  it("lets the caller override the setting", async () => {
    registerHostServices(hostWith(true));
    const { admin, invites } = fakeAdmin({});
    expect(
      await resolveOrInviteGuest(admin, "new@x.com", null, origin, false),
    ).toBeNull();
    expect(invites).toEqual([]);
  });
});
