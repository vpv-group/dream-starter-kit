import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * The consent ticket: proof that THIS signed-in person was shown the approval
 * screen for THIS authorization request and pressed Allow.
 *
 * Any client can self-register (dynamic client registration), so a signed-in
 * session alone must never be enough to issue a code: a crafted
 * /oauth/authorize link would hand an attacker's client access as whoever
 * opened it. The consent page embeds a ticket only the server can sign, bound
 * to the user, the client, the redirect, the PKCE challenge and the scope the
 * page showed ("read only" or "read and change"); the POST that
 * issues the code must carry it. A page on another site can neither read the
 * ticket nor forge one. Stateless (HMAC with the MCP secret), short-lived.
 */
export const CONSENT_TICKET_TTL_SECONDS = 10 * 60;

export interface ConsentBinding {
  userId: string;
  clientId: string;
  redirectUri: string;
  codeChallenge: string;
  state: string | null;
  /** The scope the person approved (what the page showed). */
  scope: string;
}

function mac(secret: string, binding: ConsentBinding, exp: number): string {
  return createHmac("sha256", secret)
    .update(
      JSON.stringify([
        "mcp-consent-v2",
        binding.userId,
        binding.clientId,
        binding.redirectUri,
        binding.codeChallenge,
        binding.state ?? "",
        binding.scope,
        exp,
      ]),
    )
    .digest("base64url");
}

export function signConsentTicket(
  secret: string,
  binding: ConsentBinding,
  nowSeconds: number = Math.floor(Date.now() / 1000),
): string {
  const exp = nowSeconds + CONSENT_TICKET_TTL_SECONDS;
  return `${exp}.${mac(secret, binding, exp)}`;
}

export function verifyConsentTicket(
  secret: string,
  ticket: string | null | undefined,
  binding: ConsentBinding,
  nowSeconds: number = Math.floor(Date.now() / 1000),
): boolean {
  if (!ticket) return false;
  const dot = ticket.indexOf(".");
  if (dot <= 0) return false;
  const exp = Number(ticket.slice(0, dot));
  if (!Number.isSafeInteger(exp) || exp < nowSeconds) return false;
  const given = Buffer.from(ticket.slice(dot + 1));
  const expected = Buffer.from(mac(secret, binding, exp));
  return given.length === expected.length && timingSafeEqual(given, expected);
}
