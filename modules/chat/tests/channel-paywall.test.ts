import { afterEach, describe, expect, it, vi } from "vitest";

import type { PaywallSettings } from "../src/payload/settings";
import { channelPaywallReply } from "../src/server/paywall";
import { purgeChannelBookkeeping } from "../src/server/purge";
import { DEFAULT_PAYWALL } from "../src/server/settings";

const lookup =
  vi.fn<
    (userId: string) => Promise<{ isPremium: boolean; isLoggedIn: boolean }>
  >();
let host: { getUserEntitlement?: typeof lookup } | null = null;
vi.mock("@acme/mod-kit/server", () => ({ getHostServices: () => host }));

const p = (over: Partial<PaywallSettings> = {}): PaywallSettings => ({
  ...DEFAULT_PAYWALL,
  blockedMessage: "Upgrade to keep chatting.",
  ctaLabel: "See plans",
  ctaUrl: "/pricing",
  ...over,
});

/** Records the filters of the metered count and answers with `used`. */
function fakeDb(used: number) {
  const calls: [string, unknown][] = [];
  const q: Record<string, unknown> = {};
  for (const m of ["select", "eq", "gte"]) {
    q[m] = (...a: unknown[]) => {
      if (m === "eq") calls.push([a[0] as string, a[1]]);
      return q;
    };
  }
  q.then = (resolve: (r: { count: number }) => unknown) =>
    Promise.resolve({ count: used }).then(resolve);
  return { db: { from: () => q } as never, calls };
}

afterEach(() => {
  lookup.mockReset();
  host = null;
});

describe("channelPaywallReply", () => {
  it("lets everyone through when no paywall is on", async () => {
    host = { getUserEntitlement: lookup };
    lookup.mockResolvedValue({ isPremium: false, isLoggedIn: true });
    const { db } = fakeDb(0);
    const r = await channelPaywallReply(
      db,
      p(),
      { channel: "slack", contactKey: "U1", userId: "u1" },
      "https://app.test",
    );
    expect(r.replyText).toBeNull();
  });

  it("turns a signed-out (unlinked) contact away under a hard paywall for members", async () => {
    host = { getUserEntitlement: lookup };
    const { db } = fakeDb(0);
    const r = await channelPaywallReply(
      db,
      p({ hardEnabled: true, hardRequires: "members" }),
      { channel: "slack", contactKey: "U1", userId: null },
      "https://app.test",
    );
    expect(r.replyText).toBe(
      "Upgrade to keep chatting.\nSee plans: https://app.test/pricing",
    );
    expect(lookup).not.toHaveBeenCalled();
  });

  it("blocks a linked free account under a hard paywall, not a paying one", async () => {
    host = { getUserEntitlement: lookup };
    const { db } = fakeDb(0);
    const settings = p({ hardEnabled: true, hardRequires: "premium" });
    const contact = { channel: "sms-sendblue", contactKey: "+1", userId: "u1" };

    lookup.mockResolvedValueOnce({ isPremium: false, isLoggedIn: true });
    expect(
      (await channelPaywallReply(db, settings, contact, "")).replyText,
    ).toBe("Upgrade to keep chatting.");

    lookup.mockResolvedValueOnce({ isPremium: true, isLoggedIn: true });
    expect(
      (await channelPaywallReply(db, settings, contact, "")).replyText,
    ).toBeNull();
  });

  it("meters a linked account across all of its threads", async () => {
    host = { getUserEntitlement: lookup };
    lookup.mockResolvedValue({ isPremium: false, isLoggedIn: true });
    const settings = p({
      meteredEnabled: true,
      meteredLimit: 5,
      meteredPeriod: "month",
    });
    const contact = { channel: "slack", contactKey: "U1", userId: "u1" };

    const under = fakeDb(4);
    expect(
      (await channelPaywallReply(under.db, settings, contact, "")).replyText,
    ).toBeNull();
    expect(under.calls).toContainEqual(["mod_chat_threads.user_id", "u1"]);

    const over = fakeDb(5);
    expect(
      (await channelPaywallReply(over.db, settings, contact, "")).replyText,
    ).not.toBeNull();
  });

  it("meters an unlinked contact by its own threads", async () => {
    host = { getUserEntitlement: lookup };
    const { db, calls } = fakeDb(9);
    await channelPaywallReply(
      db,
      p({ meteredEnabled: true, meteredLimit: 5 }),
      { channel: "slack", contactKey: "U9", userId: null },
      "",
    );
    expect(calls).toContainEqual(["mod_chat_threads.channel", "slack"]);
    expect(calls).toContainEqual(["mod_chat_threads.contact_key", "U9"]);
  });

  it("skips the paywall when the host can't look up an account's plan", async () => {
    host = {};
    const { db } = fakeDb(0);
    const r = await channelPaywallReply(
      db,
      p({ hardEnabled: true }),
      { channel: "slack", contactKey: "U1", userId: "u1" },
      "",
    );
    expect(r).toEqual({ replyText: null, viewer: null });
  });

  it("fails closed when the lookup throws", async () => {
    host = { getUserEntitlement: lookup };
    lookup.mockRejectedValue(new Error("down"));
    const { db } = fakeDb(0);
    const r = await channelPaywallReply(
      db,
      p({ hardEnabled: true }),
      { channel: "slack", contactKey: "U1", userId: "u1" },
      "",
    );
    expect(r.replyText).toBe("Upgrade to keep chatting.");
  });
});

describe("purgeChannelBookkeeping", () => {
  it("deletes handles and counters older than a week", async () => {
    const deletes: [string, string, string][] = [];
    const db = {
      from: (table: string) => ({
        delete: () => ({
          lt: (col: string, value: string) => {
            deletes.push([table, col, value]);
            return Promise.resolve({ error: null });
          },
        }),
      }),
    } as never;
    const report = await purgeChannelBookkeeping(
      db,
      new Date("2026-12-10T12:00:00Z"),
    );
    expect(report).toEqual({
      processedInbound: true,
      outboundCounters: true,
      codes: true,
    });
    expect(deletes).toEqual([
      ["mod_chat_processed_inbound", "received_at", "2026-12-03T12:00:00.000Z"],
      ["mod_chat_outbound_counters", "day", "2026-12-03"],
      ["mod_chat_channel_codes", "expires_at", "2026-12-03T12:00:00.000Z"],
      ["mod_chat_pending_tool_calls", "expires_at", "2026-12-03T12:00:00.000Z"],
    ]);
  });
});
