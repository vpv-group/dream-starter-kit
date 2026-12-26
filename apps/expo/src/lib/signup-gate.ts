import { useEffect } from "react";
import { usePathname, useRouter } from "expo-router";

import {
  NATIVE_STEP_PATHS,
  nextSignupStep,
  useAuthConfig,
  useAuthConfigReady,
  useProfile,
} from "@acme/app";

import { setReturnTo } from "./pending-auth";

/** Each of these goes on to the next step by itself. */
const STEP_SCREENS = Object.values(NATIVE_STEP_PATHS);

/**
 * Someone who closed the app halfway through sign-up resumes at the step they
 * left. The same rule as the website (nextSignupStep in @acme/app).
 */
export function useSignupGate(): void {
  const { data: profile } = useProfile();
  const pathname = usePathname();
  const router = useRouter();
  const settings = useAuthConfig();
  // Before the settings arrive the phone step looks off.
  const ready = useAuthConfigReady();
  const step = ready ? nextSignupStep(profile, settings) : null;

  useEffect(() => {
    // A reset link's new password comes first.
    if (
      !step ||
      STEP_SCREENS.includes(pathname) ||
      pathname === "/reset-password"
    )
      return;
    void (async () => {
      if (pathname !== "/") await setReturnTo(pathname);
      router.replace(NATIVE_STEP_PATHS[step]);
    })();
  }, [step, pathname, router]);
}
