import { afterEach, describe, expect, it, vi } from "vitest";

import { notify } from "../src/server/notify";

const USER = "00000000-0000-0000-0000-000000000001";

interface FakeOptions {
  categories?: Record<string, string[]>;
  tokens?: string[];
  insertError?: { code: string; message: string };
}

function fakeDb(opts: FakeOptions = {}) {
  const inserted: unknown[] = [];
  const db = {
    from(table: string) {
      if (table === "mod_notifications_categories") {
        return {
          select: () => ({
            eq: (_col: string, key: string) => ({
              maybeSingle: () => {
                const channels = opts.categories?.[key];
                return Promise.resolve({
                  data: channels ? { default_channels: channels } : null,
                  error: null,
                });
              },
            }),
          }),
        };
      }
      if (table === "mod_notifications") {
        return {
          insert: (row: unknown) => {
            inserted.push(row);
            return {
              select: () => ({
                maybeSingle: () =>
                  Promise.resolve(
                    opts.insertError
                      ? { data: null, error: opts.insertError }
                      : { data: { id: "n1" }, error: null },
                  ),
              }),
            };
          },
        };
      }
      return {
        select: () => ({
          eq: () =>
            Promise.resolve({
              data: (opts.tokens ?? []).map((token) => ({ token })),
            }),
        }),
      };
    },
  };
  return { db: db as never, inserted };
}

const CATEGORY = "reminders.due";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("notify", () => {
  it("rejects a category nobody registered, without saving anything", async () => {
    const { db, inserted } = fakeDb();
    await expect(
      notify(db, { userId: USER, category: CATEGORY }),
    ).rejects.toThrow(/not registered/);
    expect(inserted).toHaveLength(0);
  });

  it("skips push when the category's defaults don't include it", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const { db } = fakeDb({
      categories: { [CATEGORY]: ["in_app"] },
      tokens: ["ExponentPushToken[a]"],
    });
    await expect(
      notify(db, { userId: USER, category: CATEGORY }),
    ).resolves.toBe("n1");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("pushes when the category's defaults include push", async () => {
    const fetchMock = vi.fn(() => Promise.resolve(new Response("{}")));
    vi.stubGlobal("fetch", fetchMock);
    const { db } = fakeDb({
      categories: { [CATEGORY]: ["in_app", "push"] },
      tokens: ["ExponentPushToken[a]"],
    });
    await notify(db, { userId: USER, category: CATEGORY, title: "Hi" });
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("lets the producer's channels override the category's defaults", async () => {
    const fetchMock = vi.fn(() => Promise.resolve(new Response("{}")));
    vi.stubGlobal("fetch", fetchMock);
    const { db } = fakeDb({
      categories: { [CATEGORY]: ["in_app"] },
      tokens: ["ExponentPushToken[a]"],
    });
    await notify(db, { userId: USER, category: CATEGORY, channels: ["push"] });
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("returns the id when the push request fails after the row was saved", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.reject(new Error("network down"))),
    );
    const { db, inserted } = fakeDb({
      categories: { [CATEGORY]: ["in_app", "push"] },
      tokens: ["ExponentPushToken[a]"],
    });
    await expect(
      notify(db, { userId: USER, category: CATEGORY }),
    ).resolves.toBe("n1");
    expect(inserted).toHaveLength(1);
    expect(warn).toHaveBeenCalled();
  });

  it("returns the id when Expo answers with an error status", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.resolve(new Response("nope", { status: 503 }))),
    );
    const { db } = fakeDb({
      categories: { [CATEGORY]: ["in_app", "push"] },
      tokens: ["ExponentPushToken[a]"],
    });
    await expect(
      notify(db, { userId: USER, category: CATEGORY }),
    ).resolves.toBe("n1");
    expect(warn).toHaveBeenCalled();
  });

  it("answers null for a repeated dedupe key", async () => {
    const { db } = fakeDb({
      categories: { [CATEGORY]: ["in_app"] },
      insertError: { code: "23505", message: "duplicate" },
    });
    await expect(
      notify(db, { userId: USER, category: CATEGORY, dedupeKey: "k" }),
    ).resolves.toBeNull();
  });
});
