import { describe, expect, it } from "vitest";

import {
  CONSENT_TICKET_TTL_SECONDS,
  signConsentTicket,
  verifyConsentTicket,
} from "./consent";

const SECRET = "test-secret";
const binding = {
  userId: "user-1",
  clientId: "client-1",
  redirectUri: "https://client.example/cb",
  codeChallenge: "challenge",
  state: "xyz",
  scope: "mcp:read",
};

describe("consent ticket", () => {
  it("verifies for the same person and request", () => {
    const ticket = signConsentTicket(SECRET, binding, 1000);
    expect(verifyConsentTicket(SECRET, ticket, binding, 1001)).toBe(true);
  });

  it("is bound to the user, client, redirect, challenge, state and scope", () => {
    const ticket = signConsentTicket(SECRET, binding, 1000);
    for (const change of [
      { userId: "user-2" },
      { clientId: "client-2" },
      { redirectUri: "https://attacker.example/cb" },
      { codeChallenge: "other" },
      { scope: "mcp:read mcp:write" },
      { state: null },
    ]) {
      expect(
        verifyConsentTicket(SECRET, ticket, { ...binding, ...change }, 1001),
      ).toBe(false);
    }
  });

  it("expires, and rejects missing, malformed or re-dated tickets", () => {
    const ticket = signConsentTicket(SECRET, binding, 1000);
    const late = 1000 + CONSENT_TICKET_TTL_SECONDS + 1;
    expect(verifyConsentTicket(SECRET, ticket, binding, late)).toBe(false);
    expect(verifyConsentTicket(SECRET, null, binding, 1001)).toBe(false);
    expect(verifyConsentTicket(SECRET, "nope", binding, 1001)).toBe(false);
    const redated = `${late + 600}.${ticket.split(".")[1]}`;
    expect(verifyConsentTicket(SECRET, redated, binding, late)).toBe(false);
    expect(verifyConsentTicket("other-secret", ticket, binding, 1001)).toBe(
      false,
    );
  });
});
