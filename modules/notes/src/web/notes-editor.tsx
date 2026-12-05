"use client";

import * as React from "react";

import { DEFAULT_AI_MODEL } from "@acme/config";
import { normalizeStaticValue, type Value } from "platejs";
import { Plate, usePlateEditor } from "platejs/react";

import type { Note } from "../validators/note";
import { BaseEditorKit } from "./plate/components/editor/editor-base-kit";
import { EditorKit } from "./plate/components/editor/editor-kit";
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

function kitForStyle(style: NotesEditorStyle) {
  if (style === "basic") return BaseEditorKit;
  return EditorKit;
}

export function NotesEditor({
  value,
  onChange,
  style = "playground",
  readOnly,
  showAiSettings = false,
  className,
}: NotesEditorProps) {
  const plugins = React.useMemo(() => kitForStyle(style), [style]);
  const normalized = React.useMemo(
    () => normalizeStaticValue((value?.length ? value : EMPTY) as Value),
    [value],
  );

  const editor = usePlateEditor(
    {
      plugins,
      value: normalized,
      readOnly: !!readOnly,
    },
    [style, readOnly],
  );

  const lastExternal = React.useRef<string>("");
  React.useEffect(() => {
    const serialized = JSON.stringify(normalized);
    if (serialized === lastExternal.current) return;
    lastExternal.current = serialized;
    const current = JSON.stringify(editor.children);
    if (current !== serialized) {
      editor.tf.reset({ value: normalized });
    }
  }, [normalized, editor]);

  const variant = readOnly ? "fullWidth" : "default";

  return (
    <div className={className}>
      <Plate
        editor={editor}
        readOnly={readOnly}
        onChange={({ value: next }) => {
          if (readOnly || !onChange) return;
          lastExternal.current = JSON.stringify(next);
          onChange(next as Note["content"]);
        }}
      >
        <EditorContainer
          variant={readOnly ? "default" : undefined}
          className={readOnly ? "min-h-[40vh]" : "min-h-[50vh]"}
        >
          <Editor
            variant={variant}
            readOnly={readOnly}
            disabled={readOnly}
          />
        </EditorContainer>
        {showAiSettings && style === "editor-ai" ? (
          <p className="text-muted-foreground fixed right-4 bottom-4 z-40 max-w-xs rounded-md border bg-background/95 p-2 text-xs shadow-sm">
            AI uses the gateway model{" "}
            <code className="font-mono">{DEFAULT_AI_MODEL}</code>.
          </p>
        ) : null}
      </Plate>
    </div>
  );
}