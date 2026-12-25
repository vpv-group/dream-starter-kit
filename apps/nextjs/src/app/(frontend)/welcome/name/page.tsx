import { redirect } from "next/navigation";

import { nextSignupStep, suggestNames } from "@acme/app";

import { NameStepForm } from "~/components/auth/name-step-form";
import { OnboardingShell } from "~/components/onboarding/onboarding-shell";
import { getAuthSettings, getBranding } from "~/lib/payload";
import { createClient } from "~/lib/supabase/server";
import { WORKSPACE_TOKEN_RE } from "~/lib/workspaces/pending-token";

export const metadata = { title: "What’s your name?" };

/**
 * The name step after sign-up, for accounts whose sign-up method didn't ask
 * (an emailed link or code, Google, Apple, SSO). `/welcome` sends people here
 * and the form returns them to it, so an invite they came with still applies.
 */
export default async function NameStepPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const kind = (["invite", "join"] as const).find((k) => {
    const value = params[k];
    return typeof value === "string" && WORKSPACE_TOKEN_RE.test(value);
  });
  const next = kind
    ? `/welcome?${kind}=${encodeURIComponent(String(params[kind]))}`
    : "/welcome";

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user || user.is_anonymous) redirect("/sign-in");

  const { data: profile } = await supabase
    .from("profiles")
    .select(
      "first_name, last_name, signup_completed_at, is_staff, is_anonymous",
    )
    .eq("id", user.id)
    .maybeSingle();
  if (nextSignupStep(profile) !== "name") redirect(next);

  const [branding, settings] = await Promise.all([
    getBranding(),
    getAuthSettings(),
  ]);
  return (
    <OnboardingShell branding={branding} headerRight={user.email}>
      <NameStepForm
        initial={suggestNames(profile, user.user_metadata)}
        next={next}
        heading={settings.nameHeading}
        description={settings.nameDescription}
      />
    </OnboardingShell>
  );
}
