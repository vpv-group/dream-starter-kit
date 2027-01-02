import { useRef, useState } from "react";
import { Modal, Platform, Pressable, ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-screens/experimental";
import { useTheme } from "expo-router";

import { cn } from "@acme/ui-native/cn";
import { Text } from "@acme/ui-native/text";

import type { IconName } from "./icon";
import { Icon, ICONS } from "./icon";

export interface MenuItem {
  label: string;
  detail?: string;
  icon?: IconName;
  selected?: boolean;
  disabled?: boolean;
  destructive?: boolean;
  onPress: () => void;
}

export interface MenuContent {
  title?: string;
  items: MenuItem[];
}

/** A short list of choices that comes up from the bottom. */
export function Menu({
  menu,
  onClose,
}: {
  /** What to show; null keeps the menu closed. */
  menu: MenuContent | null;
  onClose: () => void;
}) {
  const { colors } = useTheme();
  // What was open stays drawn while it fades out.
  const [last, setLast] = useState(menu);
  if (menu && menu !== last) setLast(menu);
  const chosen = useRef<(() => void) | null>(null);

  function run() {
    const action = chosen.current;
    chosen.current = null;
    action?.();
  }

  return (
    <Modal
      visible={menu !== null}
      transparent
      animationType="fade"
      onRequestClose={onClose}
      // iOS can't open a photo picker or a sheet while this one is closing.
      onDismiss={run}
    >
      <View className="flex-1 justify-end">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close"
          className="absolute inset-0"
          style={{ backgroundColor: "#00000066" }}
          onPress={onClose}
        />
        <SafeAreaView
          insetType="system"
          edges={{ bottom: true }}
          style={{ flex: 0 }}
        >
          <View
            accessibilityViewIsModal
            className="bg-background border-border mx-3 mb-2 rounded-[28px] border p-2"
            style={{ maxHeight: 520 }}
          >
            {last?.title ? (
              <Text
                accessibilityRole="header"
                className="text-muted-foreground px-4 pt-3 pb-2 text-[13px] font-medium"
              >
                {last.title}
              </Text>
            ) : null}
            <ScrollView
              alwaysBounceVertical={false}
              style={{ flexGrow: 0, flexShrink: 1 }}
            >
              {last?.items.map((item) => (
                <Pressable
                  key={item.label}
                  accessibilityRole="button"
                  accessibilityState={{
                    selected: item.selected,
                    disabled: item.disabled,
                  }}
                  disabled={item.disabled}
                  className={cn(
                    "min-h-14 flex-row items-center gap-4 rounded-[20px] px-4 py-2",
                    item.selected && "bg-secondary",
                    item.disabled && "opacity-40",
                  )}
                  onPress={() => {
                    chosen.current = item.onPress;
                    onClose();
                    if (Platform.OS !== "ios") run();
                  }}
                >
                  {item.icon ? (
                    <Icon
                      name={item.icon}
                      size={22}
                      color={
                        item.destructive
                          ? String(colors.notification)
                          : undefined
                      }
                    />
                  ) : null}
                  <View className="flex-1">
                    <Text
                      className={cn(
                        "text-[17px]",
                        item.destructive && "text-destructive",
                      )}
                    >
                      {item.label}
                    </Text>
                    {item.detail ? (
                      <Text className="text-muted-foreground text-[13px]">
                        {item.detail}
                      </Text>
                    ) : null}
                  </View>
                  {item.selected ? <Icon name={ICONS.check} /> : null}
                </Pressable>
              ))}
            </ScrollView>
          </View>
        </SafeAreaView>
      </View>
    </Modal>
  );
}
