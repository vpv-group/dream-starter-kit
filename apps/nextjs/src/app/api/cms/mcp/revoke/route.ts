import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod/v4";

import { can, CORE_PERMISSIONS } from "@acme/mod-kit/permissions";

import { revokeConnection } from "~/lib/admin/ai-agents";
import { getPayloadClient } from "~/lib/cms/payload-client";
import { getMcpStoreClient } from "~/lib/mcp/config";

/**
 * Channels → AI Agents → **Revoke** (lib/admin/ai-agents.ts): ends one MCP
 * client's refresh tokens for one person. Admins only. The service-role
 * client is needed because the OAuth tables deny every RLS role (server
 * only, golden rule #2).
 */
export const dynamic = "force-dynamic";

const bodySchema = z.object({
  clientId: z.string().min(1).max(200),
  supabaseUserId: z.uuid(),
});

export async function POST(request: Request) {
  const payload = await getPayloadClient();
  const { user } = await payload.auth({ headers: await headers() });
  if (!user || !can(user, CORE_PERMISSIONS.settings, "all")) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid input" }, { status: 400 });
  }
  const { clientId, supabaseUserId } = parsed.data;
  try {
    const revoked = await revokeConnection(
      getMcpStoreClient(),
      clientId,
      supabaseUserId,
    );
    payload.logger.info(
      `[mcp] admin ${String(user.id)} revoked client ${clientId} for ${supabaseUserId} (${revoked} token(s))`,
    );
    return NextResponse.json({ ok: true, revoked });
  } catch (e) {
    payload.logger.error(
      `[mcp] revoke failed: ${e instanceof Error ? e.message : String(e)}`,
    );
    return NextResponse.json(
      { error: "The connection could not be revoked." },
      { status: 500 },
    );
  }
}
