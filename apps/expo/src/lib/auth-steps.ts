import { useState } from "react";
import * as Linking from "expo-linking";
import { useRouter } from "expo-router";

import { signInWithOtp } from "@acme/app";

import type { PendingEmail } from "./pending-auth";
import { authErrorText } from "./auth-error";
import { useCaptcha } from "./captcha";
import { setPendingEmail } from "./pending-auth";
import { supabase } from "./supabase";

/** Log in and Sign up share their screens; this says which one is running. */
export type AuthMode = "signIn" | "signUp";

export const authMode = (v: unknown): AuthMode =>
  v === "signUp" ? "signUp" : "signIn";

/** Where each mode starts, for a screen opened with nothing behind it. */
export const AUTH_START = { signIn: "/sign-in", signUp: "/sign-up" } as const;

/** Remember the email that just went out and show the code screen. */
export function useCheckEmail() {
  const router = useRouter();
  return async (pending: PendingEmail) => {
    await setPendingEmail(pending);
    router.push("/enter-code");
  };
}

/** Send the email that carries a link and a code, then wait for either. */
export function useEmailCode(mode: AuthMode) {
  const { takeToken } = useCaptcha();
  const checkEmail = useCheckEmail();
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send(email: string) {
    // Only the sign-up screens may create an account.
    const createUser = mode === "signUp";
    setSending(true);
    setError(null);
    try {
      await signInWithOtp(supabase, email, {
        emailRedirectTo: Linking.createURL("/auth-callback"),
        shouldCreateUser: createUser,
        captchaToken: await takeToken(),
      });
      await checkEmail({ email, mode: "otp", createUser, sentAt: Date.now() });
    } catch (e) {
      setError(authErrorText(e, "Could not send the email."));
    } finally {
      setSending(false);
    }
  }

  return { send, sending, error, setError };
}
