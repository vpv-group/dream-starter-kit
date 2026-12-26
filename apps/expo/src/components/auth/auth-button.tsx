import type { ImageSourcePropType } from "react-native";
import {
  ActivityIndicator,
  Image,
  Text as PlainText,
  Pressable,
  View,
} from "react-native";
import { SymbolView } from "expo-symbols";

import { cn } from "@acme/ui-native/cn";
import { Text } from "@acme/ui-native/text";

import { useBrandColors } from "~/lib/brand";

type Variant = "primary" | "outline" | "apple" | "google" | "facebook";

// Apple, Google and Facebook set the colors of their own buttons; the rest is the theme.
const container: Record<Variant, string> = {
  primary: "bg-primary",
  outline: "border border-foreground bg-transparent",
  apple: "bg-black dark:bg-white",
  google: "border border-[#747775] bg-white dark:border-white",
  facebook: "bg-[#1877F2]",
};
const label: Record<Variant, string> = {
  primary: "text-primary-foreground",
  outline: "text-foreground",
  apple: "text-white dark:text-black",
  google: "text-[#1F1F1F]",
  facebook: "text-white",
};

/** Square 20pt marks from assets/, as image sources Metro bundles. */
const MARKS: Partial<Record<Variant, ImageSourcePropType>> = {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  apple: require("../../../assets/provider-apple.png") as ImageSourcePropType,
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  google: require("../../../assets/provider-google.png") as ImageSourcePropType,
  facebook:
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    require("../../../assets/provider-facebook.png") as ImageSourcePropType,
};

/** The tall button of the sign-in screens. */
export function AuthButton({
  title,
  onPress,
  variant = "primary",
  loading = false,
  disabled = false,
  mail = false,
  ink,
}: {
  title: string;
  onPress: () => void;
  variant?: Variant;
  loading?: boolean;
  disabled?: boolean;
  /** Shows an envelope before the title. */
  mail?: boolean;
  /** Outline only: the line and text color on a background staff chose. */
  ink?: string;
}) {
  const colors = useBrandColors();
  const mark = MARKS[variant];
  const onVariant = {
    primary: colors.primaryForeground,
    outline: colors.foreground,
    apple: colors.background,
    google: "#1F1F1F",
    facebook: "#FFFFFF",
  }[variant];
  // Waiting keeps the button's own color; "not yet" is grey.
  const off = disabled && !loading;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ disabled: disabled || loading, busy: loading }}
      disabled={disabled || loading}
      onPress={onPress}
      style={ink && !off ? { borderColor: ink } : undefined}
      className={cn(
        "min-h-14 flex-row items-center justify-center gap-2.5 rounded-[10px] px-4 py-3 active:opacity-80",
        off ? "bg-border-strong" : container[variant],
      )}
    >
      {loading ? (
        <ActivityIndicator color={onVariant} />
      ) : (
        <>
          {mark && (
            <Image
              source={mark}
              style={{
                width: 20,
                height: 20,
                ...(variant === "apple" && { tintColor: onVariant }),
              }}
              accessibilityIgnoresInvertColors
            />
          )}
          {mail && (
            <SymbolView
              name={{ ios: "envelope", android: "mail" }}
              tintColor={onVariant}
              size={20}
            />
          )}
          {/* Not the kit's Text: its own color class would win over these. */}
          <PlainText
            style={ink && !off ? { color: ink } : undefined}
            className={cn(
              "text-center text-[17px] font-semibold",
              off ? "text-muted-foreground" : label[variant],
            )}
          >
            {title}
          </PlainText>
        </>
      )}
    </Pressable>
  );
}

/** A small underlined action, such as "Use a password instead". */
export function AuthLink({
  title,
  onPress,
  disabled = false,
}: {
  title: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <View className="items-center">
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled }}
        disabled={disabled}
        onPress={onPress}
        hitSlop={8}
        className={cn("py-2", disabled && "opacity-50")}
      >
        <Text className="text-muted-foreground text-sm underline">{title}</Text>
      </Pressable>
    </View>
  );
}
