import type { Payload, TypedUser } from "payload";
import { describe, expect, it, vi } from "vitest";

import {
  moderateComments,
  moderateReport,
  ModerationError,
  reportOutcome,
  reportTarget,
} from "./moderation";

const staff = { id: 1, roles: ["editor"] } as unknown as TypedUser;

interface Call {
  op: string;
  args: Record<string, unknown>;
}

function fakePayload(docs: Record<string, Record<string, unknown>>) {
  const calls: Call[] = [];
  const payload = {
    findByID: vi.fn((args: { collection: string; id: unknown }) => {
      calls.push({ op: "findByID", args });
      const doc = docs[`${args.collection}:${String(args.id)}`];
      return doc
        ? Promise.resolve(doc)
        : Promise.reject(new Error("Not Found"));
    }),
    update: vi.fn((args: Record<string, unknown>) => {
      calls.push({ op: "update", args });
      if (args.where) {
        const ids = (args.where as { id: { in: unknown[] } }).id.in;
        const found = ids.filter((id) => docs[`comments:${String(id)}`]);
        return Promise.resolve({
          docs: found.map((id) => ({ id })),
          errors: [],
        });
      }
      return Promise.resolve({ id: args.id });
    }),
  } as unknown as Payload;
  return { payload, calls };
}

const report = (target: unknown) => ({ id: 9, status: "open", target });

describe("reportTarget", () => {
  it("reads a polymorphic target, populated or not", () => {
    expect(reportTarget(report({ relationTo: "comments", value: 3 }))).toEqual({
      collection: "comments",
      id: 3,
    });
    expect(
      reportTarget(report({ relationTo: "community-posts", value: { id: 4 } })),
    ).toEqual({ collection: "community-posts", id: 4 });
  });

  it("is null for a missing or unknown target", () => {
    expect(reportTarget(report(null))).toBeNull();
    expect(reportTarget(report({ relationTo: "users", value: 1 }))).toBeNull();
  });
});

describe("reportOutcome", () => {
  const now = new Date("2026-11-29T10:00:00Z");
  it.each([
    ["resolve", { status: "actioned" }],
    ["dismiss", { status: "dismissed", resolution: "none" }],
    ["remove-content", { status: "actioned", resolution: "deleted" }],
    ["suspend-user", { status: "actioned", resolution: "suspended" }],
  ] as const)("%s", (action, expected) => {
    expect(reportOutcome(action, 1, now)).toEqual({
      ...expected,
      resolvedBy: 1,
      resolvedAt: now.toISOString(),
    });
  });
});

describe("moderateReport", () => {
  it("resolves as the staff member, never overriding access", async () => {
    const { payload, calls } = fakePayload({
      "reports:9": report({ relationTo: "comments", value: 3 }),
    });
    const result = await moderateReport({ payload, user: staff }, 9, "resolve");
    expect(result.message).toBe("Report resolved.");
    const update = calls.find((c) => c.op === "update");
    expect(update?.args).toMatchObject({
      collection: "reports",
      id: 9,
      data: { status: "actioned", resolvedBy: 1 },
      user: staff,
      overrideAccess: false,
    });
    for (const call of calls) expect(call.args.overrideAccess).toBe(false);
  });

  it("moves the target to the Trash, then resolves", async () => {
    const { payload, calls } = fakePayload({
      "reports:9": report({ relationTo: "comments", value: 3 }),
    });
    const result = await moderateReport(
      { payload, user: staff },
      9,
      "remove-content",
    );
    expect(result.message).toBe("The comment was moved to the Trash.");
    const updates = calls.filter((c) => c.op === "update");
    expect(updates[0]?.args).toMatchObject({ collection: "comments", id: 3 });
    expect(
      (updates[0]?.args.data as { deletedAt?: string }).deletedAt,
    ).toBeTruthy();
    expect(updates[1]?.args).toMatchObject({
      collection: "reports",
      data: { resolution: "deleted" },
    });
  });

  it("suspends the target's author", async () => {
    const { payload, calls } = fakePayload({
      "reports:9": report({ relationTo: "community-posts", value: 4 }),
      "community-posts:4": { id: 4, author: 7 },
    });
    const result = await moderateReport(
      { payload, user: staff },
      9,
      "suspend-user",
    );
    expect(result.message).toBe("The post's author was suspended.");
    expect(calls.find((c) => c.op === "update")?.args).toMatchObject({
      collection: "users",
      id: 7,
      data: { memberStatus: "suspended" },
    });
  });

  it("won't suspend the person acting", async () => {
    const { payload } = fakePayload({
      "reports:9": report({ relationTo: "comments", value: 3 }),
      "comments:3": { id: 3, author: { id: 1 } },
    });
    await expect(
      moderateReport({ payload, user: staff }, 9, "suspend-user"),
    ).rejects.toThrow("You can't suspend your own account.");
  });

  it("is a 404 for a report the staff member can't read", async () => {
    const { payload } = fakePayload({});
    const error = await moderateReport(
      { payload, user: staff },
      9,
      "dismiss",
    ).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ModerationError);
    expect((error as ModerationError).status).toBe(404);
  });

  it("is a 409 when the reported content is gone", async () => {
    const { payload } = fakePayload({ "reports:9": report(null) });
    const error = await moderateReport(
      { payload, user: staff },
      9,
      "remove-content",
    ).catch((e: unknown) => e);
    expect((error as ModerationError).status).toBe(409);
  });
});

describe("moderateComments", () => {
  it("approves many at once", async () => {
    const { payload, calls } = fakePayload({
      "comments:1": {},
      "comments:2": {},
    });
    const result = await moderateComments(
      { payload, user: staff },
      [1, 2],
      "approve",
    );
    expect(result).toEqual({ message: "2 comments approved.", count: 2 });
    expect(calls[0]?.args).toMatchObject({
      collection: "comments",
      data: { status: "approved" },
      overrideAccess: false,
    });
  });

  it("hides by setting the stored spam status", async () => {
    const { payload, calls } = fakePayload({ "comments:1": {} });
    const result = await moderateComments(
      { payload, user: staff },
      [1],
      "hide",
    );
    expect(result.message).toBe("Comment hidden.");
    expect(calls[0]?.args).toMatchObject({ data: { status: "spam" } });
  });

  it("fails when nothing could be changed", async () => {
    const { payload } = fakePayload({});
    await expect(
      moderateComments({ payload, user: staff }, [5], "approve"),
    ).rejects.toBeInstanceOf(ModerationError);
  });
});
