import { beforeEach, describe, expect, it, vi } from "vitest";

import { resolveSmtpConfig } from "./smtp";
import {
  clearSmtpVerifyCache,
  smtpFailureReason,
  verifySmtp,
} from "./smtp-verify";

const config = resolveSmtpConfig({
  SMTP_HOST: "smtp.example.test",
  SMTP_PORT: "587",
  SMTP_USER: "mailer",
  SMTP_PASS: "pass-1",
});
if (!config) throw new Error("expected an SMTP config");

function fakeTransport(verify: () => Promise<unknown>) {
  const transport = { verify: vi.fn(verify), close: vi.fn() };
  const create = vi.fn((_options: object) => transport);
  return { transport, create };
}

describe("smtpFailureReason", () => {
  it("sorts nodemailer's error codes", () => {
    expect(smtpFailureReason({ code: "EAUTH" })).toBe("auth");
    expect(smtpFailureReason({ code: "ETLS" })).toBe("tls");
    expect(smtpFailureReason({ code: "ECONNECTION" })).toBe("unreachable");
    expect(smtpFailureReason({ code: "ETIMEDOUT" })).toBe("unreachable");
    expect(smtpFailureReason({ code: "EDNS" })).toBe("unreachable");
    expect(smtpFailureReason(new Error("?"))).toBe("refused");
  });
});

describe("verifySmtp", () => {
  beforeEach(() => clearSmtpVerifyCache());

  it("signs in without sending, with short timeouts, and hangs up", async () => {
    const { transport, create } = fakeTransport(() => Promise.resolve(true));
    expect(await verifySmtp(config, create)).toEqual({ ok: true });
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        host: "smtp.example.test",
        port: 587,
        auth: { user: "mailer", pass: "pass-1" },
        connectionTimeout: 2_000,
        greetingTimeout: 2_000,
        socketTimeout: 2_000,
      }),
    );
    expect(transport.verify).toHaveBeenCalledTimes(1);
    expect(transport.close).toHaveBeenCalledTimes(1);
  });

  it("reports a refused sign-in as a result", async () => {
    const { transport, create } = fakeTransport(() =>
      Promise.reject(Object.assign(new Error("535"), { code: "EAUTH" })),
    );
    expect(await verifySmtp(config, create)).toEqual({
      ok: false,
      reason: "auth",
    });
    expect(transport.close).toHaveBeenCalled();
  });

  it("keeps the answer for the same server and account until cleared", async () => {
    const { create } = fakeTransport(() => Promise.resolve(true));
    await verifySmtp(config, create);
    await verifySmtp(config, create);
    expect(create).toHaveBeenCalledTimes(1);

    // A different password is a different account.
    const other = resolveSmtpConfig({
      SMTP_HOST: "smtp.example.test",
      SMTP_PORT: "587",
      SMTP_USER: "mailer",
      SMTP_PASS: "pass-2",
    });
    if (!other) throw new Error("expected an SMTP config");
    await verifySmtp(other, create);
    expect(create).toHaveBeenCalledTimes(2);

    clearSmtpVerifyCache();
    await verifySmtp(other, create);
    expect(create).toHaveBeenCalledTimes(3);
  });
});
