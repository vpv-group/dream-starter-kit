"use client";

import { useMemo } from "react";

import type { Note, NoteStatus } from "../../validators/note";
import type { NoteView, ViewConfig } from "../../validators/view";
import { platePreview } from "./helpers";
import { BoardView } from "./board-view";
import { CalendarView } from "./calendar-view";
import { ChartView } from "./chart-view";
import { DashboardView } from "./dashboard-view";
import { FeedView } from "./feed-view";
import { GalleryView } from "./gallery-view";
import { ListView } from "./list-view";
import { TableView } from "./table-view";
import { TimelineView } from "./timeline-view";
import type { NotesViewContext } from "./types";

export type NotesSortKey = "updated" | "title" | "due";
export type NotesFilterStatus = "all" | NoteStatus;

export interface NotesViewBodyProps {
  view: NoteView;
  notes: Note[];
  workspaceId: string;
  folderId: string | null;
  searchQuery: string;
  sortKey: NotesSortKey;
  filterStatus: NotesFilterStatus;
  currentUserId?: string;
  onOpenNote: (noteId: string) => void;
}

export function NotesViewBody({
  view,
  notes,
  workspaceId,
  folderId,
  searchQuery,
  sortKey,
  filterStatus,
  currentUserId,
  onOpenNote,
}: NotesViewBodyProps) {
  const config: ViewConfig = view.config;
  const showIcon = config.showPageIcon !== false;

  const filteredNotes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    let rows = notes;
    if (filterStatus !== "all") {
      rows = rows.filter((n) => (n.status ?? "no_status") === filterStatus);
    }
    if (q) {
      rows = rows.filter(
        (n) =>
          n.title.toLowerCase().includes(q) ||
          platePreview(n.content, 500).toLowerCase().includes(q),
      );
    }
    const sorted = [...rows];
    sorted.sort((a, b) => {
      if (sortKey === "title") {
        return a.title.localeCompare(b.title);
      }
      if (sortKey === "due") {
        const ad = a.due_at ? new Date(a.due_at).getTime() : Infinity;
        const bd = b.due_at ? new Date(b.due_at).getTime() : Infinity;
        return ad - bd;
      }
      return (
        new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime()
      );
    });
    return sorted;
  }, [notes, searchQuery, sortKey, filterStatus]);

  const ctx: NotesViewContext = {
    notes,
    filteredNotes,
    workspaceId,
    folderId,
    config,
    currentUserId,
    onOpenNote,
    showIcon,
  };

  switch (view.layout) {
    case "table":
      return <TableView {...ctx} />;
    case "board":
      return <BoardView {...ctx} />;
    case "timeline":
      return <TimelineView {...ctx} />;
    case "calendar":
      return <CalendarView {...ctx} />;
    case "gallery":
      return <GalleryView {...ctx} />;
    case "chart":
      return <ChartView {...ctx} />;
    case "feed":
      return <FeedView {...ctx} />;
    case "dashboard":
      return <DashboardView {...ctx} />;
    case "list":
    default:
      return <ListView {...ctx} />;
  }
}