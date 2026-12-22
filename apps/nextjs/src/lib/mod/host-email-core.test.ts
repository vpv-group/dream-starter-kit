import { describe, expect, it, vi } from "vitest";

import type { HostEmailDeps } from "./host-email-core";
import {
  createHostEmail,
  invalidMessage,
  maskAddress,
  MOD_EMAIL_RATE_LIMIT,
} from "./host-email-core";

const message = {
  to: "member@example.test",
  subject: "Your report is ready",
  text: "Open the app to see it.",
  html: "<p>Open the app to see it.</p>",
};

function fake(over: Partial<HostEmailDeps> = {}) {
  const sent: unknown[] = [];
  const lines: string[] = [];
  const deps: HostEmailDeps = {
    configured: () => true,
    send: vi.fn((m: unknown) => {
      sent.push(m);
      return Promise.resolve();
    }),
    log: (_level, line) => lines.push(line),
    hits: new Map(),
    now: () => 1_000_000,
    ...over,
  };
  return { deps, sent, lines };
}

describe("ctx.host.email", () => {
  it("sends through the app's sender and logs the module, never the body", async () => {
    const { deps, sent, lines } = fake();
    const email = createHostEmail("reports", deps);
    expect(await email.send(message)).toEqual({ sent: true });
    expect(sent).toEqual([message]);
    expect(lines).toEqual(["[mod-email] reports: sent to m***@example.test"]);
    expect(lines.join()).not.toContain("Open the app");
    expect(lines.join()).not.toContain("member@");
  });

  it("refuses a bad message before it reaches the sender", async () => {
    const { deps, sent } = fake();
    const email = createHostEmail("reports", deps);
    for (const bad of [
      { ...message, to: "a@example.test, b@example.test" },
      { ...message, to: "Someone <a@example.test>" },
      { ...message, to: "not-an-address" },
      { ...message, subject: "Hi\r\nBcc: x@example.test" },
      { ...message, subject: " " },
      { ...message, subject: "x".repeat(201) },
      { ...message, text: "" },
    ]) {
      expect(await email.send(bad)).toEqual({
        sent: false,
        reason: "invalid",
      });
    }
    expect(sent).toEqual([]);
  });

  it("sends nothing without an SMTP server", async () => {
    const { deps, sent } = fake({ configured: () => false });
    expect(await createHostEmail("reports", deps).send(message)).toEqual({
      sent: false,
      reason: "not_configured",
    });
    expect(sent).toEqual([]);
  });

  it("limits each module on its own", async () => {
    const { deps } = fake({ rateLimit: { limit: 2, windowMs: 60_000 } });
    const reports = createHostEmail("reports", deps);
    expect((await reports.send(message)).sent).toBe(true);
    // A new route call shares the module's budget.
    expect((await createHostEmail("reports", deps).send(message)).sent).toBe(
      true,
    );
    expect(await reports.send(message)).toEqual({
      sent: false,
      reason: "rate_limited",
    });
    // Another module has its own.
    expect((await createHostEmail("billing", deps).send(message)).sent).toBe(
      true,
    );
  });

  it("reports a refused send as failed", async () => {
    const { deps, lines } = fake({
      send: () =>
        Promise.reject(
          Object.assign(
            new Error("550 <member@example.test>: mailbox unavailable"),
            { code: "EENVELOPE", responseCode: 550 },
          ),
        ),
    });
    expect(await createHostEmail("reports", deps).send(message)).toEqual({
      sent: false,
      reason: "failed",
    });
    expect(lines).toEqual([
      "[mod-email] reports: not sent (failed) to m***@example.test: EENVELOPE 550",
    ]);
  });

  it("has a default budget", () => {
    expect(MOD_EMAIL_RATE_LIMIT.limit).toBeGreaterThan(0);
  });
});

describe("helpers", () => {
  it("masks an address", () => {
    expect(maskAddress("someone@example.test")).toBe("s***@example.test");
    expect(maskAddress("bad")).toBe("***");
  });

  it("accepts a message without html", () => {
    const { html: _html, ...plain } = message;
    expect(invalidMessage(plain)).toBeNull();
  });
});
