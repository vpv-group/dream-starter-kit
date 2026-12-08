import { View } from "react-native";
import { Stack, useLocalSearchParams } from "expo-router";

import { Text } from "@acme/ui-native/text";

function Placeholder({ title }: { title: string }) {
  return (
    <View className="bg-background flex-1 gap-3 p-4">
      <Stack.Screen options={{ title }} />
      <Text>{title}</Text>
    </View>
  );
}

export function CrmScreen() {
  return <Placeholder title="CRM" />;
}

export function CrmListScreen() {
  const { object } = useLocalSearchParams<{ object: string }>();
  return <Placeholder title={object} />;
}

export function CrmRecordScreen() {
  const { object, id } = useLocalSearchParams<{ object: string; id: string }>();
  return <Placeholder title={`${object} ${id}`} />;
}
