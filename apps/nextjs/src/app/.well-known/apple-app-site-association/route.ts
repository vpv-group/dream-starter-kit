import { NextResponse } from "next/server";

import { env } from "~/env";
import { appleAppSiteAssociation } from "~/lib/native-app-links";

/**
 * iOS Universal Links: tells iOS which app may open this site's auth email
 * links (lib/native-app-links.ts). Served as JSON with no extension, no
 * redirect, as Apple requires. 404 until NATIVE_IOS_APP_IDS is set.
 */
export const dynamic = "force-dynamic";

export function GET() {
  const doc = appleAppSiteAssociation(env.NATIVE_IOS_APP_IDS);
  if (!doc) {
    return NextResponse.json(
      { error: "not configured" },
      { status: 404, headers: { "Cache-Control": "no-store" } },
    );
  }
  return NextResponse.json(doc, {
    headers: { "Cache-Control": "public, max-age=3600" },
  });
}
