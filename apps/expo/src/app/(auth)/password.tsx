import { useState } from "react";
import { View } from "react-native";
import * as Linking from "expo-linking";
import { Redirect, useLocalSearchParams, useRouter } from "expo-router";

import {
  emailSchema,
  resendSignUpEmail,
  signInWithPassword,
  signUpWithPassword,
  useAuthConfig,
} from "@acme/app";
import { Text } from "@acme/ui-native/text";

import { AuthButton, AuthLink } from "~/components/auth/auth-button";
import { AuthField } from "~/components/auth/auth-field";
import { AuthScreen } from "~/components/auth/auth-screen";
import { authErrorText } from "~/lib/auth-error";
import {
  AUTH_START,
  authMode,
  useCheckEmail,
  useEmailCode,
} from "~/lib/auth-steps";
import { useCaptcha } from "~/lib/captcha";
import { supabase } from "~/lib/supabase";

/** The password for Log in, or a new one for Sign up. */
export default function Password() {
  const params = useLocalSearchParams<{ mode?: string; email?: string }>();
  const mode = authMode(params.mode);
  const signUp = mode === "signUp";
  const email = params.email ?? "";
  const settings = useAuthConfig();
  const m = settings.methods;
  const router = useRouter();
  const { takeToken } = useCaptcha();
  const checkEmail = useCheckEmail();
  const { send, sending, error, setError } = useEmailCode(mode);
  const [password, setPassword] = useState("");
  const [saving, setSaving] = useState(false);

  // Opened without the email step before it.
  if (!emailSchema.safeParse(email).success) {
    return <Redirect href={AUTH_START[mode]} />;
  }

  const emailRedirectTo = Linking.createURL("/auth-callback");

  async function createAccount() {
    const { session } = await signUpWithPassword(
      supabase,
      { email, password },
      { emailRedirectTo, captchaToken: await takeToken() },
    );
    // With confirmations off there's a session already: AuthGate goes on.
    if (!session) {
      await checkEmail({
        email,
        mode: "signup",
        createUser: false,
        sentAt: Date.now(),
      });
    }
  }

  async function logIn() {
    try {
      await signInWithPassword(
        supabase,
        { email, password },
        { captchaToken: await takeToken() },
      );
    } catch (e) {
      if ((e as { code?: string }).code !== "email_not_confirmed") throw e;
      // As on the website: send a fresh confirmation and finish with it.
      let sentAt = 0;
      try {
        await resendSignUpEmail(supabase, email, {
          emailRedirectTo,
          captchaToken: await takeToken(),
        });
        sentAt = Date.now();
      } catch {
        /* rate-limited: the code screen can re-send */
      }
      await checkEmail({ email, mode: "signup", createUser: false, sentAt });
    }
  }

  async function onContinue() {
    if (signUp && password.length < settings.minPasswordLength) {
      setError(`Use at least ${settings.minPasswordLength} characters.`);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await (signUp ? createAccount() : logIn());
    } catch (e) {
      setError(authErrorText(e, signUp ? "Sign up failed." : "Log in failed."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <AuthScreen
      back={AUTH_START[mode]}
      progress={signUp ? "email" : undefined}
      title={signUp ? "Create a password" : "Enter your password"}
      description={
        <>
          For <Text className="text-foreground font-medium">{email}</Text>.
        </>
      }
      footer={
        <>
          {(m.magicLink || m.emailOtp) && (
            <AuthLink
              title="Email me a code instead"
              disabled={saving || sending}
              onPress={() => void send(email)}
            />
          )}
          <AuthButton
            title={signUp ? "Continue" : "Log in"}
            disabled={!password || sending}
            loading={saving}
            onPress={() => void onContinue()}
          />
        </>
      }
    >
      <View className="gap-2 px-6 pt-8">
        <AuthField
          label="Password"
          showLabel={false}
          placeholder={
            signUp
              ? `At least ${settings.minPasswordLength} characters`
              : "Password"
          }
          autoFocus
          secureTextEntry
          autoCapitalize="none"
          autoComplete={signUp ? "new-password" : "current-password"}
          textContentType={signUp ? "newPassword" : "password"}
          returnKeyType="go"
          submitBehavior="submit"
          value={password}
          onChangeText={(value) => {
            setPassword(value);
            setError(null);
          }}
          onSubmitEditing={() => {
            if (password) void onContinue();
          }}
          error={error}
        />
        {!signUp && (
          <View className="items-start">
            <AuthLink
              title="Forgot your password?"
              onPress={() =>
                router.push({ pathname: "/forgot-password", params: { email } })
              }
            />
          </View>
        )}
      </View>
    </AuthScreen>
  );
}
