import { useLocalSearchParams } from "expo-router";

import { ChatHome } from "./chat-home";

/**
 * `/a/chat/[threadId]`: the same screen, opened on one chat. Another
 * module adds `?source=<its name>` for a chat with nothing in it yet, so the
 * first message written here still creates it as that module's.
 */
export function ChatThreadScreen() {
  const { threadId, source } = useLocalSearchParams<{
    threadId: string;
    source?: string;
  }>();
  return <ChatHome key={threadId} initialThreadId={threadId} source={source} />;
}
