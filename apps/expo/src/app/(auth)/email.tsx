import { useState } from "react";
import { View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";

import {
  emailSchema,
  isEmailDomainAllowed,
  primaryEmailMethod,
  ssoParamsForEmail,
  useAuthConfig,
} from "@acme/app";

import { AuthButton, AuthLink } from "~/components/auth/auth-button";
import { AuthField } from "~/components/auth/auth-field";
import { AuthScreen } from "~/components/auth/auth-screen";
import { nativeSSO } from "~/lib/auth";
import { authErrorText } from "~/lib/auth-error";
import { AUTH_START, authMode, useEmailCode } from "~/lib/auth-steps";
import { useCaptcha } from "~/lib/captcha";

/**
 * The email address, for Log in, Sign up and single sign-on. What follows is
 * the first email method staff enabled: an email with a link and a code, or a
 * password.
 */
export default function Email() {
  const params = useLocalSearchParams<{ mode?: string; sso?: string }>();
  const mode = authMode(params.mode);
  const signUp = mode === "signUp";
  const sso = params.sso === "1";
  const settings = useAuthConfig();
  const m = settings.methods;
  const router = useRouter();
  const { takeToken } = useCaptcha();
  const { send, sending, error, setError } = useEmailCode(mode);
  const [text, setText] = useState("");
  const [openingSso, setOpeningSso] = useState(false);
  const email = text.trim();
  const valid = emailSchema.safeParse(email).success;
  const byPassword = primaryEmailMethod(settings) === "password";

  function allowed(): boolean {
    if (signUp && !isEmailDomainAllowed(email, settings)) {
      setError("Sign-ups from that email domain aren’t allowed.");
      return false;
    }
    setError(null);
    return true;
  }

  function toPassword() {
    if (allowed()) {
      router.push({ pathname: "/password", params: { mode, email } });
    }
  }

  async function openSso() {
    setOpeningSso(true);
    try {
      await nativeSSO(
        ssoParamsForEmail(email, settings) ?? {
          domain: email.slice(email.lastIndexOf("@") + 1),
        },
        { captchaToken: await takeToken() },
      );
    } catch (e) {
      setError(authErrorText(e, "SSO isn’t available for that email."));
    } finally {
      setOpeningSso(false);
    }
  }

  function onContinue() {
    if (!valid) return;
    if (sso) {
      if (allowed()) void openSso();
    } else if (byPassword) toPassword();
    else if (allowed()) void send(email);
  }

  return (
    <AuthScreen
      back={AUTH_START[mode]}
      progress={signUp && !sso ? "email" : undefined}
      title={sso ? "What’s your work email?" : "What’s your email address?"}
      description={
        sso
          ? "We’ll take you to your company’s sign-in page."
          : byPassword
            ? undefined
            : m.magicLink
              ? "We’ll email you a link and a 6-digit code. Either one signs you in."
              : "We’ll email you a 6-digit code."
      }
      footer={
        <>
          {!sso && m.password && !byPassword && (
            <AuthLink
              title="Use a password instead"
              disabled={!valid || sending}
              onPress={toPassword}
            />
          )}
          <AuthButton
            title="Continue"
            disabled={!valid}
            loading={sending || openingSso}
            onPress={onContinue}
          />
        </>
      }
    >
      <View className="px-6 pt-8">
        <AuthField
          label="Email"
          showLabel={false}
          placeholder="you@company.com"
          autoFocus
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="email"
          keyboardType="email-address"
          returnKeyType="next"
          submitBehavior="submit"
          value={text}
          onChangeText={(value) => {
            setText(value);
            setError(null);
          }}
          onSubmitEditing={onContinue}
          error={error}
        />
      </View>
    </AuthScreen>
  );
}
