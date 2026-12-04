import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

import { can, CORE_PERMISSIONS } from "@acme/mod-kit/permissions";

import { env, supabaseAnonKey } from "~/env";
import { getPayloadClient } from "~/lib/cms/payload-client";
import { localMailpitUrl } from "~/lib/supabase/config";

/**
 * Authentication → **Send Test Email** (PLAN §11.21): sends a sign-in email
 * (Supabase's magic link / code template) to the admin's own address, so
 * they can see auth emails arrive through Supabase's mail settings. It never
 * creates an account, and the link only signs in the admin themselves.
 * Admins only.
 */
export const dynamic = "force-dynamic";

export async function POST() {
  const payload = await getPayloadClient();
  const { user } = await payload.auth({ headers: await headers() });
  if (!user || !can(user, CORE_PERMISSIONS.settings, "all")) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const email = typeof user.email === "string" ? user.email : "";
  if (!email) {
    return NextResponse.json(
      { error: "Your account has no email address." },
      { status: 400 },
    );
  }

  // A plain anon client: sending the email must not touch the admin's own
  // browser session (no cookies, no PKCE state).
  const supabase = createClient(
    env.NEXT_PUBLIC_SUPABASE_URL,
    supabaseAnonKey(),
    {
      auth: { persistSession: false, autoRefreshToken: false },
    },
  );
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: { shouldCreateUser: false },
  });
  if (error) {
    const limited = error.status === 429 || /rate limit/i.test(error.message);
    payload.logger.warn(`[auth-test-email] ${error.message}`);
    return NextResponse.json(
      {
        error: limited
          ? "Supabase is limiting auth emails right now. Try again in a few minutes."
          : `Supabase couldn't send it: ${error.message}`,
      },
      { status: limited ? 429 : 502 },
    );
  }
  const mailpit = localMailpitUrl();
  return NextResponse.json({
    ok: true,
    message: mailpit
      ? `Sent to ${email}. Locally it lands in Mailpit (${mailpit}).`
      : `Sent to ${email}. Check your inbox and spam folder.`,
  });
}
