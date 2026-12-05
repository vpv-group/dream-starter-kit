"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  FileTextIcon,
  FolderIcon,
  FolderPlusIcon,
  MoreHorizontalIcon,
  SearchIcon,
  UploadIcon,
} from "lucide-react";

import { Button } from "@acme/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@acme/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@acme/ui/dropdown-menu";
import { Input } from "@acme/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@acme/ui/table";

import { useCreateFolder, useDeleteFolder, useFolders } from "../hooks/use-folders";
import { useCreateNote, useDeleteNote, useNotes } from "../hooks/use-notes";
import { useNotesWorkspace } from "../hooks/use-workspace";
import { textToPlateValue } from "../validators/note";
import { NewNoteMenu } from "./new-note-menu";

/**
 * View All Notes — file-manager style browser (folders + notes).
 * Original UI; not copied from third-party kits.
 */
export function NotesLibraryPage() {
  const router = useRouter();
  const params = useSearchParams();
  const folderId = params.get("folder");
  const ws = useNotesWorkspace();
  const folders = useFolders(ws.data?.id, folderId);
  const notes = useNotes(ws.data?.id, folderId);
  const createFolder = useCreateFolder();
  const deleteFolder = useDeleteFolder();
  const createNote = useCreateNote();
  const deleteNote = useDeleteNote();
  const [query, setQuery] = useState("");
  const [folderOpen, setFolderOpen] = useState(false);
  const [folderName, setFolderName] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  const filteredFolders = useMemo(() => {
    const q = query.trim().toLowerCase();
    const rows = folders.data ?? [];
    return q ? rows.filter((f) => f.name.toLowerCase().includes(q)) : rows;
  }, [folders.data, query]);

  const filteredNotes = useMemo(() => {
    const q = query.trim().toLowerCase();
    const rows = notes.data ?? [];
    return q ? rows.filter((n) => n.title.toLowerCase().includes(q)) : rows;
  }, [notes.data, query]);

  const onUpload = async (files: FileList | null) => {
    if (!files || !ws.data?.id) return;
    for (const file of Array.from(files)) {
      if (!/\.(md|txt)$/i.test(file.name) && file.type !== "text/plain" && file.type !== "text/markdown") {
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

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-4 p-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Notes</h1>
          <p className="text-muted-foreground text-sm">
            {ws.data ? ws.data.name : "Loading workspace…"}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!ws.data?.id}
            onClick={() => setFolderOpen(true)}
          >
            <FolderPlusIcon className="size-4" />
            New folder
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!ws.data?.id}
            onClick={() => fileRef.current?.click()}
          >
            <UploadIcon className="size-4" />
            Upload
          </Button>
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

      {folderId ? (
        <div className="text-muted-foreground text-sm">
          <Link href="/a/notes" className="hover:text-foreground underline-offset-4 hover:underline">
            All notes
          </Link>
          <span className="mx-1">/</span>
          <span>Folder</span>
        </div>
      ) : null}

      <div className="relative max-w-sm">
        <SearchIcon className="text-muted-foreground absolute top-1/2 left-2.5 size-4 -translate-y-1/2" />
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search…"
          className="pl-8"
        />
      </div>

      <div className="rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead className="w-36">Visibility</TableHead>
              <TableHead className="w-44">Updated</TableHead>
              <TableHead className="w-12" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {filteredFolders.map((f) => (
              <TableRow key={f.id} className="cursor-pointer">
                <TableCell>
                  <Link
                    href={`/a/notes?folder=${f.id}`}
                    className="flex items-center gap-2 font-medium"
                  >
                    <FolderIcon className="size-4 shrink-0" />
                    {f.name}
                  </Link>
                </TableCell>
                <TableCell className="text-muted-foreground">Folder</TableCell>
                <TableCell className="text-muted-foreground text-sm">
                  {formatDay(f.updated_at)}
                </TableCell>
                <TableCell>
                  <RowMenu
                    onDelete={() => void deleteFolder.mutateAsync(f.id)}
                  />
                </TableCell>
              </TableRow>
            ))}
            {filteredNotes.map((n) => (
              <TableRow key={n.id}>
                <TableCell>
                  <Link
                    href={`/a/notes/${n.id}`}
                    className="flex items-center gap-2 font-medium"
                  >
                    <FileTextIcon className="size-4 shrink-0" />
                    <span className="truncate">{n.title}</span>
                  </Link>
                </TableCell>
                <TableCell className="capitalize text-muted-foreground">
                  {n.visibility}
                </TableCell>
                <TableCell className="text-muted-foreground text-sm">
                  {formatDay(n.updated_at)}
                </TableCell>
                <TableCell>
                  <RowMenu
                    onDelete={() => void deleteNote.mutateAsync(n.id)}
                  />
                </TableCell>
              </TableRow>
            ))}
            {!folders.isLoading &&
            !notes.isLoading &&
            filteredFolders.length === 0 &&
            filteredNotes.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={4}
                  className="text-muted-foreground py-10 text-center"
                >
                  No notes yet. Create one or upload a .md / .txt file.
                </TableCell>
              </TableRow>
            ) : null}
          </TableBody>
        </Table>
      </div>

      <Dialog open={folderOpen} onOpenChange={setFolderOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>New folder</DialogTitle>
          </DialogHeader>
          <Input
            value={folderName}
            onChange={(e) => setFolderName(e.target.value)}
            placeholder="Folder name"
            autoFocus
          />
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setFolderOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={!folderName.trim() || !ws.data?.id || createFolder.isPending}
              onClick={() => {
                void createFolder
                  .mutateAsync({
                    workspaceId: ws.data!.id,
                    name: folderName,
                    parentId: folderId,
                  })
                  .then(() => {
                    setFolderName("");
                    setFolderOpen(false);
                  });
              }}
            >
              Create
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function RowMenu({ onDelete }: { onDelete: () => void }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" size="icon" variant="ghost" className="size-8">
          <MoreHorizontalIcon className="size-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem
          className="text-destructive focus:text-destructive"
          onSelect={onDelete}
        >
          Delete
        </DropdownMenuItem>
        <DropdownMenuSeparator />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function formatDay(iso: string) {
  try {
    return new Date(iso).toLocaleString(undefined, {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  } catch {
    return iso;
  }
}
