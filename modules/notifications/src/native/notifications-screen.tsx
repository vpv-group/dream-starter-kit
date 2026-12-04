import { Alert, FlatList, Pressable, View } from "react-native";
import { Stack } from "expo-router";

import { useSupabase } from "@acme/api";
import { Button } from "@acme/ui-native/button";
import { Text } from "@acme/ui-native/text";

import {
  notificationHref,
  useMarkNotificationRead,
  useNotificationFeed,
} from "../index";
import { openNotificationHref, registerForPushNotifications } from "./push";

// `EXPO_PUBLIC_*` is inlined by Metro at build time — literal reads only.
declare const process: { env: Record<string, string | undefined> };
const API_BASE = process.env.EXPO_PUBLIC_API_URL ?? "";

export function NotificationsScreen() {
  const supabase = useSupabase();
  const notifications = useNotificationFeed();
  const markRead = useMarkNotificationRead();

  async function onEnablePush() {
    try {
      const token = await registerForPushNotifications(supabase);
      Alert.alert(
        token ? "Push enabled" : "Push unavailable",
        token
          ? "This device is registered for notifications."
          : "Remote push needs a dev build on a physical device.",
      );
    } catch (error) {
      Alert.alert(
        "Push failed",
        error instanceof Error ? error.message : "Could not register device.",
      );
    }
  }

  async function onSendTest() {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session) return;
    // The module API dispatcher authenticates the Bearer token + rate-limits.
    const res = await fetch(`${API_BASE}/api/mod/notifications/push-test`, {
      method: "POST",
      headers: { Authorization: `Bearer ${session.access_token}` },
    });
    const json = (await res.json()) as { sent?: number; error?: string };
    Alert.alert(
      res.ok ? "Sent" : "Failed",
      res.ok ? `Sent to ${json.sent ?? 0} device(s)` : (json.error ?? "Error"),
    );
  }

  return (
    <View className="bg-background flex-1 gap-3 p-4">
      <Stack.Screen options={{ title: "Notifications" }} />
      <View className="flex-row gap-2">
        <Button title="Enable push" onPress={() => void onEnablePush()} />
        <Button
          title="Send test"
          variant="outline"
          onPress={() => void onSendTest()}
        />
      </View>
      <FlatList
        data={notifications.data ?? []}
        keyExtractor={(n) => n.id}
        onEndReached={() => {
          if (notifications.hasNextPage && !notifications.isFetchingNextPage)
            void notifications.fetchNextPage();
        }}
        onEndReachedThreshold={0.5}
        ListEmptyComponent={
          <Text className="text-muted-foreground">
            {notifications.isLoading ? "Loading…" : "No notifications yet."}
          </Text>
        }
        renderItem={({ item }) => (
          <Pressable
            onPress={() => {
              if (!item.read_at) void markRead.mutateAsync(item.id);
              openNotificationHref(notificationHref(item));
            }}
            className="border-border border-b py-3"
          >
            <Text
              className={
                item.read_at
                  ? "text-muted-foreground"
                  : "text-foreground font-medium"
              }
            >
              {item.title ?? item.type}
            </Text>
            {item.body ? (
              <Text className="text-muted-foreground text-sm">{item.body}</Text>
            ) : null}
          </Pressable>
        )}
      />
    </View>
  );
}
