"use client";

import * as React from "react";

import { BasicBlocksPlugin, BasicMarksPlugin } from "@platejs/basic-nodes/react";
import { DEFAULT_AI_MODEL } from "@acme/config";
import { cn } from "@acme/ui";
import { normalizeStaticValue, type Value } from "platejs";
import { Plate, PlateContent, usePlateEditor } from "platejs/react";

import type { Note } from "../validators/note";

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

const minimalEditorPlugins = [BasicBlocksPlugin, BasicMarksPlugin];

export function NotesEditor({
  value,
  onChange,
  style = "playground",
  readOnly,
  showAiSettings = false,
  className,
}: NotesEditorProps) {
  void style;
  const normalized = React.useMemo(
    () => normalizeStaticValue((value?.length ? value : EMPTY) as Value),
    [value],
  );

  const editor = usePlateEditor(
    {
      plugins: minimalEditorPlugins,
      value: normalized,
      readOnly: !!readOnly,
    },
    [readOnly],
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
        <PlateContent
          readOnly={readOnly}
          className={cn(
            "min-h-[50vh] w-full cursor-text select-text caret-primary outline-none",
            readOnly && "min-h-[40vh] cursor-default",
          )}
        />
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