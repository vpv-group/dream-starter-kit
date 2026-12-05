"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";

import type { Note } from "../validators/note";
import { NotesEditor } from "./notes-editor";

interface SharedNote {
  title: string;
  content: Note["content"];
  icon: string | null;
  updated_at: string;
}

export function NoteSharePage() {
  const params = useParams();
  const token = typeof params.token === "string" ? params.token : undefined;
  const [note, setNote] = useState<SharedNote | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!token) {
      setError("Invalid link");
      setLoading(false);
      return;
    }
    let cancelled = false;
    void fetch(`/api/mod/notes/share/${encodeURIComponent(token)}`)
      .then(async (res) => {
        if (!res.ok) throw new Error(res.status === 404 ? "Not found" : "Failed");
        const body = (await res.json()) as { note?: SharedNote } & SharedNote;
        const row = body.note ?? body;
        return {
          title: row.title,
          content: row.content as Note["content"],
          icon: row.icon ?? null,
          updated_at: row.updated_at,
        };
      })
      .then((data) => {
        if (!cancelled) setNote(data);
      })
      .catch((e: Error) => {
        if (!cancelled) setError(e.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  if (loading) {
    return (
      <div className="text-muted-foreground flex min-h-[50vh] items-center justify-center text-sm">
        Loading…
      </div>
    );
  }

  if (error || !note) {
    return (
      <div className="flex min-h-[50vh] flex-col items-center justify-center gap-2 p-8 text-center">
        <p className="text-lg font-medium">This link is unavailable</p>
        <p className="text-muted-foreground max-w-md text-sm">
          {error ?? "The note may have been deleted or the link revoked."}
        </p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-8">
      <div className="mb-8 flex items-start gap-3">
        {note.icon ? (
          <span className="text-3xl leading-none">{note.icon}</span>
        ) : null}
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">{note.title}</h1>
          <p className="text-muted-foreground mt-1 text-xs">
            View-only · updated {new Date(note.updated_at).toLocaleString()}
          </p>
        </div>
      </div>
      <NotesEditor value={note.content} readOnly style="basic" />
    </div>
  );
}