import { View } from "react-native";

import { Text } from "@acme/ui-native/text";

import { useItems } from "../index";

export function NotesWidget() {
  const items = useItems();
  return (
    <View className="border-border w-full rounded-md border p-3">
      <Text className="text-muted-foreground text-xs">Notes</Text>
      <Text className="text-base font-medium">
        {items.data?.length ?? 0} item(s)
      </Text>
    </View>
  );
}
