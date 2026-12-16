import {
  createHash,
  randomBytes,
  randomInt,
  timingSafeEqual,
} from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database, Json } from "@acme/api";

/**
 * Six-digit codes for channel chats (SMS, Slack, …):
 *
 * - a **link code** proves a person owns a channel identity: the signed-in
 *   web chat shows it (`POST /channels/link/code`), the person sends it FROM
 *   that phone number or Slack user, and the contact is linked to their
 *   account and marked verified;
 * - a **confirmation code** stands in for the web chat's Approve button: a
 *   tool that changes something, asked for in a channel chat, waits until
 *   the person replies with its code.
 *
 * Only a salted sha256 of a code is stored; a code lasts 10 minutes and
 * works once (the "used" update is conditional, so two replies can't both
 * win). Rows are server-only (service role).
 */

type Db = SupabaseClient<Database>;

/** How long a code works. */
export const CODE_TTL_MS = 10 * 60 * 1000;

const CODE_TEXT = /^\d{6}$/;

/** A fresh, uniformly random 6-digit code (leading zeros kept). */
export function generateCode(): string {
  return randomInt(0, 1_000_000).toString().padStart(6, "0");
}

export function newSalt(): string {
  return randomBytes(16).toString("hex");
}

export function hashCode(code: string, salt: string): string {
  return createHash("sha256").update(`${salt}:${code}`).digest("hex");
}

/** Constant-time check of `code` against a stored salt + hash. */
export function codeMatches(code: string, salt: string, hash: string): boolean {
  const a = Buffer.from(hashCode(code, salt), "hex");
  const b = Buffer.from(hash, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

/** The inbound text, if it is (only) a 6-digit code. */
export function asCode(text: string): string | null {
  const t = text.trim();
  return CODE_TEXT.test(t) ? t : null;
}

/** What a code looks like once it is written down anywhere (history). */
export const REDACTED_CODE = "(confirmation code)";

interface CodeRow {
  id: string;
  code_salt: string;
  code_hash: string;
}

/** The first row whose hash matches `code`. */
export function findMatch<T extends CodeRow>(
  rows: readonly T[],
  code: string,
): T | null {
  return rows.find((r) => codeMatches(code, r.code_salt, r.code_hash)) ?? null;
}

// --- Link codes -----------------------------------------------------------

/**
 * A link code for `userId` to send from (channel, contactKey). Earlier
 * unused codes for the same contact and user stop working.
 */
export async function createLinkCode(
  db: Db,
  args: { channel: string; contactKey: string; userId: string },
  now = new Date(),
): Promise<{ code: string; expiresAt: string }> {
  const nowIso = now.toISOString();
  await db
    .from("mod_chat_channel_codes")
    .update({ used_at: nowIso })
    .eq("channel", args.channel)
    .eq("contact_key", args.contactKey)
    .eq("user_id", args.userId)
    .is("used_at", null);
  const code = generateCode();
  const salt = newSalt();
  const expiresAt = new Date(now.getTime() + CODE_TTL_MS).toISOString();
  const { error } = await db.from("mod_chat_channel_codes").insert({
    channel: args.channel,
    contact_key: args.contactKey,
    user_id: args.userId,
    code_salt: salt,
    code_hash: hashCode(code, salt),
    expires_at: expiresAt,
  });
  if (error) throw new Error("Could not create a link code");
  return { code, expiresAt };
}

/**
 * Use a link code sent from (channel, contactKey): the user it was made for,
 * or null when no unexpired, unused code matches. Single use.
 */
export async function redeemLinkCode(
  db: Db,
  args: { channel: string; contactKey: string; code: string },
  now = new Date(),
): Promise<{ userId: string } | null> {
  const nowIso = now.toISOString();
  const { data } = await db
    .from("mod_chat_channel_codes")
    .select("id, user_id, code_salt, code_hash")
    .eq("channel", args.channel)
    .eq("contact_key", args.contactKey)
    .is("used_at", null)
    .gt("expires_at", nowIso)
    .order("expires_at", { ascending: false })
    .limit(10);
  const match = findMatch(data ?? [], args.code);
  if (!match) return null;
  const claimed = await claim(db, "mod_chat_channel_codes", match.id, nowIso);
  return claimed ? { userId: match.user_id } : null;
}

// --- Confirmation codes ---------------------------------------------------

export interface PendingToolCallArgs {
  threadId: string | null;
  channel: string;
  contactKey: string;
  userId: string;
  provider: string;
  toolName: string;
  input: Record<string, unknown>;
  summary: string;
}

/** Store a tool call waiting for its confirmation code; returns the code. */
export async function createPendingToolCall(
  db: Db,
  args: PendingToolCallArgs,
  now = new Date(),
): Promise<{ code: string; expiresAt: string }> {
  const code = generateCode();
  const salt = newSalt();
  const expiresAt = new Date(now.getTime() + CODE_TTL_MS).toISOString();
  const { error } = await db.from("mod_chat_pending_tool_calls").insert({
    thread_id: args.threadId,
    channel: args.channel,
    contact_key: args.contactKey,
    user_id: args.userId,
    provider: args.provider,
    tool_name: args.toolName,
    input: args.input as Json,
    summary: args.summary,
    code_salt: salt,
    code_hash: hashCode(code, salt),
    expires_at: expiresAt,
  });
  if (error) throw new Error("Could not hold the action for confirmation");
  return { code, expiresAt };
}

export interface ConfirmedToolCall {
  id: string;
  userId: string;
  provider: string;
  toolName: string;
  input: Record<string, unknown>;
  summary: string;
}

/**
 * Use a confirmation code replied from (channel, contactKey) by `userId`
 * (the contact's verified owner now): the held call, or null when no
 * unexpired, unused call of theirs matches. Single use.
 */
export async function redeemPendingToolCall(
  db: Db,
  args: { channel: string; contactKey: string; userId: string; code: string },
  now = new Date(),
): Promise<ConfirmedToolCall | null> {
  const nowIso = now.toISOString();
  const { data } = await db
    .from("mod_chat_pending_tool_calls")
    .select(
      "id, user_id, provider, tool_name, input, summary, code_salt, code_hash",
    )
    .eq("channel", args.channel)
    .eq("contact_key", args.contactKey)
    .eq("user_id", args.userId)
    .is("used_at", null)
    .gt("expires_at", nowIso)
    .order("expires_at", { ascending: false })
    .limit(10);
  const match = findMatch(data ?? [], args.code);
  if (!match) return null;
  if (!(await claim(db, "mod_chat_pending_tool_calls", match.id, nowIso))) {
    return null;
  }
  const input =
    match.input &&
    typeof match.input === "object" &&
    !Array.isArray(match.input)
      ? (match.input as Record<string, unknown>)
      : {};
  return {
    id: match.id,
    userId: match.user_id,
    provider: match.provider,
    toolName: match.tool_name,
    input,
    summary: match.summary,
  };
}

/** Mark a row used, only if it still isn't and hasn't expired. */
async function claim(
  db: Db,
  table: "mod_chat_channel_codes" | "mod_chat_pending_tool_calls",
  id: string,
  nowIso: string,
): Promise<boolean> {
  const { data } = await db
    .from(table)
    .update({ used_at: nowIso })
    .eq("id", id)
    .is("used_at", null)
    .gt("expires_at", nowIso)
    .select("id");
  return (data ?? []).length === 1;
}

/** A short, one-line description of a held tool call for the reply text. */
export function summarizeCall(
  toolName: string,
  input: Record<string, unknown>,
  limit = 160,
): string {
  let args: string;
  try {
    args = JSON.stringify(input);
  } catch {
    args = "";
  }
  const text = args && args !== "{}" ? `${toolName} ${args}` : toolName;
  return text.length > limit ? `${text.slice(0, limit - 1)}…` : text;
}
