import { createHash, randomBytes } from "node:crypto";

/**
 * Invite tokens: 32 random bytes, base64url (43 chars) — the same shape
 * `create_invitations` emits for workspace invites, so one URL pattern
 * (`/invite/{token}`, WORKSPACE_TOKEN_RE) carries both kinds. Only the
 * SHA-256 hex is stored (matches `public.sha256_hex`).
 */
export function newInviteToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashInviteToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

/** `now + days`, as an ISO timestamp. */
export function inviteExpiresAt(days: number, now = new Date()): string {
  return new Date(now.getTime() + days * 24 * 60 * 60 * 1000).toISOString();
}
