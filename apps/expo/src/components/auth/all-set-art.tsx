import { View } from "react-native";
import { SymbolView } from "expo-symbols";

import { useBrandColors } from "~/lib/brand";

const GRID = Array.from({ length: 8 }, (_, i) => i);

/**
 * The picture on "You're all set": a field of Dream D's, one per step, with a
 * finished diagonal rising through it. Drawn from views, so it needs no image
 * and follows the theme. Replace this file when you rebrand (docs/BRAND.md).
 */
export function AllSetArt() {
  const colors = useBrandColors();
  return (
    <View className="px-6 pt-4">
      <View
        accessible={false}
        importantForAccessibility="no-hide-descendants"
        accessibilityElementsHidden
        className="bg-primary-deep aspect-square w-full max-w-[342px] self-center overflow-hidden rounded-3xl p-[2.5%]"
      >
        {GRID.map((row) => (
          <View key={row} className="flex-1 flex-row">
            {GRID.map((col) => {
              const done = row + col === GRID.length - 1;
              return (
                <View key={col} className="flex-1 p-[1.2%] pr-[3%]">
                  <View
                    className={`flex-1 rounded-r-full ${done ? "bg-primary-on-ink" : "bg-primary-on-ink/10"}`}
                  />
                </View>
              );
            })}
          </View>
        ))}
        <View className="absolute inset-0 items-center justify-center">
          <View className="h-[120px] w-[120px] items-center justify-center rounded-r-full bg-white shadow-lg">
            <SymbolView
              name={{ ios: "checkmark", android: "check" }}
              tintColor={colors.brand}
              size={56}
              weight="bold"
            />
          </View>
        </View>
      </View>
    </View>
  );
}
