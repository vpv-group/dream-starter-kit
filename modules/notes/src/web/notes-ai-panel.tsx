"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import {
  FileTextIcon,
  PlusIcon,
  SendIcon,
  SparklesIcon,
  XIcon,
} from "lucide-react";

import { cn } from "@acme/ui";
import { Button } from "@acme/ui/button";
import { Input } from "@acme/ui/input";

export interface NotesAiPanelProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  noteId: string;
  noteTitle: string;
  /** Live markdown of the page, attached as chat context. */
  pageMarkdown: string;
  className?: string;
}

const STARTERS = [
  "Summarize this page",
  "List action items",
  "What decisions are open?",
];

/**
 * Docked Ask AI sidepanel (same streaming UX as Docs Ask AI / admin chat),
 * with the current note markdown attached as thread context.
 */
export function NotesAiPanel({
  open,
  onOpenChange,
  noteId,
  noteTitle,
  pageMarkdown,
  className,
}: NotesAiPanelProps) {
  const [input, setInput] = useState("");
  const [chatKey, setChatKey] = useState(0);
  const markdownRef = useRef(pageMarkdown);
  markdownRef.current = pageMarkdown;
  const titleRef = useRef(noteTitle);
  titleRef.current = noteTitle;
  const noteIdRef = useRef(noteId);
  noteIdRef.current = noteId;

  const transport = useMemo(
    () =>
      new DefaultChatTransport({
        api: "/api/mod/notes/ai/ask",
        prepareSendMessagesRequest({ messages }) {
          return {
            body: {
              messages,
              noteId: noteIdRef.current,
              noteTitle: titleRef.current,
              pageMarkdown: markdownRef.current,
            },
          };
        },
      }),
    // Recreate when chat is reset so threads stay independent.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- chatKey forces fresh transport/session
    [chatKey],
  );

  const { messages, sendMessage, status, setMessages } = useChat({
    transport,
    id: `notes-ai-${noteId}-${chatKey}`,
  });

  useEffect(() => {
    if (!open) return;
    setMessages([]);
  }, [noteId]); // eslint-disable-line react-hooks/exhaustive-deps -- reset on note change only

  if (!open) return null;

  const submit = (text: string) => {
    const value = text.trim();
    if (!value) return;
    setInput("");
    void sendMessage({ role: "user", parts: [{ type: "text", text: value }] });
  };

  const busy = status === "submitted" || status === "streaming";

  return (
    <aside
      className={cn(
        "bg-background flex h-full min-h-full w-full max-w-full shrink-0 flex-col self-stretch border-l md:w-[22rem] lg:w-96",
        className,
      )}
      aria-label="Ask AI"
    >
      <div className="border-border flex h-12 max-h-12 min-h-12 shrink-0 items-center gap-1 overflow-hidden border-b px-3">
        <SparklesIcon className="text-muted-foreground size-4 shrink-0" />
        <h2 className="min-w-0 flex-1 truncate text-sm font-semibold tracking-tight">
          {noteTitle || "Ask AI"}
        </h2>
        <Button
          type="button"
          size="icon"
          variant="ghost"
          className="size-8"
          aria-label="New chat"
          onClick={() => {
            setChatKey((k) => k + 1);
            setMessages([]);
            setInput("");
          }}
        >
          <PlusIcon className="size-4" />
        </Button>
        <Button
          type="button"
          size="icon"
          variant="ghost"
          className="size-8"
          aria-label="Close Ask AI"
          onClick={() => onOpenChange(false)}
        >
          <XIcon className="size-4" />
        </Button>
      </div>

      <div className="border-border border-b px-3 py-2">
        <div className="bg-muted/60 text-muted-foreground inline-flex max-w-full items-center gap-1.5 rounded-full px-2.5 py-1 text-xs">
          <FileTextIcon className="size-3.5 shrink-0" />
          <span className="truncate">{noteTitle || "Untitled"}</span>
        </div>
        <p className="text-muted-foreground mt-1.5 text-[11px] leading-snug">
          This page is attached as markdown context for the chat.
        </p>
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto p-4 text-sm">
        {messages.length === 0 ? (
          <div className="space-y-3">
            <p className="text-muted-foreground">
              Ask anything about this note — answers use the page content as
              context.
            </p>
            <div className="flex flex-col gap-2">
              {STARTERS.map((s) => (
                <button
                  key={s}
                  type="button"
                  className="text-muted-foreground hover:border-foreground/30 hover:text-foreground rounded-md border px-3 py-2 text-left transition-colors"
                  onClick={() => submit(s)}
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((m) => (
            <div key={m.id}>
              <div className="text-muted-foreground mb-1 text-xs font-medium">
                {m.role === "user" ? "You" : "AI"}
              </div>
              <div className="leading-relaxed whitespace-pre-wrap">
                {m.parts
                  .filter((p) => p.type === "text")
                  .map((p) => (p as { text: string }).text)
                  .join("")}
              </div>
            </div>
          ))
        )}
        {busy ? (
          <div className="text-muted-foreground text-xs">Thinking…</div>
        ) : null}
      </div>

      <div className="border-t p-3">
        <form
          className="flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            submit(input);
          }}
        >
          <Input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask about this page…"
            disabled={busy}
          />
          <Button
            type="submit"
            size="icon"
            disabled={!input.trim() || busy}
            aria-label="Send"
          >
            <SendIcon className="size-4" />
          </Button>
        </form>
      </div>
    </aside>
  );
}
