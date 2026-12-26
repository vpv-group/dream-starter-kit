import { useEffect, useState } from "react";
import { Pressable, View } from "react-native";

import { Text } from "@acme/ui-native/text";

/** Supabase's default gap between two codes to one address or number. */
const RESEND_AFTER_MS = 60_000;

/** Seconds until another code may be asked for, ticking down to 0. */
export function useResendCountdown(sentAt: number): number {
  const [now, setNow] = useState(() => Date.now());
  const left = Math.ceil((sentAt + RESEND_AFTER_MS - now) / 1000);
  const waiting = left > 0;
  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [waiting, sentAt]);
  return Math.max(0, Math.min(left, RESEND_AFTER_MS / 1000));
}

const clock = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

/** "Didn't get it? Resend code", with the time left before it works. */
export function ResendCode({
  wait,
  disabled,
  onPress,
}: {
  /** Seconds, from useResendCountdown. */
  wait: number;
  disabled: boolean;
  onPress: () => void;
}) {
  const off = disabled || wait > 0;
  return (
    <View className="flex-row items-center justify-between">
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled: off }}
        disabled={off}
        hitSlop={8}
        onPress={onPress}
      >
        <Text
          className={`text-muted-foreground text-sm underline ${off ? "opacity-60" : ""}`}
        >
          Didn’t get it? Resend code
        </Text>
      </Pressable>
      {wait > 0 && (
        <Text
          accessibilityLabel={`You can resend in ${wait} seconds`}
          className="text-muted-foreground text-xs"
          style={{ fontVariant: ["tabular-nums"] }}
        >
          {clock(wait)}
        </Text>
      )}
    </View>
  );
}
