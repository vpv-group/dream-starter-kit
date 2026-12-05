"use client";

import * as React from "react";

import { useNoteMentionables } from "../../../hooks/use-note-mentionables";

export interface NotesMentionable {
  key: string;
  text: string;
  avatarUrl?: string | null;
  kind?: "staff" | "partner" | "member";
}

const NotesMentionablesContext = React.createContext<NotesMentionable[]>([]);

/** People available for `@` in the document editor and comment composers. */
export function NotesMentionablesProvider({
  noteId,
  children,
}: {
  noteId: string | undefined;
  children: React.ReactNode;
}) {
  const query = useNoteMentionables(noteId);
  const items = React.useMemo<NotesMentionable[]>(
    () =>
      (query.data ?? []).map((p) => ({
        key: p.id,
        text: p.display_name?.trim() || p.email || "User",
        avatarUrl: p.avatar_url,
        kind: p.kind,
      })),
    [query.data],
  );

  return (
    <NotesMentionablesContext.Provider value={items}>
      {children}
    </NotesMentionablesContext.Provider>
  );
}

export function useNotesMentionables(): NotesMentionable[] {
  return React.useContext(NotesMentionablesContext);
}
