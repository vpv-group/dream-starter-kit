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
import { NotesEditorKit } from "./plate/adapters/notes-editor-kit";
import { NotesSettingsDialog } from "./plate/adapters/notes-settings-dialog";
import { Editor, EditorContainer } from "./plate/components/ui/editor";

export type NotesEditorStyle = "playground" | "editor-ai" | "basic";

export interface NotesEditorProps {
  value: Note["content"];
  onChange?: (value: Note["content"]) => void;
  style?: NotesEditorStyle;
  readOnly?: boolean;
  showAiSettings?: boolean;
  className?: string;
}

const EMPTY: Note["content"] = [{ type: "p", children: [{ text: "" }] }];

const basicPlugins = [BasicBlocksPlugin, BasicMarksPlugin];

/**
 * Notes ↔ Plate adapter. All Potion playground features (AI, Copilot, slash,
 * callout, equation, media, TOC, toolbars, discussions…) come from the
 * vendored `@plate/editor-ai` kits via `NotesEditorKit`. Kit-specific wiring
 * (API routes, @acme/ui theme) lives only under `plate/adapters/`.
 */
export function NotesEditor({
  value,
  onChange,
  style = "playground",
  readOnly,
  showAiSettings = true,
  className,
}: NotesEditorProps) {
  const normalized = React.useMemo(
    () => normalizeStaticValue((value.length ? value : EMPTY) as Value),
    [value],
  );

  const useFullKit = style === "playground" || style === "editor-ai";

  const editor = usePlateEditor(
    {
      plugins: useFullKit ? NotesEditorKit : basicPlugins,
      value: normalized,
      readOnly: !!readOnly,
    },
    [readOnly, useFullKit],
  );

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
          {showAiSettings && useFullKit && !readOnly ? (
            <NotesSettingsDialog />
          ) : null}
        </Plate>
      </TooltipProvider>
    </div>
  );
}
