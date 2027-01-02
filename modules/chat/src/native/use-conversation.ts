import { useEffect, useRef, useState } from "react";
import { randomUUID } from "expo-crypto";
import { useChat } from "@ai-sdk/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { DefaultChatTransport } from "ai";

import { useSupabase } from "@acme/api";

import type { LiveDocument } from "../document-stream";
import type { ChatPaywallNotice } from "../index";
import type { ChatMessage, WaitingStatus } from "./types";
import type { SentPhoto } from "./use-photos";
import { ChatRequestError, failureText } from "../chat-errors";
import { readDocumentPart } from "../document-stream";
import { configKey, threadMessagesQuery, threadsKey } from "../hooks/use-chat";
import { approvalsAnswered } from "../parts";
import { CHAT_API, chatFetch, useChatApi } from "./api";
import { documentsKey } from "./use-document";

interface Vote {
  messageId: string;
  isUpvoted: boolean;
}

interface SavedRow {
  id: string;
  role: string;
  content: string;
  parts: unknown;
  created_at: string;
}

/** Saved rows as the AI SDK's messages. Rows from before parts have text. */
function toMessages(rows: readonly SavedRow[]): ChatMessage[] {
  return rows.flatMap((row) =>
    row.role === "user" || row.role === "assistant"
      ? [
          {
            id: row.id,
            role: row.role,
            parts: (Array.isArray(row.parts)
              ? row.parts
              : [{ type: "text", text: row.content }]) as ChatMessage["parts"],
            metadata: { createdAt: row.created_at },
          },
        ]
      : [],
  );
}

/** The live document is redrawn this often while it is written. */
const REDRAW_MS = 80;

/** What was sent last, to give back when the server never took it. */
interface Sent {
  id: string;
  text: string;
  photos: readonly SentPhoto[];
}

/**
 * One chat over the same streaming protocol as the web chat: answers,
 * documents, tool results and approvals. The server saves every turn; the
 * phone's copy is replaced by the saved one when the chat opens and after
 * anything goes wrong.
 */
export function useConversation({
  chatId,
  isNew,
  source,
  modelId,
  onUnsent,
}: {
  chatId: string;
  /** The chat has no saved messages yet; the first one creates it. */
  isNew: boolean;
  /** The module the chat started in, if that was another one. */
  source?: string;
  modelId: string | undefined;
  onUnsent: (text: string, photos: readonly SentPhoto[]) => void;
}) {
  const api = useChatApi();
  const supabase = useSupabase();
  const queryClient = useQueryClient();
  const saved = useQuery({
    ...threadMessagesQuery(supabase, chatId),
    enabled: !isNew,
  });
  // Once something is sent from here, this copy is the newest one.
  const touched = useRef(false);
  const sent = useRef<Sent | null>(null);

  const [live, setLive] = useState<LiveDocument | null>(null);
  const liveNow = useRef<LiveDocument | null>(null);
  const redraw = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [waiting, setWaiting] = useState<WaitingStatus | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [paywall, setPaywall] = useState<ChatPaywallNotice | null>(null);

  const [transport] = useState(
    () =>
      new DefaultChatTransport<ChatMessage>({
        api: `${CHAT_API}/stream`,
        // expo/fetch gives the answer while it is written.
        fetch: chatFetch as unknown as typeof globalThis.fetch,
        headers: api.headers,
        prepareSendMessagesRequest: ({ id, messages, body }) => {
          const last = messages[messages.length - 1];
          return {
            body: {
              ...body,
              id,
              channel: "native",
              ...(source ? { source } : {}),
              // The thread goes back only with an answer to an approval.
              ...(last?.role === "user" ? { message: last } : { messages }),
            },
          };
        },
      }),
  );

  const chat = useChat<ChatMessage>({
    id: chatId,
    generateId: randomUUID,
    messages: toMessages(saved.data ?? []),
    transport,
    throttle: 50,
    sendAutomaticallyWhen: ({ messages }) => approvalsAnswered(messages),
    onData: (part) => {
      if (part.type === "data-waiting-status") {
        setWaiting(part.data);
        return;
      }
      if (part.type === "data-chat-title") {
        void queryClient.invalidateQueries({ queryKey: threadsKey });
        return;
      }
      liveNow.current = readDocumentPart(liveNow.current, part);
      if (part.type === "data-finish" || part.type === "data-suggestion") {
        void queryClient.invalidateQueries({ queryKey: documentsKey });
      }
      redraw.current ??= setTimeout(() => {
        redraw.current = null;
        setLive(liveNow.current);
      }, REDRAW_MS);
    },
    onFinish: ({ isAbort, isError }) => {
      setWaiting(null);
      // Saved by now, so a newer copy may come from elsewhere: the website,
      // or another module that shows the same chat.
      if (!isAbort && !isError) touched.current = false;
      // Read again the next time this chat opens, not now.
      void queryClient.invalidateQueries({
        queryKey: threadMessagesQuery(supabase, chatId).queryKey,
        refetchType: "none",
      });
      void queryClient.invalidateQueries({ queryKey: threadsKey });
      void queryClient.invalidateQueries({ queryKey: configKey });
      void queryClient.invalidateQueries({ queryKey: documentsKey });
    },
  });
  const { error, clearError, setMessages } = chat;
  const busy = chat.status === "submitted" || chat.status === "streaming";

  useEffect(
    () => () => {
      if (redraw.current) clearTimeout(redraw.current);
    },
    [],
  );

  // The saved copy, when it arrives or is newer than the phone's.
  useEffect(() => {
    if (saved.data && !touched.current) setMessages(toMessages(saved.data));
  }, [saved.data, setMessages]);

  const giveBack = useRef(onUnsent);
  useEffect(() => {
    giveBack.current = onUnsent;
  }, [onUnsent]);

  // A turn that failed: show what the server has. A message it never saved
  // (the paywall, no connection, too many requests) goes back to the field.
  useEffect(() => {
    if (!error) return;
    const effect = { ended: false };
    const message = sent.current;
    void (async () => {
      const rows = await queryClient
        .fetchQuery({ ...threadMessagesQuery(supabase, chatId), staleTime: 0 })
        .catch(() => null);
      if (effect.ended) return;
      const unsent = message && !rows?.some((row) => row.id === message.id);
      if (rows) setMessages(toMessages(rows));
      else if (message) {
        setMessages((now) => {
          const at = now.findIndex((m) => m.id === message.id);
          return at < 0 ? now : now.slice(0, at);
        });
      }
      if (unsent) giveBack.current(message.text, message.photos);
      const notAllowed =
        error instanceof ChatRequestError ? error.paywall : null;
      setPaywall(notAllowed);
      setNotice(notAllowed ? null : failureText(error));
      setWaiting(null);
      void queryClient.invalidateQueries({ queryKey: configKey });
      clearError();
    })();
    return () => {
      effect.ended = true;
    };
  }, [error, chatId, clearError, queryClient, setMessages, supabase]);

  const count = chat.messages.length;
  const votesKey = ["chat-votes", chatId];
  const votes = useQuery({
    queryKey: votesKey,
    enabled: count >= 2 && !busy,
    staleTime: 60 * 1000,
    queryFn: () =>
      api.get<Vote[]>(`/vote?chatId=${encodeURIComponent(chatId)}`),
  });
  const vote = useMutation({
    mutationFn: ({ messageId, isUpvoted }: Vote) =>
      api.send("PATCH", "/vote", {
        chatId,
        messageId,
        type: isUpvoted ? "up" : "down",
      }),
    onSuccess: (_, next) =>
      queryClient.setQueryData<Vote[]>(votesKey, (now = []) => [
        ...now.filter((v) => v.messageId !== next.messageId),
        next,
      ]),
    onError: () => setNotice("Your rating wasn't saved. Please try again."),
  });

  function starting(next: Sent | null) {
    touched.current = true;
    sent.current = next;
    liveNow.current = null;
    setLive(null);
    setNotice(null);
    setPaywall(null);
  }
  const body = { selectedChatModel: modelId };

  return {
    messages: chat.messages,
    isLoading: !isNew && saved.isPending && count === 0,
    loadFailed: saved.isError && count === 0,
    reload: () => void saved.refetch(),
    busy,
    live,
    /** Words for a slow start; typing dots are enough before that. */
    waiting:
      waiting && waiting.phase !== "waiting" && waiting.phase !== "thinking"
        ? waiting.message
        : null,
    notice,
    dismissNotice: () => setNotice(null),
    paywall,
    votes: votes.data ?? [],
    vote: (messageId: string, isUpvoted: boolean) =>
      vote.mutate({ messageId, isUpvoted }),
    stop: () => void chat.stop(),

    send(text: string, photos: readonly SentPhoto[] = []) {
      const id = randomUUID();
      starting({ id, text, photos });
      void chat.sendMessage(
        {
          id,
          role: "user",
          metadata: { createdAt: new Date().toISOString() },
          parts: [
            ...photos.map((photo) => ({
              type: "file" as const,
              mediaType: photo.contentType,
              // The server's own field for it, as on the web.
              name: photo.name,
              url: photo.url,
            })),
            ...(text ? [{ type: "text" as const, text }] : []),
          ],
        },
        { body },
      );
    },

    /** Replace a sent message: it and everything after it are written anew. */
    async edit(message: ChatMessage, text: string): Promise<boolean> {
      try {
        await api.send(
          "DELETE",
          `/messages?messageId=${encodeURIComponent(message.id)}`,
        );
      } catch (e) {
        setNotice(failureText(e));
        return false;
      }
      starting({ id: message.id, text, photos: [] });
      setMessages((now) => {
        const at = now.findIndex((m) => m.id === message.id);
        if (at < 0) return now;
        const photos = message.parts.filter((p) => p.type === "file");
        return [
          ...now.slice(0, at),
          {
            ...message,
            metadata: { createdAt: new Date().toISOString() },
            parts: [...photos, { type: "text" as const, text }],
          },
        ];
      });
      void chat.regenerate({ body });
      return true;
    },

    /** Answer an approval card; the chat goes on once all are answered. */
    answer(approvalId: string, approved: boolean) {
      starting(null);
      void chat.addToolApprovalResponse({
        id: approvalId,
        approved,
        ...(approved ? {} : { reason: "The person declined this change" }),
        options: { body },
      });
    },
  };
}

export type ConversationState = ReturnType<typeof useConversation>;
