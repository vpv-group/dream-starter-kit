"use client";

import Link from "next/link";

import { Card, CardDescription, CardHeader, CardTitle } from "@acme/ui/card";

import { useNotes } from "../hooks/use-notes";
import { useNotesWorkspace } from "../hooks/use-workspace";

export function NotesWidget() {
  const ws = useNotesWorkspace();
  const notes = useNotes(ws.data?.id, null);
  const rows = (notes.data ?? []).slice(0, 5);
  const count = notes.data?.length ?? 0;

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardDescription>Notes</CardDescription>
        <CardTitle className="text-xl tabular-nums">
          {count} {count === 1 ? "note" : "notes"}
        </CardTitle>
      </CardHeader>
      {rows.length > 0 ? (
        <ul className="border-t px-4 py-2">
          {rows.map((n) => (
            <li key={n.id}>
              <Link
                href={`/a/notes/${n.id}`}
                className="hover:text-foreground text-muted-foreground block truncate py-1 text-sm"
              >
                {n.icon ? `${n.icon} ` : null}
                {n.title}
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-muted-foreground border-t px-4 py-3 text-sm">
          <Link href="/a/notes/new" className="text-foreground underline">
            Create a note
          </Link>
        </p>
      )}
    </Card>
  );
}
