/**
 * Client-safe barrel — react-query hooks shared by web + native.
 */
export {
  useChatThreads,
  useCreateThread,
  useDeleteThread,
  useSendMessage,
  useThreadMessages,
  threadMessagesQuery,
  threadsKey,
  useChatConfig,
  type ChatNativeConfig,
  type ChatPaywallNotice,
} from "./hooks/use-chat";
// For a module that shows the chat in a place of its own.
export { ChatRequestError, failureText, requestError } from "./chat-errors";
export { messageItems, readableName, type MessageItem } from "./parts";
export {
  parseInline,
  parseMarkdown,
  type InlineSpan,
  type MarkdownBlock,
} from "./markdown-lite";
