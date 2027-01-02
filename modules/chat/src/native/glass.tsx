import type { ReactNode } from "react";
import type { StyleProp, ViewStyle } from "react-native";
import { Platform, View } from "react-native";
import {
  GlassView,
  isGlassEffectAPIAvailable,
  isLiquidGlassAvailable,
} from "expo-glass-effect";
import { useTheme } from "expo-router";

/** iOS 26 and later: the system's Liquid Glass. Elsewhere, plain surfaces. */
export const LIQUID_GLASS =
  Platform.OS === "ios" &&
  isLiquidGlassAvailable() &&
  isGlassEffectAPIAvailable();

/** A floating surface: glass where the phone has it, a solid card elsewhere. */
export function Glass({
  style,
  children,
}: {
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const { colors } = useTheme();
  if (LIQUID_GLASS) {
    return (
      <GlassView isInteractive style={style}>
        {children}
      </GlassView>
    );
  }
  return (
    <View
      className="bg-card"
      style={[{ borderWidth: 1, borderColor: colors.border }, style]}
    >
      {children}
    </View>
  );
}

/** The screen's color fading out, so text dims as it slides under a bar. */
export function EdgeFade({
  edge,
  height,
}: {
  edge: "top" | "bottom";
  height: number;
}) {
  const { colors } = useTheme();
  // The app's theme gives hex colors, so "00" makes the same color clear.
  const solid = String(colors.background);
  return (
    <View
      pointerEvents="none"
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        [edge]: 0,
        height,
        experimental_backgroundImage: `linear-gradient(to ${edge}, ${solid}00, ${solid})`,
      }}
    />
  );
}
