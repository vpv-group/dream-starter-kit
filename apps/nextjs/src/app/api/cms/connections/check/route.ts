import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { createLocalReq } from "payload";
import { z } from "zod";

import {
  recheckConnection,
  revalidateConnections,
} from "~/lib/admin/connections/run";
import { isAdminUser } from "~/lib/admin/provider-utils";
import { getPayloadClient } from "~/lib/cms/payload-client";

/**
 * /admin/connections → **Check Again** (docs/CONNECTIONS.md). With an `id`,
 * re-runs that card's check and returns the card (names and statuses only,
 * never a secret value); without one, drops the cached page so the next
 * load checks everything. Admins only.
 */
export const dynamic = "force-dynamic";

const Body = z.object({ id: z.string().min(1).max(200).optional() });

export async function POST(request: Request) {
  const payload = await getPayloadClient();
  const { user } = await payload.auth({ headers: await headers() });
  if (!user || !isAdminUser(user)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const parsed = Body.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
  const { id } = parsed.data;
  if (!id) {
    revalidateConnections();
    return NextResponse.json({ ok: true });
  }
  const req = await createLocalReq({ user }, payload);
  const card = await recheckConnection(req, id);
  if (!card) {
    return NextResponse.json({ error: "Unknown connection" }, { status: 404 });
  }
  return NextResponse.json({ card });
}
