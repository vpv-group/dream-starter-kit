"use client";

import { FileTextIcon } from "lucide-react";

import { Badge } from "@acme/ui/badge";
import { Card, CardHeader, CardTitle } from "@acme/ui/card";

import {
  noteEffectiveStatus,
  platePreview,
  statusBadgeClass,
  statusLabel,
} from "./helpers";
import type { NotesViewContext } from "./types";

export function GalleryView({
  filteredNotes,
  onOpenNote,
  showIcon,
}: NotesViewContext) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {filteredNotes.map((note) => (
        <Card
          key={note.id}
          className="hover:bg-muted/30 cursor-pointer transition-colors"
          onClick={() => onOpenNote(note.id)}
        >
          <CardHeader className="gap-3">
            <div className="flex items-start justify-between gap-2">
              {showIcon ? (
                <span className="text-3xl leading-none">
                  {note.icon ?? "📄"}
                </span>
              ) : (
                <FileTextIcon className="text-muted-foreground size-8" />
              )}
              {noteEffectiveStatus(note) !== "no_status" ? (
                <Badge
                  variant="secondary"
                  className={statusBadgeClass(noteEffectiveStatus(note))}
                >
                  {statusLabel(noteEffectiveStatus(note))}
                </Badge>
              ) : null}
            </div>
            <CardTitle className="text-base leading-snug">{note.title}</CardTitle>
            {platePreview(note.content, 80) ? (
              <p className="text-muted-foreground line-clamp-2 text-sm">
                {platePreview(note.content, 80)}
              </p>
            ) : null}
          </CardHeader>
        </Card>
      ))}
      {filteredNotes.length === 0 ? (
        <p className="text-muted-foreground col-span-full py-8 text-center text-sm">
          No notes to show.
        </p>
      ) : null}
    </div>
  );
}