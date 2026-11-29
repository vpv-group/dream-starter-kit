import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod/v4";

import { getPayloadClient } from "~/lib/cms/payload-client";
import { PushTestError, sendTestPush } from "~/lib/cms/push-test";
import { createClient } from "~/lib/supabase/server";

/**
 * Push Notifications → **Send Test to Me** (lib/cms/push-test.ts). Staff
 * only (admins and editors, who can edit notifications); sends to the
 * caller's own devices through their own Supabase session.
 */
export const dynamic = "force-dynamic";

const STAFF_ROLES: readonly string[] = ["admin", "editor"];

const bodySchema = z.object({
  title: z.string().trim().min(1).max(200),
  body: z.string().max(2000).nullish(),
  url: z.string().max(2000).nullish(),
});

export async function POST(request: Request) {
  const payload = await getPayloadClient();
  const { user } = await payload.auth({ headers: await headers() });
  if (!user?.roles.some((role) => STAFF_ROLES.includes(role))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Add a title before sending a test." },
      { status: 400 },
    );
  }
  try {
    const { sent } = await sendTestPush(await createClient(), parsed.data);
    return NextResponse.json({ ok: true, sent });
  } catch (e) {
    if (e instanceof PushTestError) {
      return NextResponse.json({ error: e.message }, { status: e.status });
    }
    payload.logger.error(
      `[push-test] ${e instanceof Error ? e.message : String(e)}`,
    );
    return NextResponse.json(
      { error: "Something went wrong." },
      { status: 500 },
    );
  }
}
