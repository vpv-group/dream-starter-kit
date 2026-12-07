import { NextResponse } from "next/server";

import { env } from "~/env";
import { androidAssetLinks } from "~/lib/native-app-links";

/**
 * Android App Links: tells Android which app may open this site's auth email
 * links (lib/native-app-links.ts). 404 until NATIVE_ANDROID_PACKAGE and
 * NATIVE_ANDROID_CERT_SHA256 are set.
 */
export const dynamic = "force-dynamic";

export function GET() {
  const doc = androidAssetLinks(
    env.NATIVE_ANDROID_PACKAGE,
    env.NATIVE_ANDROID_CERT_SHA256,
  );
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
