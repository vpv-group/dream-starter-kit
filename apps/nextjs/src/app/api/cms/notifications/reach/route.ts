import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod/v4";

import { countAudience } from "@acme/mcp";

import { getPayloadClient } from "~/lib/cms/payload-client";
import { createAdminClient } from "~/lib/supabase/admin";

/**
 * Push Notifications → Audience: how many members the chosen audience
 * reaches, counted with the same SQL the send uses. Staff only (admins and
 * editors, who can edit notifications). Returns a count, never a user list.
 */
export const dynamic = "force-dynamic";

const STAFF_ROLES: readonly string[] = ["admin", "editor"];

const id = z.union([z.string(), z.number()]);
const bodySchema = z.object({
  audience: z.enum(["all", "segment", "users"]),
  targetUsers: z
    .array(z.union([id, z.object({ id })]))
    .max(1000)
    .nullish(),
  segment: z.record(z.string(), z.unknown()).nullish(),
});

export async function POST(request: Request) {
  const payload = await getPayloadClient();
  const { user } = await payload.auth({ headers: await headers() });
  if (!user?.roles.some((role) => STAFF_ROLES.includes(role))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid audience." }, { status: 400 });
  }
  try {
    const members = await countAudience(
      { payload, admin: createAdminClient() },
      parsed.data,
    );
    return NextResponse.json({ members });
  } catch (e) {
    payload.logger.error(
      `[push-reach] ${e instanceof Error ? e.message : String(e)}`,
    );
    return NextResponse.json(
      { error: "Couldn't count the audience." },
      { status: 500 },
    );
  }
}
