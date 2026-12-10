import Link from "next/link";

import type { Branding } from "~/lib/payload";
import {
  OnboardingShell,
  StepHeading,
} from "~/components/onboarding/onboarding-shell";
import { Button } from "~/components/ui/button";

/**
 * /invite/{token} for an invite sent from /admin → Users (a site invite, not
 * a workspace): who it's for and the role it gives. Continue signs the
 * invitee in (/invite/{token}/continue) and /accept-invite sets a password.
 */
export function SiteInviteLanding({
  branding,
  roleName,
  invitedEmail,
  continueHref,
}: {
  branding: Branding;
  roleName: string;
  invitedEmail: string;
  continueHref: string;
}) {
  return (
    <OnboardingShell branding={branding}>
      <div className="flex flex-1 flex-col gap-6">
        <StepHeading
          title={`Join ${branding.appName}`}
          description={`You’ve been invited as ${roleName}. Continue to set your password.`}
        />
        <div className="bg-muted/50 rounded-lg border px-4 py-3">
          <p className="text-muted-foreground text-xs">Invite sent to</p>
          <p className="font-medium">{invitedEmail}</p>
        </div>
        <div className="mt-auto flex flex-col gap-3 min-[760px]:mt-0">
          {/* A form post, not a link: signing the invitee in is a side
              effect, and a GET can be repeated by prefetch, a reload or a
              mail scanner (each mint would void the one before). */}
          <form method="post" action={continueHref}>
            <Button type="submit" size="lg" className="w-full">
              Continue as {invitedEmail}
            </Button>
          </form>
          <p className="text-muted-foreground text-center text-sm">
            Already set a password?{" "}
            <Link
              href="/sign-in"
              className="text-primary underline underline-offset-4"
            >
              Sign in
            </Link>
          </p>
        </div>
      </div>
    </OnboardingShell>
  );
}
