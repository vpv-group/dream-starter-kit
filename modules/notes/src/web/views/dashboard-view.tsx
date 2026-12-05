"use client";

import { useMemo } from "react";
import { FileTextIcon } from "lucide-react";

import { Card, CardContent, CardHeader, CardTitle } from "@acme/ui/card";

import {
  formatNoteDate,
  noteEffectiveStatus,
  STATUS_OPTIONS,
} from "./helpers";
import type { NotesViewContext } from "./types";

export function DashboardView({ filteredNotes, onOpenNote }: NotesViewContext) {
  const byStatus = useMemo(() => {
    const counts = new Map<string, number>();
    for (const opt of STATUS_OPTIONS) counts.set(opt.value, 0);
    for (const note of filteredNotes) {
      const s = noteEffectiveStatus(note);
      counts.set(s, (counts.get(s) ?? 0) + 1);
    }
    return STATUS_OPTIONS.map((opt) => ({
      ...opt,
      count: counts.get(opt.value) ?? 0,
    }));
  }, [filteredNotes]);

  const maxStatus = Math.max(1, ...byStatus.map((s) => s.count));

  const recent = useMemo(
    () =>
      [...filteredNotes]
        .sort(
          (a, b) =>
            new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime(),
        )
        .slice(0, 5),
    [filteredNotes],
  );

  const dueSoon = useMemo(() => {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    const end = new Date(start);
    end.setDate(end.getDate() + 7);
    return filteredNotes
      .filter((n) => {
        if (!n.due_at) return false;
        const t = new Date(n.due_at);
        return t >= start && t <= end;
      })
      .sort((a, b) => {
        const ad = a.due_at ? new Date(a.due_at).getTime() : 0;
        const bd = b.due_at ? new Date(b.due_at).getTime() : 0;
        return ad - bd;
      })
      .slice(0, 5);
  }, [filteredNotes]);

  return (
    <div className="grid gap-4 md:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle className="text-base font-medium">Total notes</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-3xl font-semibold tabular-nums">
            {filteredNotes.length}
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base font-medium">By status</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {byStatus.map((row) => (
            <div key={row.value} className="flex items-center gap-2 text-sm">
              <span className="w-24 shrink-0 truncate">{row.label}</span>
              <div className="bg-muted h-2 flex-1 overflow-hidden rounded-full">
                <div
                  className="bg-primary h-full rounded-full"
                  style={{ width: `${(row.count / maxStatus) * 100}%` }}
                />
              </div>
              <span className="text-muted-foreground w-6 text-right tabular-nums">
                {row.count}
              </span>
            </div>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base font-medium">Recently updated</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {recent.map((note) => (
            <button
              key={note.id}
              type="button"
              onClick={() => onOpenNote(note.id)}
              className="hover:bg-muted/60 flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm"
            >
              <FileTextIcon className="text-muted-foreground size-4 shrink-0" />
              <span className="min-w-0 flex-1 truncate">{note.title}</span>
              <span className="text-muted-foreground shrink-0 text-xs">
                {formatNoteDate(note.updated_at)}
              </span>
            </button>
          ))}
          {recent.length === 0 ? (
            <p className="text-muted-foreground text-sm">No notes yet.</p>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base font-medium">Due soon</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {dueSoon.map((note) => (
            <button
              key={note.id}
              type="button"
              onClick={() => onOpenNote(note.id)}
              className="hover:bg-muted/60 flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm"
            >
              <span className="min-w-0 flex-1 truncate">{note.title}</span>
              <span className="text-muted-foreground shrink-0 text-xs">
                {formatNoteDate(note.due_at)}
              </span>
            </button>
          ))}
          {dueSoon.length === 0 ? (
            <p className="text-muted-foreground text-sm">Nothing due this week.</p>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}