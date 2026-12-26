import { useEffect, useState } from "react";
import { ActivityIndicator, View } from "react-native";
import * as Linking from "expo-linking";

import {
  emailSchema,
  resendSignUpEmail,
  signInWithOtp,
  verifyEmailLoginCode,
  verifySignUpCode,
} from "@acme/app";
import { Text } from "@acme/ui-native/text";

import type { PendingEmail } from "~/lib/pending-auth";
import { AuthButton } from "~/components/auth/auth-button";
import { AuthField, CodeField } from "~/components/auth/auth-field";
import { AuthScreen } from "~/components/auth/auth-screen";
import { ResendCode, useResendCountdown } from "~/components/auth/resend-code";
import { authErrorText } from "~/lib/auth-error";
import { AUTH_START } from "~/lib/auth-steps";
import { useCaptcha } from "~/lib/captcha";
import { clientEnv } from "~/lib/env";
import { getPendingEmail, setPendingEmail } from "~/lib/pending-auth";
import { supabase } from "~/lib/supabase";

/**
 * "Verify your email address": the sign-in email carries a link and a 6-digit
 * code, and either one finishes here (the link through confirm-email.tsx).
 *
 * Also where the website's "Open the app" button on iPhone leads
 * (<scheme>://enter-code, @acme/app openAppOffer), so it works without knowing
 * the address: then it asks for it.
 */
export default function EnterCode() {
  // undefined = still reading what the sign-in screen stored.
  const [pending, setPending] = useState<PendingEmail | null>();

  useEffect(() => {
    void getPendingEmail().then(setPending);
  }, []);

  if (pending === undefined) {
    return (
      <View className="bg-background flex-1 items-center justify-center">
        <ActivityIndicator />
      </View>
    );
  }
  return <EnterCodeForm initial={pending} />;
}

function EnterCodeForm({ initial }: { initial: PendingEmail | null }) {
  const { takeToken } = useCaptcha();
  const [email, setEmail] = useState(initial?.email ?? "");
  const [code, setCode] = useState("");
  const [sentAt, setSentAt] = useState(initial?.sentAt ?? 0);
  const [verifying, setVerifying] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const wait = useResendCountdown(sentAt);

  const mode = initial?.mode ?? "otp";
  const signingUp = Boolean(initial?.createUser) || mode === "signup";
  const linkOpensApp = Boolean(clientEnv.APP_LINK_HOSTS);
  const validEmail = emailSchema.safeParse(email.trim()).success;

  async function onVerify(entered: string) {
    if (verifying || !validEmail || entered.length < 6) return;
    setVerifying(true);
    setError(null);
    try {
      const verify =
        mode === "signup" ? verifySignUpCode : verifyEmailLoginCode;
      await verify(supabase, email.trim(), entered);
      // Session established: AuthGate goes on into the app.
    } catch (e) {
      setError(authErrorText(e));
      setVerifying(false);
    }
  }

  async function onResend() {
    setSending(true);
    setError(null);
    try {
      const opts = {
        emailRedirectTo: Linking.createURL("/auth-callback"),
        captchaToken: await takeToken(),
      };
      const createUser = initial?.createUser ?? false;
      if (mode === "signup") {
        await resendSignUpEmail(supabase, email.trim(), opts);
      } else {
        await signInWithOtp(supabase, email.trim(), {
          ...opts,
          shouldCreateUser: createUser,
        });
      }
      const now = Date.now();
      setSentAt(now);
      setCode("");
      await setPendingEmail({
        email: email.trim(),
        mode,
        createUser,
        sentAt: now,
      });
    } catch (e) {
      setError(authErrorText(e, "Could not send the email."));
    } finally {
      setSending(false);
    }
  }

  return (
    <AuthScreen
      back={AUTH_START.signIn}
      progress={signingUp ? "code" : undefined}
      title={initial ? "Verify your email address" : "Enter your code"}
      description={
        initial ? (
          <>
            We sent a 6-digit code to{" "}
            <Text className="text-foreground font-medium">{email}</Text>.
            {linkOpensApp &&
              " You can also tap the link in the email on this phone."}
          </>
        ) : (
          "Type the 6-digit code from your sign-in email, and the address it was sent to."
        )
      }
      footer={
        <AuthButton
          title="Continue"
          loading={verifying}
          disabled={!validEmail || code.length < 6}
          onPress={() => void onVerify(code)}
        />
      }
    >
      <View className="gap-4 px-6 pt-8">
        {!initial && (
          <AuthField
            label="Email"
            placeholder="you@company.com"
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="email"
            keyboardType="email-address"
            value={email}
            onChangeText={setEmail}
          />
        )}
        <CodeField
          value={code}
          autoFocus={Boolean(initial)}
          error={error}
          onChange={(value) => {
            setCode(value);
            setError(null);
            // Typed, pasted or filled in by the phone: no tap needed.
            if (value.length === 6 && value !== code) void onVerify(value);
          }}
        />
        <ResendCode
          wait={wait}
          disabled={!validEmail || sending}
          onPress={() => void onResend()}
        />
      </View>
    </AuthScreen>
  );
}
