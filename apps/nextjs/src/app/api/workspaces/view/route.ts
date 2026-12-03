import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";

import { getRequestClient } from "~/lib/supabase/request-client";
import { VIEW_ORG_COOKIE } from "~/lib/workspaces/server";

/**
 * POST /api/workspaces/view — staff pick the workspace the switchers scope
 * to: `{ orgId: string | null, preview?: boolean }` (null = all workspaces).
 * The id is checked through `staff_workspaces` (staff only; refuses everyone
 * else), then stored in the httpOnly `view_org` cookie that
 * `getWorkspaceView()` reads.
 *
 * `preview: true` (header Account switcher) also previews that workspace as
 * its members see it, for this browser session only
 * (`set_staff_member_preview`, docs/WORKSPACES.md → Previewing an account);
 * any other call ends a preview.
 */
export const dynamic = "force-dynamic";

const ONE_YEAR = 60 * 60 * 24 * 365;

export async function POST(req: NextRequest) {
  const auth = await getRequestClient(req);
  if (!auth)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let orgId: string | null;
  let preview: boolean;
  try {
    const body = (await req.json()) as { orgId?: unknown; preview?: unknown };
    orgId = typeof body.orgId === "string" && body.orgId ? body.orgId : null;
    preview = body.preview === true && orgId !== null;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  // Staff check (and existence, when an id is given) in one call.
  const { data, error } = await auth.supabase.rpc("staff_workspaces", {
    _ids: orgId ? [orgId] : undefined,
    _limit: 1,
  });
  if (error) {
    return NextResponse.json(
      { error: "Only staff can switch workspaces here." },
      { status: 403 },
    );
  }
  if (orgId && !data[0]) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  // Start the preview for this session, or end any preview (null).
  // The generated type omits null; the function takes it to end a preview.
  const previewArgs = { _org: preview ? orgId : null } as unknown as {
    _org: string;
  };
  const { error: previewError } = await auth.supabase.rpc(
    "set_staff_member_preview",
    previewArgs,
  );
  if (previewError && preview) {
    return NextResponse.json(
      { error: "Couldn't start the preview." },
      { status: 400 },
    );
  }

  const res = NextResponse.json({ orgId, preview });
  if (orgId) {
    res.cookies.set(VIEW_ORG_COOKIE, orgId, {
      httpOnly: true,
      sameSite: "lax",
      secure: req.nextUrl.protocol === "https:",
      path: "/",
      maxAge: ONE_YEAR,
    });
  } else {
    res.cookies.delete(VIEW_ORG_COOKIE);
  }
  return res;
}
