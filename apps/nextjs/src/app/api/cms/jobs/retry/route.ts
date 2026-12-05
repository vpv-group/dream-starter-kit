import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod/v4";

import { can, CORE_PERMISSIONS } from "@acme/mod-kit/permissions";

import { retryJobs } from "~/lib/admin/jobs";
import { getPayloadClient } from "~/lib/cms/payload-client";

/**
 * System → Background Jobs → **Retry** (lib/admin/jobs.ts). Admins only,
 * like the Background Jobs list itself.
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
  if (!user || !can(user, CORE_PERMISSIONS.settings, "all")) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid input" }, { status: 400 });
  }
  try {
    const result = await retryJobs(payload, parsed.data.ids);
    payload.logger.info(
      `[jobs] ${String(user.id)} retried ${result.retried} job(s)`,
    );
    if (result.retried === 0) {
      return NextResponse.json(
        { error: "Only failed jobs can be retried." },
        { status: 409 },
      );
    }
    return NextResponse.json({ ok: true, ...result });
  } catch (e) {
    payload.logger.error(
      `[jobs] retry failed: ${e instanceof Error ? e.message : String(e)}`,
    );
    return NextResponse.json(
      { error: "The job could not be queued again." },
      { status: 500 },
    );
  }
}
