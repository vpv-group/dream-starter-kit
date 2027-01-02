import { useLocalSearchParams } from "expo-router";

import { ChatHome } from "./chat-home";

/**
 * `/a/chat`: the newest chat, with the list behind the menu button. A link
 * with `?query=` opens a new chat with that text written, ready to send.
 */
export function ChatListScreen() {
  const { query } = useLocalSearchParams<{ query?: string }>();
  return <ChatHome key={query} question={query} />;
}
