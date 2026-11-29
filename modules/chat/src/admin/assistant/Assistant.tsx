"use client";

import type { UIMessage } from "ai";
import { useEffect, useRef, useState } from "react";
import { useChat } from "@ai-sdk/react";
import { Banner, Popup, PopupList } from "@payloadcms/ui";
import { DefaultChatTransport } from "ai";
import { Streamdown } from "streamdown";

import type { AdminAssistantProps } from "@acme/mod-kit/admin";

import type { Attachment } from "./Composer";
import type { ToolPartData } from "./ToolPart";
import { API, chatConfig, loadMessages, vote } from "./api";
import { Composer } from "./Composer";
import { Conversations } from "./Conversations";
import {
  AssistantMark,
  ChevronDownIcon,
  CloseIcon,
  CollapseIcon,
  CopyIcon,
  ExpandIcon,
  HistoryIcon,
  NewChatIcon,
  SlidersIcon,
  ThumbDownIcon,
  ThumbUpIcon,
} from "./icons";
import { ToolPart } from "./ToolPart";

import "./assistant.css";

const newId = () => crypto.randomUUID();

const STARTERS = [
  "What needs my attention?",
  "Draft a post about our latest update",
  "Which push notifications are scheduled?",
];

/** The model picked in the panel's settings (one assistant per page). */
let selectedModel: string | null = null;

const transport = new DefaultChatTransport({
  api: `${API}/assistant`,
  prepareSendMessagesRequest({ id, messages }) {
    const last = messages.at(-1);
    // An approval answer continues the assistant's turn; a new message
    // (even in a thread with past answers) starts one.
    const approval = last?.role !== "user";
    return {
      body: {
        id,
        ...(approval ? { messages } : { message: last }),
        ...(selectedModel ? { selectedChatModel: selectedModel } : {}),
      },
    };
  },
});

interface PickerModel {
  id: string;
  name: string;
}

/** True once every pending change has an answer (send the turn on). */
function answeredAllApprovals(messages: UIMessage[]): boolean {
  const last = messages.at(-1);
  if (last?.role !== "assistant") return false;
  const parts = last.parts as { state?: string }[];
  return (
    parts.some((p) => p.state === "approval-responded") &&
    !parts.some((p) => p.state === "approval-requested")
  );
}

function textOf(message: UIMessage): string {
  return message.parts
    .filter((p): p is { type: "text"; text: string } => p.type === "text")
    .map((p) => p.text)
    .join("\n");
}

function HeaderButton({
  className,
  label,
  onClick,
  children,
}: {
  className?: string;
  label: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      aria-label={label}
      className={`mod-chat-assistant__icon-btn mod-chat-assistant__icon-btn--round${className ? ` ${className}` : ""}`}
      data-tooltip={label}
      onClick={onClick}
      type="button"
    >
      {children}
    </button>
  );
}

function Feedback({ chatId, message }: { chatId: string; message: UIMessage }) {
  const [given, setGiven] = useState<"up" | "down" | null>(null);
  const [copied, setCopied] = useState(false);
  const send = (type: "up" | "down") => {
    setGiven(type);
    void vote(chatId, message.id, type).catch(() => setGiven(null));
  };
  return (
    <div className="mod-chat-assistant__feedback">
      <button
        aria-label={copied ? "Copied" : "Copy"}
        className="mod-chat-assistant__icon-btn mod-chat-assistant__icon-btn--small"
        data-tooltip={copied ? "Copied" : "Copy"}
        onClick={() => {
          void navigator.clipboard.writeText(textOf(message)).then(() => {
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          });
        }}
        type="button"
      >
        <CopyIcon />
      </button>
      <button
        aria-label="Good response"
        aria-pressed={given === "up"}
        className="mod-chat-assistant__icon-btn mod-chat-assistant__icon-btn--small"
        data-tooltip="Good response"
        onClick={() => send("up")}
        type="button"
      >
        <ThumbUpIcon />
      </button>
      <button
        aria-label="Bad response"
        aria-pressed={given === "down"}
        className="mod-chat-assistant__icon-btn mod-chat-assistant__icon-btn--small"
        data-tooltip="Bad response"
        onClick={() => send("down")}
        type="button"
      >
        <ThumbDownIcon />
      </button>
    </div>
  );
}

/**
 * AI Chat's admin assistant: the panel the kit docks to the right of
 * /admin (manifest `admin.assistant`). A conversation with the site's AI
 * model that can use the kit's MCP tools as the signed-in staff member;
 * every change waits for Confirm. Conversations are the person's chat
 * threads, so they show in /a/chat too.
 */
export function Assistant(props: Record<string, unknown>) {
  // The kit's dock passes AdminAssistantProps; admin parts are typed loosely
  // (registry.admin.generated), so narrow here.
  const { expanded, onClose, onToggleExpand, request } =
    props as unknown as AdminAssistantProps;
  const [chatId, setChatId] = useState(newId);
  const [title, setTitle] = useState<string | null>(null);
  const [view, setView] = useState<"chat" | "conversations">("chat");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [transcription, setTranscription] = useState(false);
  const [models, setModels] = useState<PickerModel[]>([]);
  const [model, setModel] = useState<string | null>(null);
  /** A Home message to send once its new chat is in place. */
  const [pending, setPending] = useState<{ id: number; text: string } | null>(
    null,
  );
  const [handledId, setHandledId] = useState(0);
  const sentPending = useRef(0);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    selectedModel = model;
  }, [model]);

  // Requests from the dock (Home's composer, Recents), taken once each.
  // Adjusted while rendering, React's pattern for state from a prop.
  if (request && request.id > handledId) {
    setHandledId(request.id);
    if (request.view === "conversations") {
      setView("conversations");
    } else if (request.message) {
      setChatId(newId());
      setTitle(null);
      setView("chat");
      setPending({ id: request.id, text: request.message });
    }
  }

  const {
    messages,
    sendMessage,
    setMessages,
    status,
    stop,
    error,
    clearError,
    addToolApprovalResponse,
  } = useChat({
    id: chatId,
    // The route stores ids as UUIDs (like the vendored chat client).
    generateId: newId,
    transport,
    sendAutomaticallyWhen: ({ messages: m }) => answeredAllApprovals(m),
    onData: (part) => {
      if (part.type === "data-chat-title" && typeof part.data === "string") {
        setTitle(part.data);
      }
    },
  });

  const busy = status === "submitted" || status === "streaming";

  useEffect(() => {
    void chatConfig()
      .then((c) => setTranscription(c.transcriptionEnabled))
      .catch(() => undefined);
    void fetch(`${API}/models`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { models?: PickerModel[]; defaultModel?: string } | null) => {
        if (!d?.models) return;
        setModels(d.models);
        setModel((m) => m ?? d.defaultModel ?? null);
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [messages, status]);

  const startNew = () => {
    void stop();
    setChatId(newId());
    setTitle(null);
    setMessages([]);
    setLoadError(null);
    clearError();
    setView("chat");
  };

  const send = (text: string, files: Attachment[] = []) => {
    clearError();
    void sendMessage({
      role: "user",
      parts: [
        ...files.map((f) => ({
          type: "file" as const,
          mediaType: f.contentType,
          name: f.name,
          url: f.url,
        })),
        ...(text ? [{ type: "text" as const, text }] : []),
      ],
    });
  };

  useEffect(() => {
    if (!pending || sentPending.current === pending.id) return;
    // A tick later, so React's development remount can't abort it.
    const timer = setTimeout(() => {
      sentPending.current = pending.id;
      send(pending.text);
    }, 0);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pending, chatId]);

  const open = async (id: string, threadTitle: string) => {
    void stop();
    setLoadError(null);
    try {
      const loaded = await loadMessages(id);
      setChatId(id);
      setTitle(threadTitle);
      setMessages(loaded);
      setView("chat");
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Couldn't open it");
    }
  };

  const expandButton = (
    <HeaderButton
      className="mod-chat-assistant__expand"
      label={expanded ? "Collapse" : "Expand"}
      onClick={onToggleExpand}
    >
      {expanded ? <CollapseIcon /> : <ExpandIcon />}
    </HeaderButton>
  );
  const closeButton = (
    <HeaderButton label="Close" onClick={onClose}>
      <CloseIcon />
    </HeaderButton>
  );

  const root = `mod-chat-assistant${expanded ? " mod-chat-assistant--expanded" : ""}`;

  if (view === "conversations") {
    return (
      <div className={root}>
        <Conversations
          activeId={messages.length > 0 ? chatId : null}
          onBack={() => setView("chat")}
          onNew={startNew}
          onOpen={(t) => void open(t.id, t.title)}
        />
      </div>
    );
  }

  const empty = messages.length === 0;
  const firstAt = (messages[0]?.metadata as { createdAt?: string } | undefined)
    ?.createdAt;
  const lastAssistant = [...messages]
    .reverse()
    .find((m) => m.role === "assistant");

  return (
    <div className={root}>
      <header className="mod-chat-assistant__header">
        <span className="mod-chat-assistant__header-start">
          {empty ? (
            <button
              className="mod-chat-assistant__pill-btn"
              onClick={() => setView("conversations")}
              type="button"
            >
              <HistoryIcon /> Recents
            </button>
          ) : (
            <button
              aria-label={`${title ?? "New chat"}: show conversations`}
              className="mod-chat-assistant__title-btn"
              onClick={() => setView("conversations")}
              type="button"
            >
              <span className="mod-chat-assistant__title-text">
                {title ?? "New chat"}
              </span>
              <ChevronDownIcon />
            </button>
          )}
        </span>
        <span className="mod-chat-assistant__header-end">
          {empty ? (
            <Popup
              button={
                <span
                  aria-label="Assistant settings"
                  className="mod-chat-assistant__icon-btn mod-chat-assistant__icon-btn--round"
                  data-tooltip="Settings"
                >
                  <SlidersIcon />
                </span>
              }
              buttonType="custom"
              horizontalAlign="right"
              id="chat-assistant-settings"
              render={({ close }) => (
                <div className="mod-chat-assistant__settings">
                  <p className="mod-chat-assistant__settings-label">Model</p>
                  <PopupList.ButtonGroup>
                    {models.map((m) => (
                      <PopupList.Button
                        active={m.id === model}
                        key={m.id}
                        onClick={() => {
                          setModel(m.id);
                          close();
                        }}
                      >
                        {m.name}
                      </PopupList.Button>
                    ))}
                  </PopupList.ButtonGroup>
                  <a
                    className="mod-chat-assistant__settings-link"
                    href="/admin/globals/mod-chat-settings"
                  >
                    AI Chat Settings
                  </a>
                </div>
              )}
              size="medium"
              verticalAlign="bottom"
            />
          ) : (
            <HeaderButton label="New chat" onClick={startNew}>
              <NewChatIcon />
            </HeaderButton>
          )}
          {expandButton}
          {closeButton}
        </span>
      </header>

      <div className="mod-chat-assistant__scroll">
        <div className="mod-chat-assistant__column">
          {loadError ? <Banner type="error">{loadError}</Banner> : null}
          {empty ? (
            <div className="mod-chat-assistant__empty">
              <AssistantMark size={36} />
              <h2>Where should we begin?</h2>
              <div className="mod-chat-assistant__starters">
                {STARTERS.map((s) => (
                  <button
                    className="mod-chat-assistant__pill-btn"
                    key={s}
                    onClick={() => send(s)}
                    type="button"
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <>
              {firstAt ? (
                <p className="mod-chat-assistant__time">
                  {new Date(firstAt).toLocaleTimeString(undefined, {
                    hour: "numeric",
                    minute: "2-digit",
                  })}
                </p>
              ) : null}
              {messages.map((message) => (
                <div
                  className={`mod-chat-assistant__message mod-chat-assistant__message--${message.role}`}
                  key={message.id}
                >
                  {message.parts.map((part, i) => {
                    if (part.type === "text") {
                      return message.role === "user" ? (
                        <p className="mod-chat-assistant__bubble" key={i}>
                          {part.text}
                        </p>
                      ) : part.text.trim() ? (
                        <div className="mod-chat-assistant__reply" key={i}>
                          <Streamdown linkSafety={{ enabled: false }}>
                            {part.text}
                          </Streamdown>
                        </div>
                      ) : null;
                    }
                    if (part.type === "file") {
                      return (
                        <p className="mod-chat-assistant__file" key={i}>
                          {(part as { filename?: string; name?: string })
                            .filename ??
                            (part as { name?: string }).name ??
                            "Image"}
                        </p>
                      );
                    }
                    if (part.type.startsWith("tool-")) {
                      return (
                        <div className="mod-chat-assistant__tool-wrap" key={i}>
                          <ToolPart
                            onRespond={(approvalId, approved) =>
                              void addToolApprovalResponse({
                                id: approvalId,
                                approved,
                              })
                            }
                            part={part as unknown as ToolPartData}
                          />
                        </div>
                      );
                    }
                    return null;
                  })}
                  {message.role === "assistant" &&
                  message.id === lastAssistant?.id &&
                  !busy &&
                  textOf(message).trim() ? (
                    <Feedback chatId={chatId} message={message} />
                  ) : null}
                </div>
              ))}
              {status === "submitted" ? (
                <p className="mod-chat-assistant__thinking">Thinking…</p>
              ) : null}
              {error ? (
                <Banner type="error">
                  {error.message || "Something went wrong. Try again."}
                </Banner>
              ) : null}
            </>
          )}
          <div ref={end} />
        </div>
      </div>

      <div className="mod-chat-assistant__footer">
        <div className="mod-chat-assistant__column">
          <Composer
            autoFocus
            busy={busy}
            onStop={() => void stop()}
            onSubmit={send}
            transcription={transcription}
          />
        </div>
      </div>
    </div>
  );
}
