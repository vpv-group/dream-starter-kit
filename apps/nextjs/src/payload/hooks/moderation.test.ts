import type { PayloadRequest } from "payload";
import { describe, expect, it, vi } from "vitest";

import {
  isBlockedMember,
  refuseBlockedMembers,
  startPendingWhenRequired,
} from "./moderation";

function req(
  user: Record<string, unknown> | null,
  commentsNeedApproval?: boolean,
): PayloadRequest {
  return {
    user,
    payload: {
      findGlobal: vi.fn(() =>
        Promise.resolve({ community: { commentsNeedApproval } }),
      ),
    },
  } as unknown as PayloadRequest;
}

const member = { id: 2, roles: ["member"], memberStatus: "active" };

// The hooks only read these arguments.
type HookArgs = Record<string, unknown>;
const runBeforeChange = (args: HookArgs) =>
  (startPendingWhenRequired as (a: HookArgs) => unknown)(args);
const runBeforeValidate = (args: HookArgs) =>
  (refuseBlockedMembers as (a: HookArgs) => unknown)(args);

describe("startPendingWhenRequired", () => {
  it("leaves comments Approved while the setting is off", async () => {
    const data = { body: "hi" };
    await expect(
      runBeforeChange({ data, operation: "create", req: req(member, false) }),
    ).resolves.toBe(data);
  });

  it("starts a member's comment Pending when the setting is on", async () => {
    await expect(
      runBeforeChange({
        data: { body: "hi" },
        operation: "create",
        req: req(member, true),
      }),
    ).resolves.toEqual({ body: "hi", status: "pending" });
  });

  it("never holds back a moderator's comment, or an edit", async () => {
    const data = { body: "hi" };
    await expect(
      runBeforeChange({
        data,
        operation: "create",
        req: req({ id: 1, roles: ["editor"] }, true),
      }),
    ).resolves.toBe(data);
    await expect(
      runBeforeChange({ data, operation: "update", req: req(member, true) }),
    ).resolves.toBe(data);
  });
});

describe("refuseBlockedMembers", () => {
  it("refuses a suspended or banned member", () => {
    for (const memberStatus of ["suspended", "banned"]) {
      expect(() =>
        runBeforeValidate({
          data: {},
          operation: "create",
          req: req({ ...member, memberStatus }),
        }),
      ).toThrow("Your account can't post right now.");
    }
  });

  it("lets active members and staff post", () => {
    const data = {};
    expect(
      runBeforeValidate({ data, operation: "create", req: req(member) }),
    ).toBe(data);
    expect(
      runBeforeValidate({
        data,
        operation: "create",
        req: req({ id: 1, roles: ["admin"], memberStatus: "suspended" }),
      }),
    ).toBe(data);
  });

  it("reads the account status", () => {
    expect(isBlockedMember({ memberStatus: "suspended" })).toBe(true);
    expect(isBlockedMember({ memberStatus: "invited" })).toBe(false);
    expect(isBlockedMember(null)).toBe(false);
  });
});
