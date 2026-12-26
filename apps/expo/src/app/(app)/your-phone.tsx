import { useState } from "react";
import { Alert } from "react-native";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";

import { sendPhoneCode, signOut, useAuthConfig, useSavePhone } from "@acme/app";

import { AuthLink } from "~/components/auth/auth-button";
import { PhoneSteps } from "~/components/auth/phone-steps";
import { useEnterApp } from "~/lib/enter-app";
import { supabase } from "~/lib/supabase";

/**
 * The phone step after sign-up (the website's /welcome/phone), while staff
 * have it on in /admin → Authentication → Sign-Up. `?from=profile` verifies a
 * number later, from the profile screen.
 */
export default function YourPhone() {
  const fromProfile =
    useLocalSearchParams<{ from?: string }>().from === "profile";
  const { phoneSignup } = useAuthConfig();
  const savePhone = useSavePhone();
  const enterApp = useEnterApp();
  const router = useRouter();
  const [leaving, setLeaving] = useState(false);

  async function done() {
    if (!fromProfile) await enterApp();
    else if (router.canGoBack()) router.back();
    else router.replace("/profile");
  }

  async function skip() {
    setLeaving(true);
    try {
      await savePhone.mutateAsync("skip");
      await done();
    } catch {
      setLeaving(false);
      Alert.alert("Something went wrong", "Please try again.");
    }
  }

  return (
    <>
      <Stack.Screen
        options={{ headerShown: false, gestureEnabled: fromProfile }}
      />
      <PhoneSteps
        back={fromProfile ? "/profile" : undefined}
        signingUp={!fromProfile}
        sendCode={async (phone) => {
          const sent = await sendPhoneCode(supabase, phone);
          if (sent.verified) await done();
          return sent;
        }}
        verifyCode={async (phone, code) => {
          await savePhone.mutateAsync({ phone, code });
          await done();
        }}
        secondary={
          fromProfile ? null : phoneSignup === "optional" ? (
            <AuthLink
              title="Not now"
              disabled={leaving}
              onPress={() => void skip()}
            />
          ) : (
            <AuthLink title="Sign out" onPress={() => void signOut(supabase)} />
          )
        }
      />
    </>
  );
}
