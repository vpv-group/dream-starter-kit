"use client";

import Link from "next/link";
import { HeartIcon } from "lucide-react";

import { Avatar, AvatarFallback } from "@acme/ui/avatar";
import { Button } from "@acme/ui/button";
import { Card, CardContent, CardHeader } from "@acme/ui/card";
import { Input } from "@acme/ui/input";

import { formatNoteDate, initialsFromUserId, platePreview } from "./helpers";
import type { NotesViewContext } from "./types";

export function FeedView({
  filteredNotes,
  currentUserId,
  onOpenNote,
}: NotesViewContext) {
  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-4">
      {filteredNotes.map((note) => {
        const author = initialsFromUserId(note.created_by, currentUserId);
        return (
          <Card key={note.id} className="gap-0 py-4">
            <CardHeader className="flex flex-row items-center gap-3 pb-2">
              <Avatar className="size-9">
                <AvatarFallback className="text-xs">
                  {author === "You" ? "YO" : author}
                </AvatarFallback>
              </Avatar>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium">{author}</p>
                <p className="text-muted-foreground text-xs">
                  {formatNoteDate(note.updated_at)}
                </p>
              </div>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              <button
                type="button"
                onClick={() => onOpenNote(note.id)}
                className="text-left"
              >
                <h3 className="text-base font-semibold">{note.title}</h3>
                {platePreview(note.content) ? (
                  <p className="text-muted-foreground mt-1 text-sm">
                    {platePreview(note.content)}
                  </p>
                ) : null}
              </button>
              <ReactionStub />
              <Link
                href={`/a/notes/${note.id}#discussions`}
                className="w-full"
              >
                <Input
                  readOnly
                  placeholder="Add a comment…"
                  className="cursor-pointer"
                />
              </Link>
            </CardContent>
          </Card>
        );
      })}
      {filteredNotes.length === 0 ? (
        <p className="text-muted-foreground py-8 text-center text-sm">
          Nothing in this feed yet.
        </p>
      ) : null}
    </div>
  );
}

function ReactionStub() {
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      className="text-muted-foreground w-fit gap-1.5 px-2"
      onClick={() => {
        /* reaction stub */
      }}
    >
      <HeartIcon className="size-4" />
      React
    </Button>
  );
}