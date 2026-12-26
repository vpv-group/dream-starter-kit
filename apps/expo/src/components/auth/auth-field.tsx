import type { ComponentRef, Ref } from "react";
import type { TextInputProps } from "react-native";
import { useState } from "react";
import { Text as PlainText, Platform, TextInput, View } from "react-native";

import { cn } from "@acme/ui-native/cn";
import { Text } from "@acme/ui-native/text";

import { useBrandColors } from "~/lib/brand";

/** Evenly spaced digits, from the phone itself. */
export const CODE_FONT = Platform.select({
  ios: "Menlo",
  default: "monospace",
});

/** One labelled input of the sign-in screens, with its error underneath. */
export function AuthField({
  label,
  showLabel = true,
  error,
  className,
  ref,
  ...props
}: Omit<TextInputProps, "accessibilityLabel"> & {
  label: string;
  /** Off when the screen's heading already asks for this. */
  showLabel?: boolean;
  error?: string | null;
  className?: string;
  ref?: Ref<ComponentRef<typeof TextInput>>;
}) {
  const [focused, setFocused] = useState(false);
  const colors = useBrandColors();
  return (
    <View className="gap-2">
      {showLabel && (
        <Text className="text-muted-foreground text-xs font-medium">
          {label}
        </Text>
      )}
      <TextInput
        ref={ref}
        accessibilityLabel={label}
        placeholderTextColor={colors.placeholder}
        selectionColor={colors.primary}
        className={cn(
          "text-foreground h-14 rounded-[10px] border bg-transparent px-4 text-[17px]",
          error
            ? "border-destructive"
            : focused
              ? "border-foreground"
              : "border-input",
          className,
        )}
        {...props}
        onFocus={(e) => {
          setFocused(true);
          props.onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          props.onBlur?.(e);
        }}
      />
      <FieldError message={error} />
    </View>
  );
}

/** The 6-digit code. One input, so the phone can fill in the whole code. */
export function CodeField({
  value,
  onChange,
  error,
  autoFocus,
}: {
  value: string;
  onChange: (code: string) => void;
  error?: string | null;
  autoFocus?: boolean;
}) {
  return (
    <AuthField
      label="6-digit code"
      showLabel={false}
      error={error}
      autoFocus={autoFocus}
      keyboardType="number-pad"
      autoComplete="one-time-code"
      textContentType="oneTimeCode"
      maxLength={6}
      value={value}
      onChangeText={(text) => onChange(text.replace(/\D/g, ""))}
      className="h-16 text-[28px]"
      style={{
        fontFamily: CODE_FONT,
        letterSpacing: 12,
      }}
    />
  );
}

export function FieldError({ message }: { message?: string | null }) {
  if (!message) return null;
  return (
    // Not the kit's Text: its own color class would win over the red.
    <PlainText
      accessibilityLiveRegion="polite"
      className="text-destructive text-sm"
    >
      {message}
    </PlainText>
  );
}
