import { useLocalSearchParams } from "expo-router";

import { ChatHome } from "./chat-home";

/** `/a/chat/[threadId]`: the same screen, opened on one chat. */
export function ChatThreadScreen() {
  const { threadId } = useLocalSearchParams<{ threadId: string }>();
  return <ChatHome key={threadId} initialThreadId={threadId} />;
}
