import { useEffect } from "react";
import { Slot, useRouter, useSegments } from "expo-router";
import { StatusBar } from "expo-status-bar";

import { SupabaseProvider, useSession } from "@acme/api";
import { ModSlot, ModSlotsProvider } from "@acme/mod-kit/react";

import { supabase } from "~/lib/supabase";

import "../styles.css";

// Importing the generated registry also runs installed modules' native boot
// handlers (e.g. notifications' foreground handler).
import { modNativeSlots } from "~/mod/registry.generated";

// Slot name → the module component filling it (manifest slots.native).
const nativeSlots = Object.fromEntries(
  modNativeSlots.map((s) => [s.name, s.Component]),
);

/**
 * Redirects between the (auth) and (app) route groups based on session state.
 * Route groups (parens) don't appear in the URL, so targets are "/sign-in" / "/".
 */
function AuthGate() {
  const { user, isLoading } = useSession();
  const segments = useSegments();
  const router = useRouter();

  useEffect(() => {
    if (isLoading) return;
    const inAuthGroup = segments[0] === "(auth)";
    if (!user && !inAuthGroup) {
      router.replace("/sign-in");
    } else if (user && inAuthGroup) {
      router.replace("/");
    }
  }, [user, isLoading, segments, router]);

  return <Slot />;
}

/**
 * `app.launch`: a module may stand in for the whole app at start — the
 * webview module shows a staff-chosen web app full screen there, with its
 * own sign-in and menus, and the kit's sign-in and tab bar never mount. It
 * gets the app as `children` and renders it when it has nothing to show.
 * With no module filling the slot, the app renders as usual.
 */
export default function RootLayout() {
  const app = <AuthGate />;
  return (
    <SupabaseProvider client={supabase}>
      {/* Before the slot, so a launch page's own StatusBar style wins. */}
      <StatusBar />
      <ModSlotsProvider slots={nativeSlots}>
        <ModSlot name="app.launch" fallback={app}>
          {app}
        </ModSlot>
      </ModSlotsProvider>
    </SupabaseProvider>
  );
}
