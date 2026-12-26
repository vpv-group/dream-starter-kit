import { useState } from "react";
import { Alert, Image, Pressable, View } from "react-native";
import { Redirect, useRouter } from "expo-router";
import { SymbolView } from "expo-symbols";
import * as WebBrowser from "expo-web-browser";

import type { ChooserEntry } from "@acme/app";
import { chooserEntries, useAuthConfig } from "@acme/app";
import { Text } from "@acme/ui-native/text";

import type { AuthMode } from "~/lib/auth-steps";
import { nativeOAuth } from "~/lib/auth";
import { authErrorText } from "~/lib/auth-error";
import { AUTH_START } from "~/lib/auth-steps";
import { appName, useBrandColors } from "~/lib/brand";
import { clientEnv } from "~/lib/env";
import { AuthButton, AuthLink } from "./auth-button";
import { AuthScreen } from "./auth-screen";

/** The app icon doubles as the brand mark; swap it when you rebrand. */
const APP_ICON =
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  require("../../../assets/icon.png") as number;

const openSitePage = (path: string) =>
  void WebBrowser.openBrowserAsync(new URL(path, clientEnv.APP_URL).toString());

/**
 * Choose how to continue: Log in and Sign up are the same screen. The buttons
 * and their order come from /admin → Authentication → Methods, as on the
 * website. Apple, Google and Facebook keep their own colors; the email and SSO buttons
 * are filled when staff put them first.
 */
export function MethodScreen({ mode }: { mode: AuthMode }) {
  const settings = useAuthConfig();
  const router = useRouter();
  const [busy, setBusy] = useState<ChooserEntry | null>(null);
  const [acceptTerms, setAcceptTerms] = useState(false);
  const signUp = mode === "signUp";
  const entries = chooserEntries(settings);
  const askTerms = signUp && settings.requireTermsAcceptance;

  if (signUp && !settings.allowSignups) return <Redirect href="/sign-in" />;

  async function choose(entry: ChooserEntry) {
    if (askTerms && !acceptTerms) {
      Alert.alert("Please accept the terms to continue");
      return;
    }
    if (entry === "email" || entry === "sso") {
      router.push({
        pathname: "/email",
        params: { mode, ...(entry === "sso" && { sso: "1" }) },
      });
      return;
    }
    setBusy(entry);
    try {
      await nativeOAuth(entry);
    } catch (e) {
      Alert.alert(
        signUp ? "Sign up failed" : "Log in failed",
        authErrorText(e),
      );
    } finally {
      setBusy(null);
    }
  }

  const button = (entry: ChooserEntry, first: boolean) => {
    const own = entry !== "email" && entry !== "sso";
    return (
      <AuthButton
        key={entry}
        title={
          {
            email: "Continue with email",
            google: "Continue with Google",
            apple: "Continue with Apple",
            facebook: "Continue with Facebook",
            sso: settings.ssoButtonLabel,
          }[entry]
        }
        variant={own ? entry : first ? "primary" : "outline"}
        mail={entry === "email"}
        loading={busy === entry}
        disabled={busy !== null}
        onPress={() => void choose(entry)}
      />
    );
  };

  return (
    <AuthScreen
      back="/welcome"
      backIcon="close"
      footer={
        <>
          {entries.length === 0 ? (
            <Text className="text-muted-foreground text-center">
              Sign-in is currently unavailable. Please check back later.
            </Text>
          ) : (
            entries.map((entry, i) => button(entry, i === 0))
          )}
          {!signUp && settings.phoneSignup !== "off" && (
            <AuthButton
              title="Continue with phone"
              variant="outline"
              disabled={busy !== null}
              onPress={() => router.push("/phone")}
            />
          )}
          {askTerms ? (
            <TermsCheckbox
              checked={acceptTerms}
              onChange={setAcceptTerms}
              terms={settings.termsUrl}
              privacy={settings.privacyUrl}
            />
          ) : (
            <Text className="text-muted-foreground pt-2 text-center text-xs leading-4">
              By continuing, you agree to the{" "}
              <LegalLinks
                terms={settings.termsUrl}
                privacy={settings.privacyUrl}
              />
              .
            </Text>
          )}
          {signUp ? (
            <AuthLink
              title="Already have an account? Log in"
              onPress={() => router.replace(AUTH_START.signIn)}
            />
          ) : (
            settings.allowSignups && (
              <AuthLink
                title="New here? Sign up"
                onPress={() => router.push(AUTH_START.signUp)}
              />
            )
          )}
        </>
      }
    >
      <View className="flex-1 items-center gap-5 px-6 pt-8 pb-6">
        <View className="shadow-brand/30 rounded-2xl shadow-2xl">
          <Image
            source={APP_ICON}
            style={{ width: 64, height: 64, borderRadius: 14 }}
            accessibilityIgnoresInvertColors
          />
        </View>
        <Text
          accessibilityRole="header"
          className="text-center text-[28px] leading-[34px] font-semibold"
        >
          {signUp
            ? (settings.signUpHeading ?? `Sign up for ${appName}`)
            : (settings.signInHeading ?? "Welcome back")}
        </Text>
        <Text className="text-muted-foreground text-center text-[17px] leading-[26px]">
          {settings.subtitle ??
            (signUp
              ? "Pick how you’d like to continue. We’ll use this to sign you in next time, too."
              : "Pick how you signed up.")}
        </Text>
      </View>
    </AuthScreen>
  );
}

function LegalLinks({ terms, privacy }: { terms: string; privacy: string }) {
  const link = (title: string, path: string) => (
    <Text
      accessibilityRole="link"
      className="text-foreground underline"
      onPress={() => openSitePage(path)}
    >
      {title}
    </Text>
  );
  return (
    <>
      {link("Terms of Service", terms)} and {link("Privacy Policy", privacy)}
    </>
  );
}

function TermsCheckbox({
  checked,
  onChange,
  terms,
  privacy,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  terms: string;
  privacy: string;
}) {
  const colors = useBrandColors();
  return (
    <View className="flex-row items-center gap-3 pt-2">
      <Pressable
        accessibilityRole="checkbox"
        accessibilityLabel="I agree to the Terms of Service and Privacy Policy"
        accessibilityState={{ checked }}
        hitSlop={12}
        onPress={() => onChange(!checked)}
        className={`h-6 w-6 items-center justify-center rounded-md border ${checked ? "border-primary bg-primary" : "border-input"}`}
      >
        {checked && (
          <SymbolView
            name={{ ios: "checkmark", android: "check" }}
            tintColor={colors.primaryForeground}
            size={16}
          />
        )}
      </Pressable>
      <Text className="text-muted-foreground flex-1 text-sm">
        I agree to the <LegalLinks terms={terms} privacy={privacy} />
      </Text>
    </View>
  );
}
