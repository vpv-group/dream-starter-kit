import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  SectionList,
  View,
} from "react-native";
import { useTheme } from "expo-router";
import { SymbolView } from "expo-symbols";

import { ModSlot } from "@acme/mod-kit/react";
import { cn } from "@acme/ui-native/cn";
import { Text } from "@acme/ui-native/text";

import { groupByAge, sourceSlot } from "../conversation";
import { useChatThreads, useDeleteThread } from "../index";

/** Ask first, then delete a chat. */
export function useConfirmDelete(onDeleted: (id: string) => void) {
  const deleteThread = useDeleteThread();
  return (id: string, title?: string | null) =>
    Alert.alert(
      "Delete this chat?",
      `“${title ?? "Untitled"}” will be gone for good.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: () =>
            deleteThread.mutate(id, {
              onSuccess: () => onDeleted(id),
              onError: () =>
                Alert.alert("That chat wasn't deleted", "Please try again."),
            }),
        },
      ],
    );
}

/** Every chat the member has, opened from the chat screen's menu button. */
export function ChatsSheet({
  visible,
  currentId,
  onClose,
  onOpen,
  onDelete,
}: {
  visible: boolean;
  currentId: string | null;
  onClose: () => void;
  /** Open a chat, or start a new one (`null`). */
  onOpen: (threadId: string | null) => void;
  onDelete: (threadId: string, title: string | null) => void;
}) {
  const { colors } = useTheme();
  const threads = useChatThreads();
  const groups = groupByAge(threads.data ?? []);

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <View className="bg-background flex-1 px-4 pt-5">
        <View className="flex-row items-center justify-between pb-4">
          <Text
            accessibilityRole="header"
            className="px-2 text-2xl font-semibold"
          >
            Chats
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close"
            className="h-11 w-11 items-center justify-center"
            onPress={onClose}
          >
            <SymbolView
              name={{ ios: "xmark", android: "close" }}
              tintColor={colors.text}
              size={20}
            />
          </Pressable>
        </View>
        <Pressable
          accessibilityRole="button"
          className="bg-secondary mb-3 h-14 flex-row items-center gap-3 rounded-2xl px-4"
          onPress={() => onOpen(null)}
        >
          <SymbolView
            name={{ ios: "square.and.pencil", android: "edit_square" }}
            tintColor={colors.text}
            size={22}
          />
          <Text className="text-[17px] font-medium">New chat</Text>
        </Pressable>
        <SectionList
          sections={groups.map(({ title, threads: data }) => ({ title, data }))}
          stickySectionHeadersEnabled={false}
          renderSectionHeader={({ section }) => (
            <Text
              accessibilityRole="header"
              className="text-muted-foreground px-4 pt-4 pb-1 text-[13px] font-medium"
            >
              {section.title}
            </Text>
          )}
          keyExtractor={(thread) => thread.id}
          contentContainerStyle={{ paddingBottom: 40 }}
          ListEmptyComponent={
            threads.isLoading ? (
              <ActivityIndicator color={colors.text} />
            ) : (
              <Text className="text-muted-foreground px-4 py-3">
                {threads.isError
                  ? "Your chats couldn't load. Check your connection."
                  : "No chats yet."}
              </Text>
            )
          }
          renderItem={({ item }) => {
            const title = item.title ?? "Untitled";
            return (
              <View
                className={cn(
                  "flex-row items-center rounded-2xl",
                  item.id === currentId && "bg-secondary",
                )}
              >
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ selected: item.id === currentId }}
                  className="min-h-14 flex-1 flex-row items-center gap-2.5 py-2 pl-4"
                  onPress={() => onOpen(item.id)}
                >
                  <ModSlot name={sourceSlot(item.channel)} />
                  <Text className="flex-1 text-[17px]" numberOfLines={1}>
                    {title}
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Delete ${title}`}
                  className="h-14 w-12 items-center justify-center"
                  onPress={() => onDelete(item.id, item.title)}
                >
                  <SymbolView
                    name={{ ios: "trash", android: "delete" }}
                    tintColor="#8A909C"
                    size={18}
                  />
                </Pressable>
              </View>
            );
          }}
        />
      </View>
    </Modal>
  );
}
