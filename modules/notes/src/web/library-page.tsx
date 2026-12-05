"use client";

import { useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  FilterIcon,
  NotebookIcon,
  PlusIcon,
  SearchIcon,
  SlidersHorizontalIcon,
  UploadIcon,
} from "lucide-react";

import { useSession } from "@acme/api";
import { cn } from "@acme/ui";
import { Button } from "@acme/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@acme/ui/dropdown-menu";
import { Input } from "@acme/ui/input";

import type { NoteViewLayout, ViewConfig } from "../validators/view";
import type { NotesFilterStatus, NotesSortKey } from "./views";
import { useAllNotes, useCreateNote } from "../hooks/use-notes";
import { useCreateView, useViews } from "../hooks/use-views";
import { useNotesWorkspace } from "../hooks/use-workspace";
import { textToPlateValue } from "../validators/note";
import { ARCHIVED_VIEW_LAYOUTS } from "../validators/view";
import { FoldersSidebar } from "./folders-sidebar";
import { NewNoteMenu } from "./new-note-menu";
import { NewViewSheet } from "./new-view-sheet";
import { NoteSidePeek } from "./note-side-peek";
import { NotesViewBody } from "./views";
import { STATUS_OPTIONS } from "./views/helpers";

const ARCHIVED = new Set<string>(ARCHIVED_VIEW_LAYOUTS);

export function NotesLibraryPage() {
  const router = useRouter();
  const params = useSearchParams();
  const folderId = params.get("folder");
  const viewParam = params.get("view");
  const ws = useNotesWorkspace();
  const { user } = useSession();
  const views = useViews(ws.data?.id);
  const notes = useAllNotes(ws.data?.id);
  const createView = useCreateView();
  const createNote = useCreateNote();

  const [query, setQuery] = useState("");
  const [sortKey, setSortKey] = useState<NotesSortKey>("updated");
  const [filterStatus, setFilterStatus] = useState<NotesFilterStatus>("all");
  const [newViewOpen, setNewViewOpen] = useState(false);
  const [peekNoteId, setPeekNoteId] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const archivedViews = useMemo(
    () => (views.data ?? []).filter((v) => ARCHIVED.has(v.layout)),
    [views.data],
  );

  const activeView = useMemo(() => {
    if (viewParam) {
      return archivedViews.find((v) => v.id === viewParam) ?? archivedViews[0];
    }
    return archivedViews[0];
  }, [archivedViews, viewParam]);

  const selectView = (id: string) => {
    const next = new URLSearchParams(params.toString());
    next.set("view", id);
    router.replace(`/a/notes?${next.toString()}`);
  };

  const openInSidePeek = activeView?.config.openIn === "side_peek";

  const selectFolder = (nextFolderId: string | null) => {
    const next = new URLSearchParams(params.toString());
    if (nextFolderId) next.set("folder", nextFolderId);
    else next.delete("folder");
    const qs = next.toString();
    router.replace(qs ? `/a/notes?${qs}` : "/a/notes");
  };

  const onOpenNote = (noteId: string) => {
    if (openInSidePeek) {
      setPeekNoteId(noteId);
      return;
    }
    router.push(`/a/notes/${noteId}`);
  };

  const folderNotes = useMemo(() => {
    const rows = notes.data ?? [];
    if (!folderId) return rows;
    return rows.filter((n) => n.folder_id === folderId);
  }, [notes.data, folderId]);

  const onUpload = async (files: FileList | null) => {
    if (!files || !ws.data?.id) return;
    for (const file of Array.from(files)) {
      if (
        !/\.(md|txt)$/i.test(file.name) &&
        file.type !== "text/plain" &&
        file.type !== "text/markdown"
      ) {
        continue;
      }
      const text = await file.text();
      const title = file.name.replace(/\.(md|txt)$/i, "");
      const note = await createNote.mutateAsync({
        workspaceId: ws.data.id,
        folderId,
        title,
        content: textToPlateValue(text),
      });
      router.push(`/a/notes/${note.id}`);
      break;
    }
  };

  const onCreateView = async (input: {
    name: string;
    layout: NoteViewLayout;
    config: ViewConfig;
  }) => {
    if (!ws.data?.id) return;
    const row = await createView.mutateAsync({
      workspaceId: ws.data.id,
      name: input.name,
      layout: input.layout,
      config: input.config,
    });
    selectView(row.id);
  };

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col p-4 md:p-6">
      <header className="flex flex-col">
        <div className="flex flex-wrap items-start justify-between gap-3 pb-4">
          <div className="flex items-start gap-3">
            <div className="bg-muted flex size-10 items-center justify-center rounded-lg">
              <NotebookIcon className="size-5" />
            </div>
            <div>
              <h1 className="text-2xl font-semibold tracking-tight">Notes</h1>
              <p className="text-muted-foreground text-sm">
                {ws.data?.name ?? "Loading workspace…"}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button type="button" variant="outline" size="sm">
                  <UploadIcon className="size-4" />
                  More
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={() => fileRef.current?.click()}>
                  Upload .md / .txt
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <input
              ref={fileRef}
              type="file"
              accept=".md,.txt,text/plain,text/markdown"
              className="hidden"
              onChange={(e) => void onUpload(e.target.files)}
            />
            <NewNoteMenu workspaceId={ws.data?.id} folderId={folderId} />
          </div>
        </div>

        <div className="-mx-4 flex flex-col gap-3 border-y px-4 py-2 md:-mx-6 md:px-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
            {archivedViews.map((v) => (
              <Button
                key={v.id}
                type="button"
                size="sm"
                variant={activeView?.id === v.id ? "secondary" : "ghost"}
                onClick={() => selectView(v.id)}
                className={cn(
                  "shrink-0",
                  activeView?.id !== v.id && "text-muted-foreground",
                )}
              >
                {v.name}
              </Button>
            ))}
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="size-8 shrink-0"
              onClick={() => setNewViewOpen(true)}
              aria-label="New view"
            >
              <PlusIcon className="size-4" />
            </Button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button type="button" variant="outline" size="sm">
                  <FilterIcon className="size-4" />
                  Filter
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-48">
                <DropdownMenuLabel>Status</DropdownMenuLabel>
                <DropdownMenuRadioGroup
                  value={filterStatus}
                  onValueChange={(v) => setFilterStatus(v as NotesFilterStatus)}
                >
                  <DropdownMenuRadioItem value="all">All</DropdownMenuRadioItem>
                  {STATUS_OPTIONS.map((opt) => (
                    <DropdownMenuRadioItem key={opt.value} value={opt.value}>
                      {opt.label}
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
              </DropdownMenuContent>
            </DropdownMenu>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button type="button" variant="outline" size="sm">
                  <SlidersHorizontalIcon className="size-4" />
                  Sort
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuRadioGroup
                  value={sortKey}
                  onValueChange={(v) => setSortKey(v as NotesSortKey)}
                >
                  <DropdownMenuRadioItem value="updated">
                    Last updated
                  </DropdownMenuRadioItem>
                  <DropdownMenuRadioItem value="title_asc">
                    Sort A to Z
                  </DropdownMenuRadioItem>
                  <DropdownMenuRadioItem value="title_desc">
                    Sort Z to A
                  </DropdownMenuRadioItem>
                  <DropdownMenuRadioItem value="due">
                    Due date
                  </DropdownMenuRadioItem>
                </DropdownMenuRadioGroup>
              </DropdownMenuContent>
            </DropdownMenu>

            <div className="relative w-full min-w-[140px] sm:w-44">
              <SearchIcon className="text-muted-foreground absolute top-1/2 left-2.5 size-4 -translate-y-1/2" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search"
                className="h-8 pl-8"
              />
            </div>
          </div>
        </div>
      </header>

      <div className="mt-4 flex flex-col gap-4 md:flex-row md:items-start">
        <FoldersSidebar
          workspaceId={ws.data?.id}
          activeFolderId={folderId}
          onSelectFolder={selectFolder}
        />
        <div className="min-w-0 flex-1">
          {activeView && ws.data?.id ? (
            <NotesViewBody
              view={activeView}
              notes={folderNotes}
              workspaceId={ws.data.id}
              folderId={folderId}
              searchQuery={query}
              sortKey={sortKey}
              filterStatus={filterStatus}
              currentUserId={user?.id}
              onOpenNote={onOpenNote}
            />
          ) : (
            <p className="text-muted-foreground text-sm">Loading views…</p>
          )}
        </div>
      </div>

      <NewViewSheet
        open={newViewOpen}
        onOpenChange={setNewViewOpen}
        pending={createView.isPending}
        onCreate={onCreateView}
      />
      <NoteSidePeek
        noteId={peekNoteId}
        open={!!peekNoteId}
        onOpenChange={(open) => {
          if (!open) setPeekNoteId(null);
        }}
      />
    </div>
  );
}
