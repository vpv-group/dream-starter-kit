"use client";

import { useId, useRef, useState, useSyncExternalStore } from "react";
import { Lock, Paperclip, Send, X } from "lucide-react";

import { cn } from "@acme/ui";
import { Button } from "@acme/ui/button";
import { Kbd } from "@acme/ui/kbd";
import { Label } from "@acme/ui/label";
import { Switch } from "@acme/ui/switch";
import { Textarea } from "@acme/ui/textarea";
import { toast } from "@acme/ui/toast";

import { fileSize } from "../../format";
import { attachmentProblem } from "../../validators/portal";

const noSubscribe = () => () => undefined;

/**
 * The reply box (ported from one-portal's PromptInput): a growing textarea,
 * optional attachments, ⌘/Ctrl+Enter to send. With `allowInternal` (staff),
 * an "Internal note" switch keeps the message from the client.
 */
export function Composer({
  placeholder,
  maxLength,
  pending,
  disabled,
  allowAttachments,
  allowInternal,
  submitLabel = "Send",
  onSubmit,
}: {
  placeholder: string;
  maxLength: number;
  pending?: boolean;
  disabled?: boolean;
  allowAttachments?: boolean;
  allowInternal?: boolean;
  submitLabel?: string;
  onSubmit: (input: {
    body: string;
    files: File[];
    internal: boolean;
  }) => Promise<unknown>;
}) {
  const [body, setBody] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [internal, setInternal] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const internalId = useId();
  // The shortcut hint names the key this keyboard has (⌘ while rendering
  // on the server, then the browser's own).
  const isMac = useSyncExternalStore(
    noSubscribe,
    () => /Mac|iPhone|iPad/.test(navigator.userAgent),
    () => true,
  );
  const trimmed = body.trim();

  const submit = async () => {
    if (!trimmed || trimmed.length > maxLength || pending || disabled) return;
    try {
      await onSubmit({ body: trimmed, files, internal });
      setBody("");
      setFiles([]);
    } catch {
      // The caller shows the error; keep the draft.
    }
  };

  return (
    <form
      className={cn(
        "bg-card focus-within:ring-ring/40 rounded-xl border p-2 focus-within:ring-2",
        internal && "border-warning/50 bg-warning-subtle/40",
      )}
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <Textarea
        aria-label={placeholder}
        placeholder={placeholder}
        value={body}
        maxLength={maxLength}
        disabled={disabled}
        rows={3}
        className="max-h-72 min-h-20 resize-none border-0 bg-transparent shadow-none focus-visible:ring-0"
        onChange={(e) => setBody(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
            e.preventDefault();
            void submit();
          }
        }}
      />
      {files.length ? (
        <ul className="flex flex-wrap gap-2 px-2 pb-2">
          {files.map((f, i) => (
            <li
              key={`${f.name}-${i}`}
              className="bg-muted flex items-center gap-1.5 rounded-md px-2 py-1 text-xs"
            >
              <Paperclip className="size-3" />
              <span className="max-w-48 truncate">{f.name}</span>
              <span className="text-muted-foreground">{fileSize(f.size)}</span>
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                className="-my-1 -mr-1"
                aria-label={`Remove ${f.name}`}
                onClick={() => setFiles(files.filter((_, j) => j !== i))}
              >
                <X />
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
      <div className="flex flex-wrap items-center gap-2 px-1">
        {allowAttachments ? (
          <>
            <input
              ref={fileInput}
              type="file"
              multiple
              className="hidden"
              onChange={(e) => {
                const picked = Array.from(e.target.files ?? []);
                e.target.value = "";
                const ok = picked.filter((f) => {
                  const problem = attachmentProblem(f);
                  if (problem) toast.error(`${f.name}: ${problem}`);
                  return !problem;
                });
                setFiles((cur) => [...cur, ...ok].slice(0, 10));
              }}
            />
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label="Attach files"
              disabled={disabled}
              onClick={() => fileInput.current?.click()}
            >
              <Paperclip />
            </Button>
          </>
        ) : null}
        {allowInternal ? (
          <div className="flex items-center gap-2">
            <Switch
              id={internalId}
              checked={internal}
              onCheckedChange={setInternal}
            />
            <Label htmlFor={internalId} className="font-normal">
              Internal note
            </Label>
          </div>
        ) : null}
        <span className="text-muted-foreground ml-auto hidden text-xs sm:inline">
          {body.length > maxLength - 400 ? (
            `${body.length}/${maxLength}`
          ) : (
            <>
              <Kbd>{isMac ? "⌘" : "Ctrl"}</Kbd> <Kbd>↵</Kbd> to send
            </>
          )}
        </span>
        <Button
          type="submit"
          size="sm"
          // Right-aligned on phones too, where the shortcut hint is hidden.
          className="max-sm:ml-auto"
          disabled={!trimmed || pending === true || disabled === true}
        >
          {internal ? <Lock /> : <Send />}
          {internal ? "Add note" : submitLabel}
        </Button>
      </div>
    </form>
  );
}
