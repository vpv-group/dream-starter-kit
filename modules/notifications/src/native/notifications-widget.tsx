import { useEffect } from "react";
import { Pressable } from "react-native";
import { useRouter } from "expo-router";

import { useSupabase } from "@acme/api";
import { Text } from "@acme/ui-native/text";

import { useUnreadCount } from "../index";
import { ensurePushRegistered, listenForNotificationTaps } from "./push";

// Side effect: start listening for push taps once the home screen renders.
listenForNotificationTaps();

/** Home-screen widget: unread notification count. */
export function NotificationsWidget() {
  const router = useRouter();
  const unread = useUnreadCount();
  const supabase = useSupabase();

  // Re-register when permission is already granted (never prompts).
  useEffect(() => {
    void ensurePushRegistered(supabase).catch(() => {
      // Best-effort: a refuse stays silent until the user taps Enable push.
    });
  }, [supabase]);

  return (
    <Pressable
      className="border-border w-full rounded-md border p-3"
      onPress={() => router.push("/a/notifications")}
    >
      <Text className="text-muted-foreground text-xs">Notifications</Text>
      <Text className="text-base font-medium">
        {unread === 0 ? "All caught up" : `${unread} unread`}
      </Text>
    </Pressable>
  );
}
