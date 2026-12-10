import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod/v4";

import { can, CORE_PERMISSIONS } from "@acme/mod-kit/permissions";

import { getPayloadClient } from "~/lib/cms/payload-client";
import { sendSiteInvite } from "~/lib/invites/site-invite";
import { getAuthSettings } from "~/lib/payload";
import { createAdminClient } from "~/lib/supabase/admin";

/**
 * Users → list ⋯ → **Resend Invites** (PLAN §11.2): emails the invite again
 * to each selected user who hasn't accepted yet, with a new /invite/{token}
 * link valid for Invite Expiry Days (the previous link stops working). Someone
 * who already joined is skipped (Supabase refuses to invite a confirmed
 * account, and their previous link is kept). So is someone whose pending
 * invite is to a workspace: a site invite would replace that email's copy and
 * link without joining them — resend it from the workspace's Members page.
 * Admins only.
 */
export const dynamic = "force-dynamic";

const bodySchema = z.object({
  ids: z
    .array(z.union([z.string().min(1), z.number()]))
    .min(1)
    .max(100),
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

  const { docs } = await payload.find({
    collection: "users",
    where: { id: { in: parsed.data.ids } },
    depth: 0,
    limit: parsed.data.ids.length,
    pagination: false,
    user,
    overrideAccess: false,
  });
  const settings = await getAuthSettings();
  const emails = docs.flatMap((d) => (d.email ? [d.email.toLowerCase()] : []));
  const { data: workspaceInvites } = emails.length
    ? await createAdminClient()
        .from("invitations")
        .select("email")
        .eq("status", "pending")
        .in("email", emails)
    : { data: [] };
  const invitedToWorkspace = new Set(
    (workspaceInvites ?? []).map((i) => i.email.toLowerCase()),
  );
  let sent = 0;
  for (const doc of docs) {
    if (!doc.email || doc.deletedAt) continue;
    if (invitedToWorkspace.has(doc.email.toLowerCase())) continue;
    const result = await sendSiteInvite({
      email: doc.email,
      role: doc.role ?? "member",
      invitedBy: user.supabaseUserId ?? null,
      expiryDays: settings.inviteExpiryDays,
    });
    if (result.delivery === "sent") sent++;
  }
  payload.logger.info(
    `[users] admin ${String(user.id)} resent ${sent} invite(s)`,
  );
  return NextResponse.json({
    ok: true,
    sent,
    skipped: parsed.data.ids.length - sent,
  });
}
