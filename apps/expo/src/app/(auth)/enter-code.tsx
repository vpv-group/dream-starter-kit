import { useEffect, useState } from "react";
import { ActivityIndicator, Alert, View } from "react-native";
import * as Linking from "expo-linking";
import { Link } from "expo-router";

import {
  emailSchema,
  resendSignUpEmail,
  signInWithOtp,
  verifyEmailLoginCode,
  verifySignUpCode,
} from "@acme/app";
import { Button } from "@acme/ui-native/button";
import { Input } from "@acme/ui-native/input";
import { Text } from "@acme/ui-native/text";

import type { PendingEmail } from "~/lib/pending-auth";
import { useCaptcha } from "~/lib/captcha";
import { clientEnv } from "~/lib/env";
import { getPendingEmail, setPendingEmail } from "~/lib/pending-auth";
import { supabase } from "~/lib/supabase";

/** Supabase's default gap between two emails to one address. */
const RESEND_AFTER_MS = 60_000;

const msg = (e: unknown) =>
  e instanceof Error ? e.message : "Something went wrong";

/** Seconds until another email may be asked for, ticking down to 0. */
function useResendCountdown(sentAt: number): number {
  const [now, setNow] = useState(() => Date.now());
  const left = Math.ceil((sentAt + RESEND_AFTER_MS - now) / 1000);
  const waiting = left > 0;
  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [waiting, sentAt]);
  return Math.max(0, Math.min(left, RESEND_AFTER_MS / 1000));
}

/**
 * "Check your email": the sign-in email carries a link and a 6-digit code, and
 * either one finishes here (the link through confirm-email.tsx).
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
  const wait = useResendCountdown(sentAt);

  const mode = initial?.mode ?? "otp";
  const linkOpensApp = Boolean(clientEnv.APP_LINK_HOSTS);
  const validEmail = emailSchema.safeParse(email.trim()).success;

  async function onVerify() {
    setVerifying(true);
    try {
      const verify =
        mode === "signup" ? verifySignUpCode : verifyEmailLoginCode;
      await verify(supabase, email.trim(), code.trim());
      // Session established — AuthGate routes into the app.
    } catch (e) {
      Alert.alert("That code didn’t work", msg(e));
      setVerifying(false);
    }
  }

  async function onResend() {
    setSending(true);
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
      Alert.alert("Could not send the email", msg(e));
    } finally {
      setSending(false);
    }
  }

  return (
    <View className="bg-background flex-1 justify-center gap-4 p-6">
      <Text className="text-3xl font-bold">
        {initial ? "Check your email" : "Enter your code"}
      </Text>
      {initial ? (
        <Text className="text-muted-foreground">
          {linkOpensApp
            ? "Tap the link in the email on this phone, or type its 6-digit code here. We sent it to "
            : "Type the 6-digit code from the email we sent to "}
          <Text className="text-foreground font-medium">{email}</Text>.
        </Text>
      ) : (
        <>
          <Text className="text-muted-foreground">
            Type the 6-digit code from your sign-in email, and the address it
            was sent to.
          </Text>
          <Input
            placeholder="Email"
            autoCapitalize="none"
            autoComplete="email"
            keyboardType="email-address"
            value={email}
            onChangeText={setEmail}
          />
        </>
      )}
      <Input
        placeholder="6-digit code"
        accessibilityLabel="6-digit code"
        keyboardType="number-pad"
        autoComplete="one-time-code"
        textContentType="oneTimeCode"
        maxLength={6}
        className="text-center"
        value={code}
        onChangeText={setCode}
      />
      <Button
        title="Continue"
        loading={verifying}
        disabled={verifying || !validEmail || code.trim().length < 6}
        onPress={() => void onVerify()}
      />
      <Button
        title={wait > 0 ? `Send a new email in ${wait}s` : "Send a new email"}
        variant="ghost"
        disabled={sending || wait > 0 || !validEmail}
        onPress={() => void onResend()}
      />
      <Link href="/sign-in" replace className="text-center">
        <Text className="text-primary text-center">Use a different method</Text>
      </Link>
    </View>
  );
}
