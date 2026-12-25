import { useEffect } from "react";
import { usePathname, useRouter } from "expo-router";

import { NATIVE_NAME_PATH, nextSignupStep, useProfile } from "@acme/app";

import { setReturnTo } from "./pending-auth";

/**
 * Someone who closed the app halfway through sign-up resumes at the step they
 * left. The same rule as the website (nextSignupStep in @acme/app).
 */
export function useSignupGate(): void {
  const { data: profile } = useProfile();
  const pathname = usePathname();
  const router = useRouter();
  const step = nextSignupStep(profile);

  useEffect(() => {
    // A reset link's new password comes first.
    if (
      !step ||
      pathname === NATIVE_NAME_PATH ||
      pathname === "/reset-password"
    )
      return;
    void (async () => {
      if (pathname !== "/") await setReturnTo(pathname);
      router.replace(NATIVE_NAME_PATH);
    })();
  }, [step, pathname, router]);
}
