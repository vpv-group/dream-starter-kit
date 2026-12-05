import { FlatList, View } from "react-native";
import { Stack } from "expo-router";

import { Text } from "@acme/ui-native/text";

import { useNotes } from "../hooks/use-notes";
import { useNotesWorkspace } from "../hooks/use-workspace";

export function NotesScreen() {
  const ws = useNotesWorkspace();
  const notes = useNotes(ws.data?.id);
  return (
    <View className="bg-background flex-1 gap-3 p-4">
      <Stack.Screen options={{ title: "Notes" }} />
      <FlatList
        data={notes.data ?? []}
        keyExtractor={(item) => item.id}
        ListEmptyComponent={
          <Text className="text-muted-foreground">No notes yet.</Text>
        }
        renderItem={({ item }) => (
          <Text className="border-border border-b py-3">{item.title}</Text>
        )}
      />
    </View>
  );
}
