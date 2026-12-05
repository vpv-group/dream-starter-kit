import { View } from "react-native";

import { Text } from "@acme/ui-native/text";

import { useNotes } from "../hooks/use-notes";
import { useNotesWorkspace } from "../hooks/use-workspace";

export function NotesWidget() {
  const ws = useNotesWorkspace();
  const notes = useNotes(ws.data?.id);
  return (
    <View className="border-border w-full rounded-md border p-3">
      <Text className="text-muted-foreground text-xs">Notes</Text>
      <Text className="text-base font-medium">
        {notes.data?.length ?? 0} note(s)
      </Text>
    </View>
  );
}
