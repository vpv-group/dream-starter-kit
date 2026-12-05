"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import type { Json } from "@acme/api";
import { useSession, useSupabase } from "@acme/api";

import type { Note } from "../validators/note";
import { notesKeys } from "./use-workspace";

export interface NoteVersionRow {
  id: string;
  note_id: string;
  workspace_id: string;
  title: string;
  content: Note["content"];
  icon: string | null;
  cover_url: string | null;
  created_by: string | null;
  created_at: string;
  bookmarked: boolean;
  locked: boolean;
}

export type VersionGroupBy = "1m" | "15m" | "1h" | "bookmarks";

export const notesVersionKeys = {
  all: [...notesKeys.all, "versions"] as const,
  note: (noteId: string | undefined) =>
    [...notesVersionKeys.all, noteId] as const,
};

export function useNoteVersions(noteId: string | undefined) {
  const supabase = useSupabase();
  const { user } = useSession();
  return useQuery({
    queryKey: notesVersionKeys.note(noteId),
    enabled: !!user && !!noteId,
    queryFn: async (): Promise<NoteVersionRow[]> => {
      if (!noteId) return [];
      const { data, error } = await supabase
        .from("mod_notes_versions")
        .select(
          "id, note_id, workspace_id, title, content, icon, cover_url, created_by, created_at, bookmarked, locked",
        )
        .eq("note_id", noteId)
        .order("created_at", { ascending: false })
        .limit(200);
      if (error) throw error;
      return (data ?? []).map((row) => ({
        id: row.id,
        note_id: row.note_id,
        workspace_id: row.workspace_id,
        title: row.title,
        content: (row.content ?? []) as Note["content"],
        icon: row.icon,
        cover_url: row.cover_url,
        created_by: row.created_by,
        created_at: row.created_at,
        bookmarked: !!row.bookmarked,
        locked: !!row.locked,
      }));
    },
  });
}

export function useBookmarkNoteVersion() {
  const supabase = useSupabase();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      versionId: string;
      noteId: string;
      bookmarked: boolean;
    }) => {
      const { error } = await supabase
        .from("mod_notes_versions")
        .update({ bookmarked: input.bookmarked } as never)
        .eq("id", input.versionId);
      if (error) throw error;
    },
    onSuccess: (_r, vars) => {
      void qc.invalidateQueries({
        queryKey: notesVersionKeys.note(vars.noteId),
      });
    },
  });
}

export function useRestoreNoteVersion() {
  const supabase = useSupabase();
  const { user } = useSession();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      noteId: string;
      workspaceId: string;
      version: NoteVersionRow;
      /** Current live note — snapshotted before restore. */
      current: {
        title: string;
        content: Note["content"];
        icon?: string | null;
        coverUrl?: string | null;
      };
    }) => {
      if (!user) throw new Error("Not authenticated");
      // Snapshot the live page first so restore is reversible.
      const { error: snapErr } = await supabase.from("mod_notes_versions").insert({
        note_id: input.noteId,
        workspace_id: input.workspaceId,
        title: input.current.title,
        content: input.current.content as unknown as Json,
        icon: input.current.icon ?? null,
        cover_url: input.current.coverUrl ?? null,
        created_by: user.id,
      } as never);
      if (snapErr) throw snapErr;

      const { error: updErr } = await supabase
        .from("mod_notes_items")
        .update({
          title: input.version.title,
          content: input.version.content as unknown as Json,
          icon: input.version.icon,
          cover_url: input.version.cover_url,
          updated_by: user.id,
          updated_at: new Date().toISOString(),
        } as never)
        .eq("id", input.noteId);
      if (updErr) throw updErr;

      const { error: actErr } = await supabase.from("mod_notes_activity").insert({
        note_id: input.noteId,
        workspace_id: input.workspaceId,
        actor_id: user.id,
        kind: "restored",
      } as never);
      if (actErr) throw actErr;

      // Also keep a snapshot of the restored state.
      const { error: verErr } = await supabase.from("mod_notes_versions").insert({
        note_id: input.noteId,
        workspace_id: input.workspaceId,
        title: input.version.title,
        content: input.version.content as unknown as Json,
        icon: input.version.icon,
        cover_url: input.version.cover_url,
        created_by: user.id,
      } as never);
      if (verErr) throw verErr;
    },
    onSuccess: (_r, vars) => {
      void qc.invalidateQueries({ queryKey: notesKeys.all });
      void qc.invalidateQueries({
        queryKey: notesVersionKeys.note(vars.noteId),
      });
    },
  });
}

export interface VersionListEntry {
  /** Representative version id (newest in the bucket). */
  id: string;
  createdAt: string;
  authorIds: string[];
  versionIds: string[];
  bookmarked: boolean;
  locked: boolean;
  /** Newest snapshot in this bucket. */
  version: NoteVersionRow;
}

const GROUP_MS: Record<Exclude<VersionGroupBy, "bookmarks">, number> = {
  "1m": 60_000,
  "15m": 15 * 60_000,
  "1h": 60 * 60_000,
};

/** Bucket versions for the sidebar list (Notion-style group by). */
export function groupNoteVersions(
  versions: NoteVersionRow[],
  groupBy: VersionGroupBy,
): VersionListEntry[] {
  if (groupBy === "bookmarks") {
    return versions
      .filter((v) => v.bookmarked)
      .map((v) => ({
        id: v.id,
        createdAt: v.created_at,
        authorIds: v.created_by ? [v.created_by] : [],
        versionIds: [v.id],
        bookmarked: true,
        locked: v.locked,
        version: v,
      }));
  }

  const windowMs = GROUP_MS[groupBy];
  const buckets = new Map<number, NoteVersionRow[]>();
  for (const v of versions) {
    const t = new Date(v.created_at).getTime();
    const key = Math.floor(t / windowMs);
    const list = buckets.get(key) ?? [];
    list.push(v);
    buckets.set(key, list);
  }

  const entries: VersionListEntry[] = [];
  for (const list of buckets.values()) {
    list.sort(
      (a, b) =>
        new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
    );
    const newest = list[0]!;
    const authors = new Set<string>();
    for (const v of list) {
      if (v.created_by) authors.add(v.created_by);
    }
    entries.push({
      id: newest.id,
      createdAt: newest.created_at,
      authorIds: [...authors],
      versionIds: list.map((v) => v.id),
      bookmarked: list.some((v) => v.bookmarked),
      locked: list.some((v) => v.locked),
      version: newest,
    });
  }

  entries.sort(
    (a, b) =>
      new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  );
  return entries;
}

export function formatVersionWhen(iso: string, now = new Date()): string {
  const d = new Date(iso);
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  const time = d.toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  });
  if (sameDay) return `Today at ${time}`;
  return (
    d.toLocaleDateString(undefined, {
      month: "long",
      day: "numeric",
      year: "numeric",
    }) + ` at ${time}`
  );
}
