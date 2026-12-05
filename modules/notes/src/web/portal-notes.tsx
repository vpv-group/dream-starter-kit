"use client";

import Link from "next/link";

import { useNotes } from "../hooks/use-notes";
import { useNotesWorkspace } from "../hooks/use-workspace";

function RecentNotesList({ limit = 8 }: { limit?: number }) {
  const ws = useNotesWorkspace();
  const notes = useNotes(ws.data?.id, null);
  const rows = (notes.data ?? []).slice(0, limit);

  if (notes.isLoading) {
    return <p className="text-muted-foreground text-sm">Loading notes…</p>;
  }

  if (rows.length === 0) {
    return (
      <p className="text-muted-foreground text-sm">
        No notes yet.{" "}
        <Link href="/a/notes/new" className="text-foreground underline">
          Create one
        </Link>
        .
      </p>
    );
  }

  return (
    <ul className="divide-y rounded-md border">
      {rows.map((n) => (
        <li key={n.id}>
          <Link
            href={`/a/notes/${n.id}`}
            className="hover:bg-muted/50 flex items-center gap-2 px-3 py-2.5 text-sm"
          >
            <span className="text-base leading-none">{n.icon ?? "📄"}</span>
            <span className="min-w-0 flex-1 truncate font-medium">
              {n.title}
            </span>
            <span className="text-muted-foreground shrink-0 text-xs">
              {new Date(n.updated_at).toLocaleDateString()}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function PortalNotes() {
  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-medium">Notes</h3>
        <Link
          href="/a/notes"
          className="text-muted-foreground text-sm hover:underline"
        >
          View all
        </Link>
      </div>
      <RecentNotesList />
    </section>
  );
}

export function PortalNotesOverview() {
  const ws = useNotesWorkspace();
  const notes = useNotes(ws.data?.id, null);
  const count = notes.data?.length ?? 0;

  return (
    <section className="space-y-3">
      <h3 className="font-medium">Recent notes</h3>
      <p className="text-muted-foreground text-sm">
        {count} note{count === 1 ? "" : "s"} in your workspace
      </p>
      <RecentNotesList limit={5} />
    </section>
  );
}
