import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod/v4";

import { can, CORE_PERMISSIONS } from "@acme/mod-kit/permissions";

import { getPayloadClient } from "~/lib/cms/payload-client";
import { getSiteUrl } from "~/lib/site-url";
import { createAdminClient } from "~/lib/supabase/admin";

/**
 * Users → list ⋯ → **Resend Invites** (PLAN §11.2): emails the invite again
 * to each selected user who hasn't accepted yet. Someone who already joined
 * is skipped (Supabase refuses to invite a confirmed account). Admins only.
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
  const admin = createAdminClient();
  let sent = 0;
  for (const doc of docs) {
    if (!doc.email || doc.deletedAt) continue;
    const { error } = await admin.auth.admin.inviteUserByEmail(doc.email, {
      redirectTo: `${getSiteUrl()}/accept-invite`,
    });
    if (!error) sent++;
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
