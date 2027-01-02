import type { SymbolViewProps } from "expo-symbols";
import { Pressable } from "react-native";
import { useTheme } from "expo-router";
import { SymbolView } from "expo-symbols";

import { cn } from "@acme/ui-native/cn";

/** An SF Symbol on iOS and the Material Symbol beside it on Android. */
export type IconName = Exclude<SymbolViewProps["name"], string>;

/** A mid gray that reads on light and dark alike. */
export const QUIET = "#8A909C";

export function Icon({
  name,
  size = 20,
  color,
}: {
  name: IconName;
  size?: number;
  color?: string;
}) {
  const { colors } = useTheme();
  return (
    <SymbolView name={name} tintColor={color ?? colors.text} size={size} />
  );
}

/** A 44-point button that is only an icon. */
export function IconButton({
  name,
  label,
  onPress,
  disabled = false,
  size,
  color,
  className,
}: {
  name: IconName;
  label: string;
  onPress: () => void;
  disabled?: boolean;
  size?: number;
  color?: string;
  className?: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      className={cn(
        "h-11 w-11 items-center justify-center rounded-full",
        disabled && "opacity-30",
        className,
      )}
      onPress={onPress}
    >
      <Icon name={name} size={size} color={color} />
    </Pressable>
  );
}

export const ICONS = {
  add: { ios: "plus", android: "add" },
  camera: { ios: "camera", android: "photo_camera" },
  check: { ios: "checkmark", android: "check" },
  close: { ios: "xmark", android: "close" },
  code: {
    ios: "chevron.left.forwardslash.chevron.right",
    android: "code",
  },
  copy: { ios: "doc.on.doc", android: "content_copy" },
  cpu: { ios: "cpu", android: "memory" },
  diff: { ios: "plusminus", android: "difference" },
  doc: { ios: "doc.text", android: "description" },
  down: { ios: "arrow.down", android: "arrow_downward" },
  edit: { ios: "pencil", android: "edit" },
  image: { ios: "photo", android: "image" },
  more: { ios: "ellipsis", android: "more_horiz" },
  mic: { ios: "mic", android: "mic" },
  newChat: { ios: "square.and.pencil", android: "edit_square" },
  next: { ios: "chevron.right", android: "chevron_right" },
  play: { ios: "play.fill", android: "play_arrow" },
  previous: { ios: "chevron.left", android: "chevron_left" },
  send: { ios: "arrow.up", android: "arrow_upward" },
  share: { ios: "square.and.arrow.up", android: "share" },
  sheet: { ios: "tablecells", android: "table" },
  sparkle: { ios: "sparkles", android: "auto_awesome" },
  stop: { ios: "stop.fill", android: "stop" },
  theme: { ios: "circle.lefthalf.filled", android: "contrast" },
  thumbDown: { ios: "hand.thumbsdown", android: "thumb_down" },
  thumbUp: { ios: "hand.thumbsup", android: "thumb_up" },
  trash: { ios: "trash", android: "delete" },
  warning: { ios: "exclamationmark.triangle", android: "warning" },
} satisfies Record<string, IconName>;
