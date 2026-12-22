import "server-only";

import type { ModHostEmail } from "@acme/mod-kit/server";

import type { SmtpEnv } from "~/lib/email/smtp";
import { getPayloadClient } from "~/lib/cms/payload-client";
import { resolveSmtpConfig } from "~/lib/email/smtp";
import { createHostEmail } from "./host-email-core";

/**
 * `ctx.host.email` for one module's route call: the app's SMTP sender
 * (Payload's email adapter, SMTP_* env; payload.config.ts), rate-limited
 * per module and logged (host-email-core.ts). In memory per server
 * instance, like the routes' own rate limit.
 */
const hits = new Map<string, number[]>();

export function hostEmailFor(module: string): ModHostEmail {
  return createHostEmail(module, {
    // The same check payload.config.ts makes before it sets the adapter.
    configured: () =>
      // eslint-disable-next-line no-restricted-properties
      resolveSmtpConfig(process.env as SmtpEnv) !== null,
    async send(message) {
      const payload = await getPayloadClient();
      await payload.sendEmail(message);
    },
    log(level, line) {
      (level === "warn" ? console.warn : console.info)(line);
    },
    hits,
  });
}
