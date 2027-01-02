import type { ImageSourcePropType } from "react-native";
import { useState } from "react";
import { ActivityIndicator, Image, Pressable, View } from "react-native";
import { randomUUID } from "expo-crypto";
import { Stack, useTheme } from "expo-router";
import { SymbolView } from "expo-symbols";

import { APP_NAME } from "@acme/config";
import { Text } from "@acme/ui-native/text";

import { firstThreadId } from "../conversation";
import { useChatThreads } from "../index";
import { ChatsSheet, useConfirmDelete } from "./chats-sheet";
import { Conversation } from "./conversation";
import { Glass, LIQUID_GLASS } from "./glass";

/** The app's logo in one color (docs/BRAND.md); swap it when you rebrand. */
// Metro resolves @2x/@3x by suffix; require() is how RN loads bundled images.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const LOGO = require("../../assets/chat-logo.png") as ImageSourcePropType;

function Logo() {
  const { colors } = useTheme();
  const image = (
    <Image
      source={LOGO}
      accessibilityLabel={APP_NAME}
      accessibilityIgnoresInvertColors
      style={{ width: 28, height: 28, tintColor: colors.primary }}
    />
  );
  if (!LIQUID_GLASS) return image;
  return (
    <Glass
      style={{
        width: 44,
        height: 44,
        borderRadius: 22,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      {image}
    </Glass>
  );
}

/** The chat on screen. A new one has its id before it is saved. */
interface OpenChat {
  id: string;
  isNew: boolean;
}

const newChat = (): OpenChat => ({ id: randomUUID(), isNew: true });
const savedChat = (id: string | null): OpenChat =>
  id ? { id, isNew: false } : newChat();

/**
 * The chat screen on iOS and Android: it opens on the newest chat, with the
 * others behind the menu button. The header's right side stays the app's own
 * (its bell, its account button); iOS 26 draws the buttons on glass.
 */
export function ChatHome({
  initialThreadId,
  source,
  question,
}: {
  initialThreadId?: string;
  /** The module that chat started in, if it isn't saved yet. */
  source?: string;
  /** From a link (`/a/chat?query=…`): a new chat with this in the field. */
  question?: string;
}) {
  const { colors } = useTheme();
  const threads = useChatThreads();
  const [open, setOpen] = useState<OpenChat | null>(() =>
    initialThreadId ? savedChat(initialThreadId) : question ? newChat() : null,
  );
  const deleteChat = useConfirmDelete((id) => {
    setOpen((now) => (now?.id === id ? newChat() : now));
  });
  const [draft, setDraft] = useState(question ?? "");
  const [listOpen, setListOpen] = useState(false);

  // Chosen once: a chat started elsewhere never replaces the one on screen.
  if (!open && threads.isSuccess) {
    setOpen(savedChat(firstThreadId(threads.data)));
  }

  const show = (id: string | null) => {
    setListOpen(false);
    if (open?.id !== id) setOpen(savedChat(id));
  };

  return (
    <View className="bg-background flex-1">
      <Stack.Screen
        options={{
          title: "Chat",
          headerTransparent: LIQUID_GLASS,
          ...(LIQUID_GLASS
            ? { headerStyle: { backgroundColor: "transparent" } }
            : {}),
          headerShadowVisible: false,
          headerTitleAlign: "center",
          headerTitle: () => <Logo />,
          // Beside the back arrow when the chat was opened from elsewhere.
          headerBackVisible: true,
          headerLeft: () => (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Your chats"
              hitSlop={8}
              className="h-9 w-9 items-center justify-center"
              onPress={() => setListOpen(true)}
            >
              <SymbolView
                name={{ ios: "text.alignleft", android: "menu" }}
                tintColor={colors.text}
                size={22}
              />
            </Pressable>
          ),
        }}
      />
      {open ? (
        <Conversation
          key={open.id}
          chatId={open.id}
          isNew={open.isNew}
          source={open.id === initialThreadId ? source : undefined}
          draft={draft}
          setDraft={setDraft}
          onNewChat={() => show(null)}
          onDelete={() =>
            deleteChat(
              open.id,
              threads.data?.find((t) => t.id === open.id)?.title,
            )
          }
        />
      ) : (
        <View className="flex-1 items-center justify-center p-8">
          {threads.isError ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => void threads.refetch()}
            >
              <Text className="text-center text-[17px]">
                Your chats couldn't load. Tap to try again.
              </Text>
            </Pressable>
          ) : (
            <ActivityIndicator color={colors.text} />
          )}
        </View>
      )}
      <ChatsSheet
        visible={listOpen}
        currentId={open?.id ?? null}
        onClose={() => setListOpen(false)}
        onOpen={show}
        onDelete={deleteChat}
      />
    </View>
  );
}
