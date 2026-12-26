import { useState } from "react";
import { View } from "react-native";
import * as Linking from "expo-linking";
import { useLocalSearchParams, useRouter } from "expo-router";

import { emailSchema, resetPasswordForEmail, useAuthConfig } from "@acme/app";
import { Text } from "@acme/ui-native/text";

import { AuthButton } from "~/components/auth/auth-button";
import { AuthField } from "~/components/auth/auth-field";
import { AuthScreen } from "~/components/auth/auth-screen";
import { authErrorText } from "~/lib/auth-error";
import { AUTH_START } from "~/lib/auth-steps";
import { useCaptcha } from "~/lib/captcha";
import { supabase } from "~/lib/supabase";

export default function ForgotPassword() {
  const params = useLocalSearchParams<{ email?: string }>();
  const settings = useAuthConfig();
  const router = useRouter();
  const { takeToken } = useCaptcha();
  const [text, setText] = useState(params.email ?? "");
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const email = text.trim();
  const valid = emailSchema.safeParse(email).success;

  async function onSend() {
    setSending(true);
    setError(null);
    try {
      await resetPasswordForEmail(
        supabase,
        email,
        Linking.createURL("/auth-callback"),
        { captchaToken: await takeToken() },
      );
      setSent(true);
    } catch (e) {
      setError(authErrorText(e, "Could not send the email."));
    } finally {
      setSending(false);
    }
  }

  const backToLogIn = (
    <AuthButton
      title="Back to log in"
      onPress={() => router.replace(AUTH_START.signIn)}
    />
  );

  // Password reset only applies when password sign-in is enabled.
  if (!settings.methods.password) {
    return (
      <AuthScreen
        back={AUTH_START.signIn}
        title="Password sign-in is off"
        description="This app doesn’t use passwords. Go back to log in another way."
        footer={backToLogIn}
      />
    );
  }

  if (sent) {
    return (
      <AuthScreen
        back={AUTH_START.signIn}
        title="Check your email"
        description={
          <>
            If there’s an account for{" "}
            <Text className="text-foreground font-medium">{email}</Text>, we
            sent it a link to set a new password.
          </>
        }
        footer={backToLogIn}
      />
    );
  }

  return (
    <AuthScreen
      back={AUTH_START.signIn}
      title="Reset your password"
      description="We’ll email you a link to set a new one."
      footer={
        <AuthButton
          title="Send reset link"
          disabled={!valid}
          loading={sending}
          onPress={() => void onSend()}
        />
      }
    >
      <View className="px-6 pt-8">
        <AuthField
          label="Email"
          showLabel={false}
          placeholder="you@company.com"
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="email"
          keyboardType="email-address"
          value={text}
          onChangeText={(value) => {
            setText(value);
            setError(null);
          }}
          error={error}
        />
      </View>
    </AuthScreen>
  );
}
