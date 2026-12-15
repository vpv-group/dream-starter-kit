import "server-only";

import { createAdminClient } from "~/lib/supabase/admin";

/**
 * True while nobody is staff yet — the next sign-up is the founder's (the
 * first permanent profile becomes staff; anonymous users never count). Used
 * to show the site-license disclosure on the founder's sign-up form. Service-role count (golden rule #2: server
 * only); any failure is logged and answers false (no notice) rather than
 * breaking sign-up.
 */
export async function isFounderSignup(): Promise<boolean> {
  try {
    const { count, error } = await createAdminClient()
      .from("profiles")
      .select("id", { count: "exact", head: true })
      .eq("is_staff", true)
      .eq("is_anonymous", false);
    if (error) console.error("[first-account] staff count failed", error);
    return !error && count === 0;
  } catch (error) {
    console.error("[first-account] staff count failed", error);
    return false;
  }
}
