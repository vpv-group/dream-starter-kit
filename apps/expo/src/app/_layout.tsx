import { useEffect, useRef } from "react";
import { Slot, usePathname, useRouter, useSegments } from "expo-router";
import { StatusBar } from "expo-status-bar";

import { SupabaseProvider, useSession } from "@acme/api";
import { ModSlot, ModSlotsProvider } from "@acme/mod-kit/react";

import { useEnterApp } from "~/lib/enter-app";
import { setReturnTo } from "~/lib/pending-auth";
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
 * Route groups (parens) don't appear in the URL, so targets are "/welcome", "/sign-in" / "/".
 *
 * A signed-out person who opens a deep link lands on sign-in; once signed in
 * they go on to that screen. Everyone else goes where the website's
 * after-sign-in rules send them (useEnterApp).
 */
function AuthGate() {
  const { user, isLoading } = useSession();
  const segments = useSegments();
  const pathname = usePathname();
  const router = useRouter();
  const enterApp = useEnterApp();
  // Signing out isn't "tried to open a screen": the next person to sign in
  // shouldn't land where this one left off.
  const wasSignedIn = useRef(false);
  const entering = useRef<string | null>(null);

  const userId = user?.id ?? null;
  const inAuthGroup = segments[0] === "(auth)";
  // confirm-email checks the link's token itself, then enters the app.
  const onEmailLink = pathname === "/confirm-email";

  useEffect(() => {
    if (isLoading) return;
    if (!userId) {
      entering.current = null;
      if (!inAuthGroup) {
        // Opening the app shows the welcome slides. Someone who just signed
        // out, or followed a link to a screen, goes straight to Log in.
        const opened = !wasSignedIn.current && pathname === "/";
        if (!wasSignedIn.current && !opened) void setReturnTo(pathname);
        router.replace(opened ? "/welcome" : "/sign-in");
      } else {
        wasSignedIn.current = false;
      }
      return;
    }
    wasSignedIn.current = true;
    if (!inAuthGroup) {
      entering.current = null;
    } else if (!onEmailLink && entering.current !== userId) {
      entering.current = userId;
      void enterApp();
    }
  }, [userId, isLoading, inAuthGroup, onEmailLink, pathname, router, enterApp]);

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
