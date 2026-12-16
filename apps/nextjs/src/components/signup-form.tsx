import type { AuthSettings } from "@acme/app";

import { AuthFlow } from "~/components/auth/auth-flow";

export function SignupForm({
  settings,
  appName,
  lockedEmail,
  joinWorkspaceName,
  prefillEmail,
}: {
  settings: AuthSettings;
  appName: string;
  /** Workspace invite (JoinSignIn): see AuthFlow. */
  lockedEmail?: string;
  joinWorkspaceName?: string;
  /** `/sign-up?email=` without an invite: an editable suggestion. */
  prefillEmail?: string;
}) {
  return (
    <AuthFlow
      mode="signUp"
      settings={settings}
      appName={appName}
      lockedEmail={lockedEmail}
      joinWorkspaceName={joinWorkspaceName}
      prefillEmail={prefillEmail}
    />
  );
}
