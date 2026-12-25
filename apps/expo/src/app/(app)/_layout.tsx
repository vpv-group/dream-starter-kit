import { useColorScheme } from "react-native";
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from "expo-router";

import {
  ModAdaptersProvider,
  ModSlotsProvider,
  ModWidgetsProvider,
} from "@acme/mod-kit/react";

import { useBrandColors } from "~/lib/brand";
import { useSignupGate } from "~/lib/signup-gate";
import {
  modClientAdapters,
  modNativeSlots,
  modWidgets,
} from "~/mod/registry.generated";
import { HeaderBell } from "~/nav/header-bell";
import { NativeNavProvider } from "~/nav/native-nav-provider";

// The tab bar is the base of the signed-in app; everything else (module
// detail screens, hidden modules opened by deep link, items picked from
// More) pushes over it.
export const unstable_settings = { initialRouteName: "(tabs)" };

// Slot name → the module component filling it (all installed modules, like
// the widgets: the runtime disable toggle gates native at the menu level).
const nativeSlots = Object.fromEntries(
  modNativeSlots.map((s) => [s.name, s.Component]),
);

export default function AppLayout() {
  useSignupGate();
  const colors = useBrandColors();
  const scheme = useColorScheme();
  const base = scheme === "dark" ? DarkTheme : DefaultTheme;
  return (
    // Navigation theme: stops iOS 26 flashing white between native tabs.
    <ThemeProvider
      value={{
        ...base,
        colors: {
          ...base.colors,
          primary: colors.primary,
          background: colors.background,
          card: colors.background,
          text: colors.foreground,
          border: colors.border,
        },
      }}
    >
      {/* Home-screen widgets from the generated registry (all installed; the
          runtime kit-modules disable toggle gates native at the menu level). */}
      <ModWidgetsProvider widgets={modWidgets}>
        {/* Native adapters (e.g. a future in-app purchase provider for billing). */}
        <ModAdaptersProvider adapters={modClientAdapters}>
          {/* Module UI other screens render (manifest slots.native). */}
          <ModSlotsProvider slots={nativeSlots}>
            <NativeNavProvider>
              <Stack
                screenOptions={{
                  // Dream's reserved volume inside the app: plain ground, ink titles.
                  headerStyle: { backgroundColor: colors.background },
                  headerTintColor: colors.foreground,
                  contentStyle: { backgroundColor: colors.background },
                  headerRight: () => <HeaderBell color={colors.foreground} />,
                }}
              >
                <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
              </Stack>
            </NativeNavProvider>
          </ModSlotsProvider>
        </ModAdaptersProvider>
      </ModWidgetsProvider>
    </ThemeProvider>
  );
}
