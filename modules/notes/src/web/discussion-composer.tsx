"use client";

import type { Value } from "platejs";
import { useCallback, useEffect, useId, useMemo, useState } from "react";
import { AtSignIcon, PaperclipIcon, ReplyIcon } from "lucide-react";
import { KEYS, NodeApi } from "platejs";
import { ParagraphPlugin, Plate, usePlateEditor } from "platejs/react";

import { cn } from "@acme/ui";
import { Avatar, AvatarFallback, AvatarImage } from "@acme/ui/avatar";
import { Button } from "@acme/ui/button";

import { extractMentionUserIds, plateValueToPlainText } from "../mention-utils";
import { NotesMentionKit } from "./plate/adapters/notes-mention-kit";
import { BasicMarksKit } from "./plate/components/editor/plugins/basic-marks-kit";
import { Editor, EditorContainer } from "./plate/components/ui/editor";
import { ParagraphElement } from "./plate/components/ui/paragraph-node";

export interface ProfileLite {
  id: string;
  display_name?: string | null;
  avatar_url?: string | null;
  deactivated?: boolean;
}

function discussionInitials(name: string) {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
}

export interface DiscussionCommentDraft {
  body: string;
  contentRich: Value;
  mentionedUserIds: string[];
}

export interface DiscussionComposerProps {
  currentUser?: ProfileLite | null;
  placeholder?: string;
  disabled?: boolean;
  autoFocus?: boolean;
  bare?: boolean;
  initialValue?: Value;
  onSubmit?: (draft: DiscussionCommentDraft) => Promise<void> | void;
  className?: string;
}

const EMPTY: Value = [{ type: "p", children: [{ text: "" }] }];

function draftFromValue(value: Value | undefined): DiscussionCommentDraft {
  const contentRich = (value?.length ? value : EMPTY) as Value;
  const body =
    plateValueToPlainText(contentRich) ||
    NodeApi.string({ children: contentRich, type: KEYS.p });
  return {
    body: body.trim(),
    contentRich,
    mentionedUserIds: extractMentionUserIds(contentRich),
  };
}

/** Plate-powered comment/reply field with `@` mentions (NotesMentionKit). */
export function DiscussionComposer({
  currentUser,
  placeholder = "Add a comment...",
  disabled,
  autoFocus,
  bare,
  initialValue,
  onSubmit,
  className,
}: DiscussionComposerProps) {
  const [busy, setBusy] = useState(false);
  const [value, setValue] = useState<Value | undefined>(initialValue);
  const name = currentUser?.display_name?.trim() || "You";
  const composerId = useId();

  const editor = usePlateEditor(
    {
      id: `discussion-composer-${composerId}`,
      plugins: [
        ParagraphPlugin.withComponent(ParagraphElement),
        ...BasicMarksKit,
        ...NotesMentionKit,
      ],
      value: initialValue?.length ? initialValue : EMPTY,
    },
    [composerId],
  );

  useEffect(() => {
    if (!autoFocus) return;
    requestAnimationFrame(() => {
      editor.tf.focus();
    });
  }, [autoFocus, editor]);

  const draft = useMemo(() => draftFromValue(value), [value]);
  const canSend =
    draft.body.length > 0 && !busy && onSubmit != null && !disabled;

  const submit = useCallback(async () => {
    if (!canSend || onSubmit == null) return;
    setBusy(true);
    try {
      await onSubmit(draft);
      editor.tf.reset();
      setValue(EMPTY);
    } finally {
      setBusy(false);
    }
  }, [canSend, draft, editor.tf, onSubmit]);

  const insertMentionTrigger = useCallback(() => {
    editor.tf.focus();
    editor.tf.insertText("@");
  }, [editor]);

  const editorBlock = (
    <Plate
      editor={editor}
      onChange={({ value: next }) => {
        setValue(next);
      }}
    >
      <EditorContainer
        variant="comment"
        className="min-w-0 flex-1 border-0 p-0"
      >
        <Editor
          variant="comment"
          className="min-h-7 px-0 py-1 text-sm"
          placeholder={placeholder}
          autoFocus={autoFocus}
          disabled={Boolean(disabled) || busy || onSubmit == null}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void submit();
            }
          }}
          aria-label={placeholder}
        />
      </EditorContainer>
    </Plate>
  );

  if (bare) {
    return <div className={cn("min-w-0 flex-1", className)}>{editorBlock}</div>;
  }

  return (
    <div
      className={cn(
        "border-input bg-background flex items-start gap-2 rounded-lg border px-2 py-1.5",
        className,
      )}
    >
      <Avatar className="mt-0.5 size-6 shrink-0">
        {currentUser?.avatar_url ? (
          <AvatarImage src={currentUser.avatar_url} alt="" />
        ) : null}
        <AvatarFallback className="text-[10px]">
          {discussionInitials(name)}
        </AvatarFallback>
      </Avatar>
      <div className="min-w-0 flex-1">{editorBlock}</div>
      <div className="text-muted-foreground mt-0.5 flex shrink-0 items-center gap-0.5">
        <Button
          type="button"
          size="icon"
          variant="ghost"
          className="size-7"
          disabled
          aria-label="Attach"
        >
          <PaperclipIcon className="size-3.5" />
        </Button>
        <Button
          type="button"
          size="icon"
          variant="ghost"
          className="size-7"
          disabled={Boolean(disabled) || busy || onSubmit == null}
          aria-label="Mention"
          onClick={insertMentionTrigger}
        >
          <AtSignIcon className="size-3.5" />
        </Button>
        <Button
          type="button"
          size="icon"
          variant="ghost"
          className={cn(
            "size-7 rounded-full",
            canSend
              ? "bg-primary text-primary-foreground hover:bg-primary/90"
              : "",
          )}
          disabled={!canSend}
          aria-label="Send"
          onClick={() => void submit()}
        >
          <ReplyIcon className="size-3.5 rotate-[-90deg]" />
        </Button>
      </div>
    </div>
  );
}
