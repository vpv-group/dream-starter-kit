import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { nextSignupStep } from "@acme/app";

import { PhoneStepForm } from "~/components/auth/phone-step-form";
import { OnboardingShell } from "~/components/onboarding/onboarding-shell";
import { getAuthSettings, getBranding } from "~/lib/payload";
import { createClient } from "~/lib/supabase/server";
import { welcomePath } from "~/lib/workspaces/pending-token";

export const metadata = { title: "What’s your phone number?" };

/**
 * The phone step after sign-up, while staff have it on (docs/AUTH.md → Phone
 * numbers). `/welcome` sends people here and gets them back, like the name
 * step. `?from=profile` verifies a number later, from /profile.
 */
export default async function PhoneStepPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const fromProfile = params.from === "profile";
  const next = fromProfile ? "/profile" : welcomePath(params);

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user || user.is_anonymous) redirect("/sign-in");

  const { data: profile } = await supabase
    .from("profiles")
    .select(
      "first_name, last_name, signup_completed_at, phone_verified_at, phone_skipped_at, is_staff, is_anonymous",
    )
    .eq("id", user.id)
    .maybeSingle();
  const settings = await getAuthSettings();
  const due = fromProfile
    ? settings.phoneSignup !== "off" && !profile?.phone_verified_at
    : nextSignupStep(profile, settings) === "phone";
  if (!due) redirect(next);

  const branding = await getBranding();
  const locale = (await headers()).get("accept-language")?.split(",")[0];
  return (
    <OnboardingShell branding={branding} headerRight={user.email}>
      <PhoneStepForm
        locale={locale}
        next={next}
        leave={
          fromProfile
            ? "cancel"
            : settings.phoneSignup === "optional"
              ? "skip"
              : null
        }
      />
    </OnboardingShell>
  );
}
