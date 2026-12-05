"use client";

import type { Value } from "platejs";
import * as React from "react";
import {
  BasicBlocksPlugin,
  BasicMarksPlugin,
} from "@platejs/basic-nodes/react";
import { normalizeStaticValue } from "platejs";
import { Plate, usePlateEditor } from "platejs/react";

import { cn } from "@acme/ui";
import { TooltipProvider } from "@acme/ui/tooltip";

import type { Note } from "../validators/note";
import {
  NotesEditorKit,
  NotesEditorKitLocked,
} from "./plate/adapters/notes-editor-kit";
import { setNotesSuggesting } from "./plate/adapters/notes-suggestion-actions";
import { NotesSettingsDialog } from "./plate/adapters/notes-settings-dialog";
import { NotesToolbarVisibilityProvider } from "./plate/adapters/notes-toolbar-visibility";
import { Editor, EditorContainer } from "./plate/components/ui/editor";

export type NotesEditorStyle = "playground" | "editor-ai" | "basic";

export interface NotesEditorProps {
  value: Note["content"];
  onChange?: (value: Note["content"]) => void;
  style?: NotesEditorStyle;
  readOnly?: boolean;
  /** Hide fixed/floating toolbars (page lock). */
  hideToolbars?: boolean;
  /**
   * Hide only the fixed formatting bar. Selection floating toolbar still
   * appears when text is highlighted.
   */
  hideFixedToolbar?: boolean;
  /** When true, edits are recorded as suggestions (Plate SuggestionPlugin). */
  suggesting?: boolean;
  showAiSettings?: boolean;
  className?: string;
  editorRef?: React.MutableRefObject<ReturnType<typeof usePlateEditor> | null>;
}

const EMPTY: Note["content"] = [{ type: "p", children: [{ text: "" }] }];

const basicPlugins = [BasicBlocksPlugin, BasicMarksPlugin];

/**
 * Notes ↔ Plate adapter. Potion playground features come from the vendored
 * kits via `NotesEditorKit`. Kit wiring lives under `plate/adapters/`.
 */
export function NotesEditor({
  value,
  onChange,
  style = "playground",
  readOnly,
  hideToolbars,
  hideFixedToolbar,
  suggesting = false,
  showAiSettings = true,
  className,
  editorRef,
}: NotesEditorProps) {
  const normalized = React.useMemo(
    () => normalizeStaticValue((value.length ? value : EMPTY) as Value),
    [value],
  );

  const useFullKit = style === "playground" || style === "editor-ai";
  const plugins = !useFullKit
    ? basicPlugins
    : hideToolbars || readOnly
      ? NotesEditorKitLocked
      : NotesEditorKit;

  const editor = usePlateEditor(
    {
      plugins,
      value: normalized,
      readOnly: !!readOnly,
    },
    [readOnly, useFullKit, hideToolbars],
  );

  React.useEffect(() => {
    if (editorRef) editorRef.current = editor;
  }, [editor, editorRef]);

  React.useEffect(() => {
    if (!useFullKit || hideToolbars || readOnly) return;
    setNotesSuggesting(editor as never, suggesting);
  }, [editor, suggesting, useFullKit, hideToolbars, readOnly]);

  const lastExternal = React.useRef<string>("");
  React.useEffect(() => {
    const serialized = JSON.stringify(normalized);
    if (serialized === lastExternal.current) return;
    lastExternal.current = serialized;
    const current = JSON.stringify(editor.children);
    if (current !== serialized) {
      editor.tf.setValue(normalized);
    }
  }, [normalized, editor]);

  return (
    <div className={cn("relative", className)}>
      <TooltipProvider delayDuration={300}>
        <NotesToolbarVisibilityProvider showFixedToolbar={!hideFixedToolbar}>
          <Plate
            editor={editor}
            readOnly={readOnly}
            onChange={({ value: next }) => {
              if (readOnly || !onChange) return;
              lastExternal.current = JSON.stringify(next);
              onChange(next);
            }}
          >
            <EditorContainer>
              <Editor
                variant="demo"
                readOnly={readOnly}
                className={cn(readOnly && "min-h-[40vh] cursor-default")}
              />
            </EditorContainer>
            {showAiSettings && useFullKit && !readOnly && !hideToolbars ? (
              <NotesSettingsDialog />
            ) : null}
          </Plate>
        </NotesToolbarVisibilityProvider>
      </TooltipProvider>
    </div>
  );
}
