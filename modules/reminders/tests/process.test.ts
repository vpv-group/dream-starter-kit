import { describe, expect, it, vi } from "vitest";

import {
  MAX_ATTEMPTS,
  processDueReminders,
  purgeFinishedReminders,
} from "../src/server";

interface Claimed {
  id: string;
  user_id: string;
  channel: string;
  attempts: number;
}

/** A just-enough fake of the supabase client calls the processor makes. */
function fakeDb(
  claimed: Claimed[],
  texts: Record<string, { title: string | null; body: string | null }> = {},
) {
  const updates: { patch: unknown; ids: string[] }[] = [];
  const db = {
    rpc: () => Promise.resolve({ data: claimed, error: null }),
    from: () => ({
      select: () => ({
        in: (_c: string, ids: string[]) =>
          Promise.resolve({
            data: ids.map((id) => ({
              id,
              title: texts[id]?.title ?? null,
              body: texts[id]?.body ?? null,
            })),
            error: null,
          }),
      }),
      update: (patch: unknown) => ({
        in: (_c: string, ids: string[]) => {
          updates.push({ patch, ids });
          return Promise.resolve({ error: null });
        },
      }),
    }),
  };
  return { db: db as never, updates };
}

const reminder = (id: string, attempts = 1, channel = "push"): Claimed => ({
  id,
  user_id: "u1",
  channel,
  attempts,
});

describe("processDueReminders", () => {
  it("notifies each claim and marks the batch sent", async () => {
    const { db, updates } = fakeDb([reminder("a"), reminder("b")]);
    const notify = vi.fn(() => Promise.resolve("n"));
    const result = await processDueReminders(db, notify);
    expect(result).toEqual({ claimed: 2, sent: 2, failed: 0, gaveUp: 0 });
    expect(updates).toEqual([{ patch: { status: "sent" }, ids: ["a", "b"] }]);
    expect(notify).toHaveBeenCalledTimes(2);
  });

  it("uses the reminder's own title and note, else the generic text", async () => {
    const { db } = fakeDb([reminder("a"), reminder("b")], {
      a: { title: "Call Sam", body: "About the quote" },
    });
    const notify = vi.fn(() => Promise.resolve("n"));
    await processDueReminders(db, notify);
    const calls = notify.mock.calls as unknown as [
      unknown,
      Record<string, unknown>,
    ][];
    expect(calls[0]?.[1]).toMatchObject({
      title: "Call Sam",
      body: "About the quote",
      dedupeKey: "reminder:a",
    });
    expect(calls[1]?.[1]).toMatchObject({
      title: "Reminder",
      body: "You have a reminder due.",
    });
  });

  it("requests push only for the push channel", async () => {
    const { db } = fakeDb([reminder("a"), reminder("b", 1, "email")]);
    const notify = vi.fn(() => Promise.resolve("n"));
    await processDueReminders(db, notify);
    const calls = notify.mock.calls as unknown as [
      unknown,
      { channels: string[] },
    ][];
    expect(calls[0]?.[1].channels).toEqual(["in_app", "push"]);
    expect(calls[1]?.[1].channels).toEqual(["in_app"]);
  });

  it("leaves a failed delivery to be retried while attempts remain", async () => {
    const { db, updates } = fakeDb([reminder("a", MAX_ATTEMPTS - 1)]);
    const notify = vi.fn(() => Promise.reject(new Error("push down")));
    const result = await processDueReminders(db, notify);
    expect(result).toEqual({ claimed: 1, sent: 0, failed: 1, gaveUp: 0 });
    expect(updates).toEqual([]);
  });

  it("marks a reminder failed after its last attempt", async () => {
    const { db, updates } = fakeDb([
      reminder("a", MAX_ATTEMPTS),
      reminder("b", 1),
    ]);
    const notify = vi.fn((_db: unknown, input: { dedupeKey: string }) =>
      input.dedupeKey === "reminder:a"
        ? Promise.reject(new Error("push down"))
        : Promise.resolve("n"),
    );
    const result = await processDueReminders(db, notify as never);
    expect(result).toEqual({ claimed: 2, sent: 1, failed: 1, gaveUp: 1 });
    expect(updates).toEqual([
      { patch: { status: "failed" }, ids: ["a"] },
      { patch: { status: "sent" }, ids: ["b"] },
    ]);
  });
});

describe("purgeFinishedReminders", () => {
  it("deletes finished reminders older than the retention window", async () => {
    const calls: unknown[] = [];
    const chain = {
      delete: () => chain,
      in: (c: string, v: string[]) => (calls.push([c, v]), chain),
      lt: (c: string, v: string) => (calls.push([c, v]), chain),
      select: () =>
        Promise.resolve({ data: [{ id: "x" }, { id: "y" }], error: null }),
    };
    const db = { from: () => chain } as never;
    const purged = await purgeFinishedReminders(
      db,
      new Date("2026-06-01T00:00:00Z"),
    );
    expect(purged).toBe(2);
    expect(calls).toEqual([
      ["status", ["sent", "canceled", "failed"]],
      ["due_at", "2026-03-03T00:00:00.000Z"],
    ]);
  });
});
