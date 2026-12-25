import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { Link, useLocalSearchParams, useRouter } from "expo-router";
import * as WebBrowser from "expo-web-browser";

import {
  emailLinkType,
  planEmailLink,
  stayOnWebUrl,
  verifyEmailLink,
} from "@acme/app";
import { Button } from "@acme/ui-native/button";
import { Text } from "@acme/ui-native/text";

import { hasScreen } from "~/lib/app-screens";
import { useEnterApp } from "~/lib/enter-app";
import { clientEnv } from "~/lib/env";
import { supabase } from "~/lib/supabase";

/**
 * Where an auth email's link lands when it opens the app instead of the
 * website: https://<site>/confirm-email?token_hash=…&type=… (iOS Universal
 * Links / Android App Links, docs/AUTH.md → Email links open the app). Same
 * link and same check as the web page: the one-time token is verified with
 * verifyOtp (no CAPTCHA, no PKCE verifier).
 *
 * `planEmailLink` decides where it leads. A link for something only the
 * website can finish (connecting an MCP client, a checkout) is opened there,
 * token unused.
 *
 * Lives in the (auth) group so a signed-out person isn't bounced to /sign-in
 * before the token is checked. The AuthGate leaves this screen alone when
 * someone is already signed in: email changes and password resets are often
 * opened that way.
 */
type Status = "verifying" | "email-change-pending" | "on-website" | "error";

export default function ConfirmEmail() {
  const params = useLocalSearchParams<{
    token_hash?: string;
    type?: string;
    redirect_to?: string;
    next?: string;
  }>();
  const { token_hash: tokenHash, type, redirect_to: redirectTo, next } = params;
  const linkType = emailLinkType(type);
  const usable = Boolean(tokenHash && linkType);
  const router = useRouter();
  const enterApp = useEnterApp();
  const [status, setStatus] = useState<Status>("verifying");
  // A token works once: never verify the same link twice (re-renders, or the
  // deep link arriving again while the app is open).
  const handled = useRef<string | null>(null);

  useEffect(() => {
    if (!tokenHash || !linkType || handled.current === tokenHash) return;
    handled.current = tokenHash;

    const query = new URLSearchParams({
      token_hash: tokenHash,
      type: linkType,
    });
    if (redirectTo) query.set("redirect_to", redirectTo);
    if (next) query.set("next", next);

    async function run(token: string, kind: NonNullable<typeof linkType>) {
      setStatus("verifying");
      const plan = planEmailLink({
        type: kind,
        query,
        siteUrl: clientEnv.APP_URL,
        hasScreen,
      });
      try {
        if (plan.kind === "web") {
          const link = new URL("/confirm-email", clientEnv.APP_URL);
          link.search = query.toString();
          setStatus("on-website");
          await WebBrowser.openBrowserAsync(stayOnWebUrl(link.toString()));
          return;
        }
        const { signedIn } = await verifyEmailLink(supabase, token, kind);
        if (signedIn) await enterApp(plan.path);
        else setStatus("email-change-pending");
      } catch {
        setStatus("error");
      }
    }
    void run(tokenHash, linkType);
  }, [tokenHash, linkType, redirectTo, next, enterApp]);

  if (status === "email-change-pending" || status === "on-website") {
    return (
      <View className="bg-background flex-1 justify-center gap-4 p-6">
        <Text className="text-center text-xl font-bold">
          {status === "on-website" ? "Continue on the website" : "Almost done"}
        </Text>
        <Text className="text-muted-foreground text-center">
          {status === "on-website"
            ? "This link leads to a page the app doesn’t have, so we opened it on the website."
            : "This address is confirmed. Open the link we sent to your other address to finish changing your email."}
        </Text>
        <Button
          title="Go to the app"
          variant="outline"
          onPress={() => router.replace("/")}
        />
      </View>
    );
  }

  if (!usable || status === "error") {
    return (
      <View className="bg-background flex-1 justify-center gap-4 p-6">
        <Text className="text-center text-xl font-bold">
          This link didn’t work
        </Text>
        <Text className="text-muted-foreground text-center">
          It may have expired or been used already. Request a new email and try
          again.
        </Text>
        <Link href="/sign-in" className="text-center">
          <Text className="text-primary text-center">Back to sign in</Text>
        </Link>
      </View>
    );
  }

  return (
    <View className="bg-background flex-1 items-center justify-center gap-4 p-6">
      <ActivityIndicator />
      <Text className="text-muted-foreground">Checking your link…</Text>
    </View>
  );
}
