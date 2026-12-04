import { createClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { Database } from "@acme/api/types";
import { mintSupabaseUserToken } from "@acme/mcp";

import {
  admin,
  ANON_KEY,
  createUser,
  SUPABASE_URL,
  testEmail,
} from "./helpers";

/**
 * Module MCP tools act AS the caller (apps/nextjs lib/supabase/caller-client):
 * a token minted with the project's JWT secret must be accepted by PostgREST
 * and give exactly the caller's RLS view — not the service role's.
 */
const secret = process.env.SUPABASE_JWT_SECRET;

describe.skipIf(!secret)("MCP caller tokens", () => {
  let alice = "";
  let bob = "";

  beforeAll(async () => {
    alice = await createUser(testEmail("mcp-caller-a"));
    bob = await createUser(testEmail("mcp-caller-b"));
  });

  afterAll(async () => {
    for (const id of [alice, bob]) await admin.auth.admin.deleteUser(id);
  });

  const callerFor = (userId: string) =>
    createClient<Database>(SUPABASE_URL, ANON_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
      accessToken: () =>
        mintSupabaseUserToken({ secret: secret ?? "", userId }),
    });

  it("sees only what the caller may see", async () => {
    const { data, error } = await callerFor(alice)
      .from("profiles")
      .select("id")
      .in("id", [alice, bob]);
    expect(error).toBeNull();
    expect(data?.map((r) => r.id)).toEqual([alice]);
  });

  it("is the caller for writes (auth.uid())", async () => {
    const { error } = await callerFor(alice)
      .from("profiles")
      .update({ display_name: "Alice via MCP" })
      .eq("id", bob);
    expect(error).toBeNull();
    const { data } = await admin
      .from("profiles")
      .select("display_name")
      .eq("id", bob)
      .single();
    expect(data?.display_name).not.toBe("Alice via MCP");
  });

  it("is rejected when signed with another secret", async () => {
    const forged = createClient<Database>(SUPABASE_URL, ANON_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
      accessToken: () =>
        mintSupabaseUserToken({
          secret: "not-the-project-secret-but-32-chars-long!!",
          userId: alice,
        }),
    });
    const { error } = await forged.from("profiles").select("id").limit(1);
    expect(error).not.toBeNull();
  });
});
