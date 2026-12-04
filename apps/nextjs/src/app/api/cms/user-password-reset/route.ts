import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod/v4";

import { can, CORE_PERMISSIONS } from "@acme/mod-kit/permissions";

import { getPayloadClient } from "~/lib/cms/payload-client";
import { passwordResetByAdminEmail } from "~/lib/email/security-notices";
import { getSiteUrl } from "~/lib/site-url";
import { createAdminClient } from "~/lib/supabase/admin";

/**
 * Email a member a link to choose a new password, from /admin (Users →
 * Change Password → Send Reset Email Instead). The admin never sees or sets a
 * password this way.
 *
 * The link is a `token_hash` page link, like the kit's other auth emails
 * (/confirm-email verifies it, then continues to /reset-password): GoTrue's
 * redirect-style recovery link needs PKCE state from the browser that asked,
 * and here the server asks. Service role, server-only (golden rule #2).
 *
 * Authed via the Payload admin session and restricted to the `admin` role;
 * keyed by the Payload user doc id; trashed rows are refused.
 */
export const dynamic = "force-dynamic";

const bodySchema = z.object({
  docId: z.union([z.string(), z.number()]).transform(String),
});

export async function POST(request: Request) {
  const payload = await getPayloadClient();
  const { user } = await payload.auth({ headers: await headers() });
  if (!user || !can(user, CORE_PERMISSIONS.people, "all")) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid input" }, { status: 400 });
  }

  const doc = await payload
    .findByID({ collection: "users", id: parsed.data.docId, depth: 0 })
    .catch(() => null);
  if (!doc?.supabaseUserId || !doc.email) {
    return NextResponse.json({ error: "User not linked" }, { status: 404 });
  }
  if (doc.deletedAt) {
    return NextResponse.json(
      { error: "Restore this user from the Trash first." },
      { status: 409 },
    );
  }

  const { data, error } = await createAdminClient().auth.admin.generateLink({
    type: "recovery",
    email: doc.email,
  });
  const tokenHash = data.properties?.hashed_token;
  if (error || !tokenHash) {
    return NextResponse.json(
      { error: error?.message ?? "Could not create a reset link." },
      { status: 400 },
    );
  }

  const link = new URL("/confirm-email", getSiteUrl());
  link.searchParams.set("token_hash", tokenHash);
  link.searchParams.set("type", "recovery");
  link.searchParams.set("next", "/reset-password");

  try {
    await payload.sendEmail({
      to: doc.email,
      ...passwordResetByAdminEmail({ email: doc.email, link: link.href }),
    });
  } catch (e) {
    payload.logger.error(
      `[user-password-reset] email failed for ${doc.supabaseUserId}: ${
        e instanceof Error ? e.message : String(e)
      }`,
    );
    return NextResponse.json(
      { error: "The email could not be sent. Check your email settings." },
      { status: 502 },
    );
  }

  payload.logger.info(
    `[user-password-reset] admin ${String(user.id)} sent a reset link to ${doc.supabaseUserId}`,
  );
  return NextResponse.json({ ok: true });
}
