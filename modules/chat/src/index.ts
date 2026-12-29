/**
 * Client-safe barrel — react-query hooks shared by web + native.
 */
export {
  useChatThreads,
  useCreateThread,
  useDeleteThread,
  useSendMessage,
  useThreadMessages,
  useChatConfig,
  useStreamMessage,
  type ChatNativeConfig,
  type ChatPaywallNotice,
  type StreamingFetch,
  type StreamTurnState,
} from "./hooks/use-chat";
export {
  parseInline,
  parseMarkdown,
  type InlineSpan,
  type MarkdownBlock,
} from "./markdown-lite";
