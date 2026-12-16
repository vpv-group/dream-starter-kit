import { describe, expect, it } from "vitest";

import { readInviteParams } from "./invite-params";

describe("readInviteParams", () => {
  it("returns nothing without params", () => {
    expect(readInviteParams({})).toEqual({});
  });

  it("prefills a valid ?email= without invite=1 (editable)", () => {
    expect(readInviteParams({ email: "  someone@example.com " })).toEqual({
      prefillEmail: "someone@example.com",
    });
  });

  it.each([
    ["not an email", "not-an-email"],
    ["no domain dot", "someone@example"],
    ["two @", "a@b@example.com"],
    ["inner space", "some one@example.com"],
    ["empty", "   "],
    ["markup", "<script>@example.com"],
    ["too long", `${"a".repeat(250)}@example.com`],
    ["empty domain label", "someone@example..com"],
  ])("ignores an invalid ?email= (%s)", (_, email) => {
    expect(readInviteParams({ email })).toEqual({});
  });

  it("accepts an address of exactly 254 characters", () => {
    const email = `${"a".repeat(242)}@example.com`;
    expect(email).toHaveLength(254);
    expect(readInviteParams({ email })).toEqual({ prefillEmail: email });
  });

  it("ignores a repeated ?email= (array)", () => {
    expect(
      readInviteParams({ email: ["a@example.com", "b@example.com"] }),
    ).toEqual({});
  });

  it("keeps the invite flow: invite=1 locks the email and never prefills", () => {
    expect(
      readInviteParams({
        invite: "1",
        email: "invitee@example.com",
        ws: "Acme",
      }),
    ).toEqual({
      lockedEmail: "invitee@example.com",
      workspaceName: "Acme",
    });
  });

  it("invite=1 with an invalid email locks nothing", () => {
    expect(readInviteParams({ invite: "1", email: "nope" })).toEqual({
      lockedEmail: undefined,
      workspaceName: undefined,
    });
  });
});
