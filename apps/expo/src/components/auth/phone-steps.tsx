import type { Href } from "expo-router";
import type { ReactNode } from "react";
import { useState } from "react";
import { View } from "react-native";

import { phoneErrorMessage } from "@acme/app";
import {
  countryOf,
  formatPhone,
  phoneStart,
  toE164,
  typePhone,
} from "@acme/app/phone";
import { Text } from "@acme/ui-native/text";

import { authErrorText } from "~/lib/auth-error";
import { AuthButton, AuthLink } from "./auth-button";
import { AuthField, CODE_FONT, CodeField } from "./auth-field";
import { AuthScreen } from "./auth-screen";
import { ResendCode, useResendCountdown } from "./resend-code";

const errorText = (error: unknown) =>
  phoneErrorMessage(error) ?? authErrorText(error);

/** The phone's own region, for the country code to start with. */
const country = countryOf(Intl.DateTimeFormat().resolvedOptions().locale);

/**
 * A phone number, then the 6-digit code texted to it. Sign-up (your-phone) and
 * logging in by phone (phone) differ only in what they send and verify.
 */
export function PhoneSteps({
  back,
  signingUp = false,
  sendCode,
  verifyCode,
  secondary,
}: {
  back?: Href;
  /** Shows the sign-up progress bar. */
  signingUp?: boolean;
  /**
   * Text the code. `verified`: the number is already theirs, there is no code
   * to wait for, and the caller is leaving the screen.
   */
  sendCode: (phone: string) => Promise<{ verified: boolean } | void>;
  /** Check the code and leave the screen. Throws when it's wrong. */
  verifyCode: (phone: string, code: string) => Promise<void>;
  /** Above the button on the first screen, such as "Not now". */
  secondary?: ReactNode;
}) {
  const [value, setValue] = useState(() => phoneStart(country));
  /** The number a code went to; null while asking for it. */
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [sentAt, setSentAt] = useState(0);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const wait = useResendCountdown(sentAt);
  const phone = toE164(value);

  async function send(to: string) {
    setBusy(true);
    setError(null);
    try {
      const sent = await sendCode(to);
      if (sent?.verified) return;
      setSentTo(to);
      setSentAt(Date.now());
      setCode("");
    } catch (e) {
      setError(errorText(e));
    }
    setBusy(false);
  }

  async function verify(to: string, entered: string) {
    if (busy || entered.length < 6) return;
    setBusy(true);
    setError(null);
    try {
      // Stays busy: the screen is on its way out.
      await verifyCode(to, entered);
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  }

  if (sentTo) {
    return (
      <AuthScreen
        key="code"
        back={() => {
          setSentTo(null);
          setError(null);
        }}
        progress={signingUp ? "phoneCode" : undefined}
        title="Verify your phone number"
        description={
          <>
            We sent a 6-digit code to{" "}
            <Text className="text-foreground font-medium">
              {formatPhone(sentTo)}
            </Text>
            .
          </>
        }
        footer={
          <AuthButton
            title="Continue"
            loading={busy}
            disabled={code.length < 6}
            onPress={() => void verify(sentTo, code)}
          />
        }
      >
        <View className="gap-4 px-6 pt-8">
          <CodeField
            value={code}
            autoFocus
            error={error}
            onChange={(next) => {
              setCode(next);
              setError(null);
              // Typed, pasted or filled in from the text: no tap needed.
              if (next.length === 6 && next !== code) void verify(sentTo, next);
            }}
          />
          <ResendCode
            wait={wait}
            disabled={busy}
            onPress={() => void send(sentTo)}
          />
        </View>
      </AuthScreen>
    );
  }

  return (
    <AuthScreen
      key="phone"
      back={back}
      progress={signingUp ? "phone" : undefined}
      title="What’s your phone number?"
      description="We’ll text you a 6-digit code. Message and data rates may apply."
      footer={
        <>
          {secondary}
          <AuthButton
            title="Continue"
            loading={busy}
            disabled={!phone}
            onPress={() => phone && void send(phone)}
          />
        </>
      }
    >
      <View className="gap-1 px-6 pt-8">
        <AuthField
          label="Phone number"
          showLabel={false}
          autoFocus
          keyboardType="phone-pad"
          autoComplete="tel"
          textContentType="telephoneNumber"
          value={value}
          onChangeText={(text) => {
            setValue(typePhone(text, value, country));
            setError(null);
          }}
          error={error}
          className="text-[22px]"
          style={{ fontFamily: CODE_FONT, letterSpacing: 1 }}
        />
        <View className="items-start">
          <AuthLink
            title="Change country code"
            disabled={busy}
            onPress={() => {
              setValue("+");
              setError(null);
            }}
          />
        </View>
      </View>
    </AuthScreen>
  );
}
