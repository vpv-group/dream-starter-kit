import { Redirect } from "expo-router";

import {
  signInWithPhone,
  useAuthConfig,
  verifyPhoneLoginCode,
} from "@acme/app";

import { PhoneSteps } from "~/components/auth/phone-steps";
import { AUTH_START } from "~/lib/auth-steps";
import { useCaptcha } from "~/lib/captcha";
import { supabase } from "~/lib/supabase";

/**
 * Log in with a texted code, for people who verified their number. Sign-up
 * always starts with an email.
 */
export default function PhoneLogin() {
  const { takeToken } = useCaptcha();
  const { phoneSignup } = useAuthConfig();
  if (phoneSignup === "off") return <Redirect href={AUTH_START.signIn} />;

  return (
    <PhoneSteps
      back={AUTH_START.signIn}
      sendCode={async (phone) =>
        signInWithPhone(supabase, phone, { captchaToken: await takeToken() })
      }
      // Session established: AuthGate goes on into the app.
      verifyCode={(phone, code) => verifyPhoneLoginCode(supabase, phone, code)}
    />
  );
}
