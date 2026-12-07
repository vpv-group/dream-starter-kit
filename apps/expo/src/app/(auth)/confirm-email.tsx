import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { Link, useLocalSearchParams } from "expo-router";

import { emailLinkType, verifyEmailLink } from "@acme/app";
import { Text } from "@acme/ui-native/text";

import { supabase } from "~/lib/supabase";

/**
 * Where an auth email's link lands when it opens the app instead of the
 * website: https://<site>/confirm-email?token_hash=…&type=… (iOS Universal
 * Links / Android App Links, docs/AUTH.md → Email links open the app). Same
 * link and same check as the web page: the one-time token is verified with
 * verifyOtp (no CAPTCHA, no PKCE verifier), then the AuthGate in _layout.tsx
 * routes into the app.
 *
 * Lives in the (auth) group so a signed-out person isn't bounced to /sign-in
 * before the token is checked.
 */
type Status = "verifying" | "email-change-pending" | "error";

export default function ConfirmEmail() {
  const { token_hash: tokenHash, type } = useLocalSearchParams<{
    token_hash?: string;
    type?: string;
  }>();
  const linkType = emailLinkType(type);
  const usable = Boolean(tokenHash && linkType);
  const [status, setStatus] = useState<Status>("verifying");
  const [message, setMessage] = useState<string | null>(null);
  // A token works once: never verify the same link twice (re-renders, or the
  // deep link arriving again while the app is open).
  const verified = useRef<string | null>(null);

  useEffect(() => {
    if (!tokenHash || !linkType || verified.current === tokenHash) return;
    verified.current = tokenHash;
    verifyEmailLink(supabase, tokenHash, linkType)
      .then(({ signedIn }) => {
        // Signed in: AuthGate leaves the (auth) group on its own.
        if (!signedIn) setStatus("email-change-pending");
      })
      .catch((e: unknown) => {
        setMessage(e instanceof Error ? e.message : null);
        setStatus("error");
      });
  }, [tokenHash, linkType]);

  if (status === "email-change-pending") {
    return (
      <View className="bg-background flex-1 items-center justify-center gap-4 p-6">
        <Text className="text-xl font-bold">Almost done</Text>
        <Text className="text-muted-foreground text-center">
          This address is confirmed. Open the link we sent to your other address
          to finish changing your email.
        </Text>
      </View>
    );
  }

  if (!usable || status === "error") {
    return (
      <View className="bg-background flex-1 items-center justify-center gap-4 p-6">
        <Text className="text-xl font-bold">This link didn’t work</Text>
        <Text className="text-muted-foreground text-center">
          {message ??
            "It may have expired or been used already. Request a new email and try again."}
        </Text>
        <Link href="/sign-in">
          <Text className="text-primary">Back to sign in</Text>
        </Link>
      </View>
    );
  }

  return (
    <View className="bg-background flex-1 items-center justify-center gap-4 p-6">
      <ActivityIndicator />
      <Text className="text-muted-foreground">Signing you in…</Text>
    </View>
  );
}
