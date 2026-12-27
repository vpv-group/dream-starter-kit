import { View } from "react-native";

import { useBrandColors } from "~/lib/brand";

/** The big D's side, in points. */
const MARK = 120;
/**
 * The Dream icon's check (public/brand/dream-icon-green.svg) as shares of the
 * D's side: an L turned 45 degrees. A system symbol would be another shape on
 * each platform, and none at all where it can't load.
 */
const CHECK = {
  left: MARK * 0.3866,
  top: MARK * 0.1964,
  width: MARK * 0.258,
  height: MARK * 0.5161,
  borderRightWidth: MARK * 0.129,
  borderBottomWidth: MARK * 0.129,
  transform: [{ rotate: "45deg" }],
};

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
          <View
            style={{ width: MARK, height: MARK }}
            className="rounded-r-full bg-white shadow-lg"
          >
            <View
              className="absolute"
              style={[CHECK, { borderColor: colors.brand }]}
            />
          </View>
        </View>
      </View>
    </View>
  );
}
