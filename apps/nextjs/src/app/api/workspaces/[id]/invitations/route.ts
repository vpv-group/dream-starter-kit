import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { z } from "zod/v4";

import { MAX_INVITES_PER_REQUEST } from "@acme/app";
import { slidingWindow } from "@acme/config";

import { getRequestClient } from "~/lib/supabase/request-client";
import {
  InviteError,
  inviteToWorkspace,
} from "~/lib/workspaces/invite-service";

/**
 * POST /api/workspaces/:id/invitations — invite by email.
 *
 *   body: { emails: string[], role: "member" | "admin" | "owner" }
 *   200:  { results: [{ email, result, link? }] }
 *
 * create_invitations (SQL, as the caller) checks rights: owners/admins invite
 * members or admins (~50 per workspace per day); staff invite with any role,
 * including `owner` (the first to accept owns a workspace staff set up). It
 * dedupes, skips members and rotates tokens for re-invites; this route then
 * emails each new token via the Supabase Invite template. `link` is returned
 * only for `existing_account` rows so the inviter can share it (Supabase
 * won't send its invite template to an existing account).
 */
export const dynamic = "force-dynamic";

const bodySchema = z.object({
  emails: z.array(z.string().max(320)).min(1).max(MAX_INVITES_PER_REQUEST),
  role: z.enum(["member", "admin", "owner"]).default("member"),
});

const RATE_WINDOW_MS = 10 * 60_000;
const RATE_LIMIT = 20;
const hitsByUser = new Map<string, number[]>();

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await getRequestClient(req);
  if (!auth)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { user, supabase } = auth;

  const { allowed, hits } = slidingWindow(
    hitsByUser.get(user.id) ?? [],
    Date.now(),
    RATE_WINDOW_MS,
    RATE_LIMIT,
  );
  hitsByUser.set(user.id, hits);
  if (!allowed) {
    return NextResponse.json(
      { error: "Too many invite requests. Try again shortly." },
      { status: 429 },
    );
  }

  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
  const { id: orgId } = await params;

  try {
    const results = await inviteToWorkspace(supabase, user.id, {
      orgId,
      emails: parsed.data.emails,
      role: parsed.data.role,
    });
    return NextResponse.json({ results });
  } catch (error) {
    if (error instanceof InviteError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status },
      );
    }
    throw error;
  }
}
