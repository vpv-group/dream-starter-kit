"use client";

import { useState } from "react";

import { Button } from "@acme/ui/button";
import { Card, CardHeader, CardTitle } from "@acme/ui/card";
import { Input } from "@acme/ui/input";

import { useAllNotes, useCreateNote } from "../hooks/use-notes";
import { useNotesWorkspace } from "../hooks/use-workspace";

export function NotesPage() {
  const ws = useNotesWorkspace();
  const workspaceId = ws.data?.id;
  const notes = useAllNotes(workspaceId);
  const createNote = useCreateNote();
  const [title, setTitle] = useState("");

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6 p-6">
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!title.trim() || !workspaceId) return;
          void createNote
            .mutateAsync({
              workspaceId,
              title: title.trim(),
              visibility: "private",
            })
            .then(() => setTitle(""));
        }}
      >
        <Input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="New note…"
        />
        <Button
          type="submit"
          disabled={createNote.isPending || !workspaceId}
        >
          Add
        </Button>
      </form>
      <ul className="grid gap-2">
        {notes.data?.map((item) => (
          <li key={item.id}>
            <Card>
              <CardHeader>
                <CardTitle className="text-base">{item.title}</CardTitle>
              </CardHeader>
            </Card>
          </li>
        ))}
      </ul>
    </div>
  );
}