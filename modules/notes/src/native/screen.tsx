import { FlatList, View } from "react-native";
import { Stack } from "expo-router";

import { Text } from "@acme/ui-native/text";

import { useItems } from "../index";

export function NotesScreen() {
  const items = useItems();
  return (
    <View className="bg-background flex-1 gap-3 p-4">
      <Stack.Screen options={{ title: "Notes" }} />
      <FlatList
        data={items.data ?? []}
        keyExtractor={(item) => item.id}
        ListEmptyComponent={
          <Text className="text-muted-foreground">No items yet.</Text>
        }
        renderItem={({ item }) => (
          <Text className="border-border border-b py-3">{item.title}</Text>
        )}
      />
    </View>
  );
}
