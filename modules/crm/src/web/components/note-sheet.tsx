"use client";

import { useState } from "react";
import { StickyNote } from "lucide-react";

import { Button } from "@acme/ui/button";
import { Input } from "@acme/ui/input";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@acme/ui/sheet";
import { Textarea } from "@acme/ui/textarea";
import { toast } from "@acme/ui/toast";
import { ToggleGroup, ToggleGroupItem } from "@acme/ui/toggle-group";

import type { CrmRow } from "../../hooks/use-crm";
import { str } from "../../data/format";
import { messageOf, useSaveRecord } from "../../hooks/use-crm";
import { Markdown } from "./markdown";

export type NoteLinks = Partial<
  Record<"account_id" | "contact_id" | "lead_id" | "opportunity_id", string>
>;

function NoteSheetInner({
  open,
  onOpenChange,
  note,
  links,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  note?: CrmRow | null;
  links?: NoteLinks;
}) {
  const save = useSaveRecord("note");
  const [title, setTitle] = useState(str(note?.title, ""));
  const [body, setBody] = useState(str(note?.body, ""));
  const [mode, setMode] = useState<"write" | "preview">(
    note ? "preview" : "write",
  );

  const submit = () => {
    if (!title.trim()) {
      toast.error("Give the note a title.");
      return;
    }
    save.mutate(
      {
        id: note?.id,
        values: { title: title.trim(), body, ...(note ? {} : links) },
      },
      {
        onSuccess: () => {
          toast.success("Note saved.");
          onOpenChange(false);
        },
        onError: (e) => toast.error(messageOf(e)),
      },
    );
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="flex w-full flex-col gap-0 sm:max-w-xl">
        <SheetHeader className="border-b">
          <SheetTitle className="text-muted-foreground flex items-center gap-2 text-sm font-normal">
            <StickyNote className="size-4" />
            {note ? "Note" : "New note"}
          </SheetTitle>
          <SheetDescription className="sr-only">
            Write a note in Markdown.
          </SheetDescription>
        </SheetHeader>
        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-6">
          <Input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Untitled note"
            aria-label="Title"
            maxLength={255}
            className="h-auto border-0 px-0 text-2xl font-semibold shadow-none focus-visible:ring-0"
          />
          <ToggleGroup
            type="single"
            size="sm"
            variant="outline"
            value={mode}
            onValueChange={(v) => v && setMode(v as "write" | "preview")}
            className="justify-start"
          >
            <ToggleGroupItem value="write">Write</ToggleGroupItem>
            <ToggleGroupItem value="preview">Preview</ToggleGroupItem>
          </ToggleGroup>
          {mode === "write" ? (
            <Textarea
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder={
                "What happened? Markdown works: # headings, - lists, **bold**."
              }
              aria-label="Body"
              className="min-h-72 flex-1 font-mono text-sm"
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) submit();
              }}
            />
          ) : (
            <div className="min-h-72">
              {body.trim() ? (
                <Markdown source={body} />
              ) : (
                <p className="text-muted-foreground text-sm">
                  Nothing to preview.
                </p>
              )}
            </div>
          )}
        </div>
        <SheetFooter className="flex-row justify-between border-t">
          <span className="text-muted-foreground self-center text-xs">
            Exports to Salesforce and HubSpot as a note on the linked records.
          </span>
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button onClick={submit} disabled={save.isPending}>
              {save.isPending ? "Saving…" : "Save"}
            </Button>
          </div>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}

/** Remounts per opened note so the editor starts from that note's text. */
export function NoteSheet(props: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  note?: CrmRow | null;
  links?: NoteLinks;
}) {
  return (
    <NoteSheetInner
      key={props.open ? (props.note?.id ?? "new") : "closed"}
      {...props}
    />
  );
}
