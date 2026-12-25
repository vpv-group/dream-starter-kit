import { Stack, useLocalSearchParams, useRouter } from "expo-router";

import { safeInternalPath, useAuthConfig, useProfile } from "@acme/app";
import { ModSlot } from "@acme/mod-kit/react";

import { AllSetArt } from "~/components/auth/all-set-art";
import { AuthButton } from "~/components/auth/auth-button";
import { AuthScreen } from "~/components/auth/auth-screen";
import { appName } from "~/lib/brand";

/**
 * The end of sign-up, shown once (useEnterApp). `next` is where the person
 * was heading. Staff write the text in /admin → Authentication → Copy.
 */
export default function AllSet() {
  const { next } = useLocalSearchParams<{ next?: string }>();
  const { data: profile } = useProfile();
  const settings = useAuthConfig();
  const router = useRouter();
  const firstName = profile?.first_name?.trim();

  return (
    <>
      <Stack.Screen options={{ headerShown: false, gestureEnabled: false }} />
      <AuthScreen
        art={<AllSetArt />}
        title={firstName ? `You’re all set, ${firstName}` : "You’re all set"}
        description={
          settings.signUpCompleteText ??
          `Your account is ready. Welcome to ${appName}.`
        }
        footer={
          <>
            <AuthButton
              title="Get started"
              onPress={() => router.replace(safeInternalPath(next) ?? "/")}
            />
            {/* "Turn on push notifications", from the notifications module. */}
            <ModSlot name="sign-up.complete" />
          </>
        }
      />
    </>
  );
}
