import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod/v4";

import {
  COMMENT_ACTIONS,
  moderateComments,
  moderateReport,
  ModerationError,
  REPORT_ACTIONS,
} from "~/lib/admin/moderation";
import { getPayloadClient } from "~/lib/cms/payload-client";

/**
 * The moderation buttons in /admin (Reports: Resolve, Dismiss, Remove
 * Content, Suspend User; Comments: Approve, Hide, one or many). Authed via
 * the Payload admin session and limited to admins and editors (the roles
 * Reports and comment status allow to change); each write then runs as that
 * person, so Payload's access rules still apply (lib/admin/moderation.ts).
 */
export const dynamic = "force-dynamic";

const MODERATOR_ROLES: readonly string[] = ["admin", "editor"];

const id = z.union([z.string().min(1), z.number()]);

const bodySchema = z.discriminatedUnion("collection", [
  z.object({
    collection: z.literal("reports"),
    id,
    action: z.enum(REPORT_ACTIONS),
  }),
  z.object({
    collection: z.literal("comments"),
    ids: z.array(id).min(1).max(100),
    action: z.enum(COMMENT_ACTIONS),
  }),
]);

export async function POST(request: Request) {
  const payload = await getPayloadClient();
  const { user } = await payload.auth({ headers: await headers() });
  if (!user?.roles.some((role) => MODERATOR_ROLES.includes(role))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid input" }, { status: 400 });
  }
  const body = parsed.data;

  try {
    const result =
      body.collection === "reports"
        ? await moderateReport({ payload, user }, body.id, body.action)
        : await moderateComments({ payload, user }, body.ids, body.action);
    payload.logger.info(
      `[moderation] ${String(user.id)} ${body.action} ${body.collection} ${
        body.collection === "reports" ? String(body.id) : body.ids.join(",")
      }`,
    );
    return NextResponse.json({ ok: true, ...result });
  } catch (e) {
    if (e instanceof ModerationError) {
      return NextResponse.json({ error: e.message }, { status: e.status });
    }
    const message = e instanceof Error ? e.message : String(e);
    payload.logger.error(`[moderation] ${body.action} failed: ${message}`);
    // Payload's own access errors read "You are not allowed to perform this
    // action." — pass them on; anything else stays generic.
    const forbidden = /not allowed/i.test(message);
    return NextResponse.json(
      { error: forbidden ? message : "Something went wrong." },
      { status: forbidden ? 403 : 500 },
    );
  }
}
