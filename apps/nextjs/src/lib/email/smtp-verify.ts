import "server-only";

import { createHash } from "node:crypto";
import type { NodemailerAdapterArgs } from "@payloadcms/email-nodemailer";
import nodemailer from "nodemailer";

/**
 * The Connections page's SMTP check (docs/CONNECTIONS.md → smtp): connects to
 * the app's SMTP server, upgrades to TLS when offered and signs in with
 * SMTP_USER/SMTP_PASS, then hangs up. It never sends an email.
 *
 * The result is kept for a few minutes per server and account, so the
 * admin alerts (which reuse the last check run every minute) don't open an
 * SMTP session on every page; Check Again clears it.
 */

/** Why a verify failed, in words an admin can act on (never a secret). */
export type SmtpVerifyResult =
  | { ok: true }
  | { ok: false; reason: "auth" | "unreachable" | "tls" | "refused" };

/** Keep a finished verify this long. */
const CACHE_MS = 10 * 60_000;
/** Each stage's limit: under the Connections page's 3 seconds a check. */
const STAGE_TIMEOUT_MS = 2_000;

let cache: { key: string; at: number; result: SmtpVerifyResult } | null = null;

/** Nodemailer's error codes, sorted into what the admin can do about them. */
export function smtpFailureReason(
  error: unknown,
): Exclude<SmtpVerifyResult, { ok: true }>["reason"] {
  const code =
    error && typeof error === "object" && "code" in error
      ? String(error.code)
      : "";
  if (code === "EAUTH" || code === "ENOAUTH") return "auth";
  if (code === "ETLS") return "tls";
  if (
    code === "ECONNECTION" ||
    code === "ETIMEDOUT" ||
    code === "EDNS" ||
    code === "ESOCKET" ||
    code === "ECONNREFUSED"
  ) {
    return "unreachable";
  }
  return "refused";
}

interface Transport {
  verify(): Promise<unknown>;
  close(): void;
}

/** A key for the cache: the server and account, the password only hashed. */
function cacheKey(
  options: NonNullable<NodemailerAdapterArgs["transportOptions"]>,
) {
  const auth = options.auth;
  return createHash("sha256")
    .update(
      JSON.stringify([
        options.host,
        options.port,
        options.secure,
        auth?.user ?? "",
        auth?.pass ?? "",
      ]),
    )
    .digest("hex");
}

/**
 * Verifies the SMTP server in `config` (lib/email/smtp.ts's
 * `resolveSmtpConfig`). Throws only when the check itself couldn't run;
 * a server that refuses is a result. `create` is for tests.
 */
export async function verifySmtp(
  config: NodemailerAdapterArgs,
  create: (options: object) => Transport = (options) =>
    nodemailer.createTransport(options),
): Promise<SmtpVerifyResult> {
  const options = config.transportOptions;
  if (!options) return { ok: false, reason: "refused" };
  const key = cacheKey(options);
  if (cache?.key === key && Date.now() - cache.at < CACHE_MS) {
    return cache.result;
  }
  const transport = create({
    ...options,
    connectionTimeout: STAGE_TIMEOUT_MS,
    greetingTimeout: STAGE_TIMEOUT_MS,
    socketTimeout: STAGE_TIMEOUT_MS,
  });
  let result: SmtpVerifyResult;
  try {
    await transport.verify();
    result = { ok: true };
  } catch (error) {
    result = { ok: false, reason: smtpFailureReason(error) };
  } finally {
    transport.close();
  }
  cache = { key, at: Date.now(), result };
  return result;
}

/** Forget the last verify (Check Again, or after the settings changed). */
export function clearSmtpVerifyCache(): void {
  cache = null;
}
