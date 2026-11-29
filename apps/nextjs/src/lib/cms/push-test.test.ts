import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";

import { EXPO_PUSH_URL, PushTestError, sendTestPush } from "./push-test";

function db(result: { data: unknown; error: unknown }): SupabaseClient {
  return {
    from: () => ({ select: () => Promise.resolve(result) }),
  } as unknown as SupabaseClient;
}

const ok = () => vi.fn<typeof fetch>(() => Promise.resolve(new Response("{}")));

describe("sendTestPush", () => {
  it("sends the form's message to each of the caller's devices", async () => {
    const fetchImpl = ok();
    const result = await sendTestPush(
      db({ data: [{ token: "a" }, { token: "b" }], error: null }),
      { title: "Hello", body: "World", url: "/a" },
      fetchImpl,
    );
    expect(result).toEqual({ sent: 2 });
    const [url, init] = fetchImpl.mock.calls[0] ?? [];
    expect(url).toBe(EXPO_PUSH_URL);
    const messages = JSON.parse(init?.body as string) as Record<
      string,
      unknown
    >[];
    expect(messages).toEqual([
      expect.objectContaining({ to: "a", title: "Hello", body: "World" }),
      expect.objectContaining({ to: "b", data: { url: "/a", test: true } }),
    ]);
  });

  it("says so when the caller has no devices", async () => {
    const error = await sendTestPush(
      db({ data: [], error: null }),
      { title: "Hello" },
      ok(),
    ).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(PushTestError);
    expect((error as PushTestError).status).toBe(404);
  });

  it("reports a site without push (no tokens table)", async () => {
    const error = await sendTestPush(
      db({ data: null, error: { message: "relation does not exist" } }),
      { title: "Hello" },
      ok(),
    ).catch((e: unknown) => e);
    expect((error as PushTestError).status).toBe(501);
  });

  it("reports a push service refusal", async () => {
    const fetchImpl = vi.fn<typeof fetch>(() =>
      Promise.resolve(new Response("{}", { status: 500 })),
    );
    await expect(
      sendTestPush(
        db({ data: [{ token: "a" }], error: null }),
        { title: "Hello" },
        fetchImpl,
      ),
    ).rejects.toThrow("The push service refused the test (500).");
  });
});
