import type * as React from "react";
import { ActivityIndicator, View } from "react-native";

import { Text } from "@acme/ui-native/text";

import type { PortalMe, StatusView } from "../types";
import { usePortalMe } from "../hooks/use-portal";

const TONE_CLASS: Record<string, string> = {
  info: "bg-info-subtle text-info",
  success: "bg-success-subtle text-success",
  warning: "bg-warning-subtle text-warning",
  destructive: "bg-destructive-subtle text-destructive",
  neutral: "bg-muted text-muted-foreground",
};

export function StatusPill({ status }: { status: StatusView }) {
  return (
    <Text
      className={`overflow-hidden rounded-full px-2 py-0.5 text-xs font-medium ${TONE_CLASS[status.tone] ?? TONE_CLASS.neutral}`}
    >
      {status.label}
    </Text>
  );
}

/** Loading, no-access and staff states shared by every portal screen. */
export function PortalGate({
  children,
}: {
  children: (me: PortalMe) => React.ReactNode;
}) {
  const me = usePortalMe();
  if (me.isPending)
    return (
      <View className="bg-background flex-1 items-center justify-center">
        <ActivityIndicator />
      </View>
    );
  if (!me.data?.client)
    return (
      <View className="bg-background flex-1 gap-2 p-6">
        <Text className="text-lg font-semibold">
          {me.data?.is_staff ? "Client portal" : "No access yet"}
        </Text>
        <Text className="text-muted-foreground">
          {me.data?.is_staff
            ? "You're staff: work client tickets, messages and quotes on the web, with All workspaces picked."
            : me.data?.preview
              ? "This workspace's members can't open the client portal: it isn't linked to a CRM Account its clients may use."
              : "Ask your contact at the company to invite you to the client portal."}
        </Text>
      </View>
    );
  return <>{children(me.data)}</>;
}
