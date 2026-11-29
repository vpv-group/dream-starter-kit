import type { SupabaseClient } from "@supabase/supabase-js";
import type { Payload } from "payload";
import { describe, expect, it, vi } from "vitest";

import type { Database } from "@acme/api";

import { countAudience } from "./run-dispatch";

function deps(count: number) {
  const rpc = vi.fn(() => Promise.resolve({ count, error: null }));
  const find = vi.fn(() =>
    Promise.resolve({
      docs: [{ supabaseUserId: "u-1" }, { supabaseUserId: null }],
    }),
  );
  return {
    rpc,
    find,
    deps: {
      payload: { find } as unknown as Payload,
      admin: { rpc } as unknown as SupabaseClient<Database>,
    },
  };
}

describe("countAudience", () => {
  it("counts everyone in SQL without returning rows", async () => {
    const t = deps(42);
    await expect(countAudience(t.deps, { audience: "all" })).resolves.toBe(42);
    expect(t.rpc).toHaveBeenCalledWith(
      "mod_notifications_audience",
      { _audience: "all", _user_ids: undefined, _tag_names: undefined },
      { head: true, count: "exact" },
    );
  });

  it("maps picked users to their app accounts", async () => {
    const t = deps(1);
    await countAudience(t.deps, { audience: "users", targetUsers: [7, 8] });
    expect(t.rpc).toHaveBeenCalledWith(
      "mod_notifications_audience",
      expect.objectContaining({ _audience: "users", _user_ids: ["u-1"] }),
      expect.anything(),
    );
  });

  it("is 0 with nobody picked, without asking the database", async () => {
    const t = deps(99);
    await expect(
      countAudience(t.deps, { audience: "segment", segment: { tags: [] } }),
    ).resolves.toBe(0);
    expect(t.rpc).not.toHaveBeenCalled();
  });
});
