import { headers } from "next/headers";
import { NextResponse } from "next/server";

import { can, CORE_PERMISSIONS } from "@acme/mod-kit/permissions";

import { backfillUsers } from "~/lib/cms/backfill-users";
import { getPayloadClient } from "~/lib/cms/payload-client";

/**
 * Users → list ⋯ → **Backfill Users** (PLAN §11.2): mirror every Supabase
 * user into Users, as `pnpm cms:backfill-users` does. Admins only;
 * idempotent.
 */
export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function POST() {
  const payload = await getPayloadClient();
  const { user } = await payload.auth({ headers: await headers() });
  if (!user || !can(user, CORE_PERMISSIONS.people, "all")) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const { total } = await backfillUsers();
    payload.logger.info(
      `[users] admin ${String(user.id)} backfilled ${total} user(s)`,
    );
    return NextResponse.json({ ok: true, total });
  } catch (e) {
    payload.logger.error(
      `[users] backfill failed: ${e instanceof Error ? e.message : String(e)}`,
    );
    return NextResponse.json(
      { error: "The backfill stopped part way. Try again." },
      { status: 500 },
    );
  }
}
