import { Pressable } from "react-native";
import { useRouter } from "expo-router";

import { Text } from "@acme/ui-native/text";

import { useCases, usePortalMe } from "../hooks/use-portal";
import { PORTAL_PATHS } from "../paths";

/** Home-screen widget: the client's open tickets. */
export function ClientPortalWidget() {
  const router = useRouter();
  const me = usePortalMe().data;
  const open = useCases("open", "", 1);
  const waitingCases = useCases("waiting", "", 1);
  if (!me?.client) return null;
  const total = open.data?.total ?? 0;
  const waiting = waitingCases.data?.total ?? 0;
  return (
    <Pressable
      className="border-border w-full rounded-md border p-3"
      onPress={() => router.push(PORTAL_PATHS.tickets)}
    >
      <Text className="text-muted-foreground text-xs">Support</Text>
      <Text className="text-base font-medium">
        {total} open {total === 1 ? "ticket" : "tickets"}
        {waiting ? ` · ${waiting} waiting on you` : ""}
      </Text>
    </Pressable>
  );
}
