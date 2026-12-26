import { useEffect, useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { Redirect, useLocalSearchParams, useRouter } from "expo-router";

import { OAUTH_FAILURE_TEXT, readOAuthCallback } from "@acme/app";
import { Text } from "@acme/ui-native/text";

import { AuthButton } from "~/components/auth/auth-button";
import { AuthScreen } from "~/components/auth/auth-screen";
import { exchangeCode } from "~/lib/auth";

/**
 * Deep-link landing for Supabase auth emails (dreamstarter://auth-callback?code=…):
 * sign-up confirmation, magic link, and password recovery all redirect here (see
 * the emailRedirectTo args across (auth) screens). Exchanges the PKCE code for a
 * session; the AuthGate in _layout.tsx then routes into the (app) group.
 *
 * Lives in the (auth) group so an unauthenticated user isn't bounced to /sign-in
 * mid-exchange (route groups don't affect the /auth-callback URL).
 */
export default function AuthCallback() {
  const router = useRouter();
  const params = useLocalSearchParams<Record<string, string>>();
  const back = readOAuthCallback(new URLSearchParams(params));
  const code = back.kind === "code" ? back.code : null;
  const [exchangeError, setExchangeError] = useState<string | null>(null);

  useEffect(() => {
    if (!code) return;
    // On success the session lands in storage and AuthGate redirects to "/".
    exchangeCode(code).catch((e: unknown) => {
      setExchangeError(
        e instanceof Error ? e.message : "This link didn’t work.",
      );
    });
  }, [code]);

  // The person closed a provider's page (on Android its redirect lands here).
  if (back.kind === "cancelled") return <Redirect href="/sign-in" />;

  // Without a code there is no exchange: derive that error instead of setting
  // state in the effect. A bare failure is most often an old email link.
  const error =
    back.kind === "code"
      ? exchangeError
      : back.kind === "failed"
        ? "This link is invalid or has expired."
        : OAUTH_FAILURE_TEXT[back.kind];

  if (error) {
    return (
      <AuthScreen
        title={
          back.kind === "code" || back.kind === "failed"
            ? "Sign-in link didn’t work"
            : "Sign-in didn’t work"
        }
        description={error}
        footer={
          <AuthButton
            title="Back to log in"
            onPress={() => router.replace("/sign-in")}
          />
        }
      />
    );
  }

  return (
    <View className="bg-background flex-1 items-center justify-center gap-4 p-6">
      <ActivityIndicator />
      <Text className="text-muted-foreground">Signing you in…</Text>
    </View>
  );
}
