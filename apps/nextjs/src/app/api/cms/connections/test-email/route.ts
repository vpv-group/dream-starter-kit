import { headers } from "next/headers";
import { NextResponse } from "next/server";

import { isAdminUser } from "~/lib/admin/provider-utils";
import { getPayloadClient } from "~/lib/cms/payload-client";
import { localMailpitUrl } from "~/lib/supabase/config";

/**
 * /admin/connections → Email (SMTP) → **Send Test Email**: sends one plain
 * email through the app's own mail settings (Payload's email adapter, the
 * same one notifications and invites use) to the admin's own address.
 * Admins only.
 */
export const dynamic = "force-dynamic";

export async function POST() {
  const payload = await getPayloadClient();
  const { user } = await payload.auth({ headers: await headers() });
  if (!user || !isAdminUser(user)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const to = typeof user.email === "string" ? user.email : "";
  if (!to) {
    return NextResponse.json(
      { error: "Your account has no email address." },
      { status: 400 },
    );
  }
  try {
    await payload.sendEmail({
      to,
      subject: "Test email from your site",
      text: "This is a test email sent from Admin → Connections. If you can read it, your site can send email.",
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    payload.logger.warn(`[connections-test-email] ${message}`);
    return NextResponse.json(
      { error: `The email couldn't be sent: ${message}` },
      { status: 502 },
    );
  }
  const mailpit = localMailpitUrl();
  return NextResponse.json({
    ok: true,
    message: mailpit
      ? `Sent to ${to}. Locally it lands in Mailpit (${mailpit}).`
      : `Sent to ${to}. Check your inbox and spam folder.`,
  });
}
