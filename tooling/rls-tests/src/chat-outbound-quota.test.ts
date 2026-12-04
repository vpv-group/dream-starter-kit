/**
 * mod_chat_claim_outbound: the channel daily quota is one atomic claim, so
 * parallel messages never take more slots than the limit allows, and only the
 * service role can use it.
 */
import { afterAll, describe, expect, it } from "vitest";

import { admin, anonClient } from "./helpers";
import { installed } from "./installed";

const SENDER = `+1555${Date.now().toString().slice(-7)}`;
const DAY = "2026-01-15";

afterAll(async () => {
  if (installed("chat")) {
    await admin
      .from("mod_chat_outbound_counters")
      .delete()
      .eq("sender", SENDER);
  }
});

describe.skipIf(!installed("chat"))("mod_chat_claim_outbound", () => {
  it("grants exactly the limit under parallel claims", async () => {
    const results = await Promise.all(
      Array.from({ length: 12 }, () =>
        admin.rpc("mod_chat_claim_outbound", {
          _sender: SENDER,
          _day: DAY,
          _limit: 5,
        }),
      ),
    );
    for (const r of results) expect(r.error).toBeNull();
    expect(results.filter((r) => r.data === true)).toHaveLength(5);

    const { data } = await admin
      .from("mod_chat_outbound_counters")
      .select("count")
      .eq("sender", SENDER)
      .eq("day", DAY)
      .single();
    expect(data?.count).toBe(5);
  });

  it("counts each day on its own", async () => {
    const { data } = await admin.rpc("mod_chat_claim_outbound", {
      _sender: SENDER,
      _day: "2026-01-16",
      _limit: 5,
    });
    expect(data).toBe(true);
  });

  it("is not usable by an anonymous caller", async () => {
    const { data, error } = await anonClient().rpc("mod_chat_claim_outbound", {
      _sender: SENDER,
      _day: DAY,
      _limit: 1000,
    });
    expect(data).not.toBe(true);
    expect(error).not.toBeNull();
  });
});
