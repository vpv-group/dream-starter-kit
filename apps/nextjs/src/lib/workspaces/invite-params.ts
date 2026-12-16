/**
 * Auth page query params.
 *
 * JoinSignIn: /invite/[token]/continue sends signed-out invitees to
 * /sign-in?invite=1&email=…&ws=… so the auth form locks the invited address and
 * says "Join {workspace}". Display-only: acceptance re-checks the confirmed
 * email server-side.
 *
 * Without `invite=1`, `?email=` is only a suggestion: /sign-up prefills it as
 * an editable value (`prefillEmail`) so another page can link someone to sign
 * up with their address filled in.
 */
export function readInviteParams(
  params: Record<string, string | string[] | undefined>,
): { lockedEmail?: string; workspaceName?: string; prefillEmail?: string } {
  const one = (v: string | string[] | undefined) =>
    typeof v === "string" ? v.trim() : undefined;
  if (one(params.invite) !== "1") {
    const prefillEmail = readPrefillEmail(one(params.email));
    return prefillEmail ? { prefillEmail } : {};
  }
  const email = one(params.email);
  const ws = one(params.ws);
  return {
    lockedEmail: email && /^[^@\s]+@[^@\s]+$/.test(email) ? email : undefined,
    workspaceName: ws ? ws.slice(0, 64) : undefined,
  };
}

/** Max length of an email address (RFC 5321 path limit). */
const MAX_EMAIL_LENGTH = 254;

/**
 * A plausible address (one @, a dotted domain, no spaces, quotes or angle
 * brackets), else undefined. Supabase still validates it on submit.
 */
function readPrefillEmail(email: string | undefined): string | undefined {
  if (!email || email.length > MAX_EMAIL_LENGTH) return undefined;
  return /^[^@\s<>"]+@[^@\s<>".]+(?:\.[^@\s<>".]+)+$/.test(email)
    ? email
    : undefined;
}
