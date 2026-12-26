import { useState } from "react";
import { ActivityIndicator, Alert, Pressable } from "react-native";

import { useSupabase } from "@acme/api";
import { Text } from "@acme/ui-native/text";

import { registerForPushNotifications } from "./push";

/**
 * "Turn on push notifications" on the kit's "You're all set" screen (the
 * `sign-up.complete` slot). The phone's own permission prompt only appears
 * after this tap.
 */
export function EnablePushButton() {
  const supabase = useSupabase();
  const [state, setState] = useState<"idle" | "busy" | "on">("idle");

  async function onPress() {
    setState("busy");
    try {
      const token = await registerForPushNotifications(supabase);
      setState(token ? "on" : "idle");
      if (!token) {
        Alert.alert(
          "Push notifications are off",
          "You can turn them on later in Notifications or in your phone’s settings.",
        );
      }
    } catch {
      setState("idle");
      Alert.alert(
        "Couldn’t turn on push notifications",
        "You can try again later in Notifications.",
      );
    }
  }

  return (
    <Pressable
      accessibilityRole="button"
      disabled={state !== "idle"}
      accessibilityState={{ disabled: state !== "idle" }}
      onPress={() => void onPress()}
      className="border-foreground min-h-14 items-center justify-center rounded-[10px] border px-4 py-3 active:opacity-80"
    >
      {state === "busy" ? (
        <ActivityIndicator />
      ) : (
        <Text className="text-center text-[17px] font-semibold">
          {state === "on"
            ? "Push notifications are on"
            : "Turn on push notifications"}
        </Text>
      )}
    </Pressable>
  );
}
