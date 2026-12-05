"use client";

import { useState } from "react";
import {
  FolderIcon,
  FolderPlusIcon,
  MoreHorizontalIcon,
  Trash2Icon,
} from "lucide-react";

import { cn } from "@acme/ui";
import { Button } from "@acme/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@acme/ui/dropdown-menu";
import { Input } from "@acme/ui/input";

import {
  useAllFolders,
  useCreateFolder,
  useDeleteFolder,
  useRenameFolder,
} from "../hooks/use-folders";

export interface FoldersSidebarProps {
  workspaceId: string | undefined;
  activeFolderId: string | null;
  onSelectFolder: (folderId: string | null) => void;
  className?: string;
}

/**
 * Notion-style folder list for the library. Filters notes via `?folder=`.
 */
export function FoldersSidebar({
  workspaceId,
  activeFolderId,
  onSelectFolder,
  className,
}: FoldersSidebarProps) {
  const folders = useAllFolders(workspaceId);
  const createFolder = useCreateFolder();
  const renameFolder = useRenameFolder();
  const deleteFolder = useDeleteFolder();
  const [draftName, setDraftName] = useState("");
  const [creating, setCreating] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");

  const onCreate = async () => {
    if (!workspaceId || !draftName.trim()) return;
    await createFolder.mutateAsync({
      workspaceId,
      name: draftName.trim(),
    });
    setDraftName("");
    setCreating(false);
  };

  return (
    <aside
      className={cn(
        "border-border/80 flex w-full shrink-0 flex-col gap-1 border-b pb-3 md:w-52 md:border-e md:border-b-0 md:pe-3 md:pb-0",
        className,
      )}
      aria-label="Folders"
    >
      <div className="flex items-center justify-between gap-1 px-1">
        <p className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
          Folders
        </p>
        <Button
          type="button"
          size="icon"
          variant="ghost"
          className="size-7"
          aria-label="New folder"
          disabled={!workspaceId}
          onClick={() => setCreating((v) => !v)}
        >
          <FolderPlusIcon className="size-3.5" />
        </Button>
      </div>

      <Button
        type="button"
        variant="ghost"
        className={cn(
          "hover:bg-muted/80 h-auto w-full justify-start gap-2 px-2 py-1.5 text-sm font-normal",
          activeFolderId === null && "bg-muted font-medium",
        )}
        onClick={() => onSelectFolder(null)}
      >
        <FolderIcon className="text-muted-foreground size-4 shrink-0" />
        All notes
      </Button>

      {(folders.data ?? []).map((folder) => (
        <div key={folder.id} className="group flex items-center gap-0.5">
          {renamingId === folder.id ? (
            <Input
              value={renameDraft}
              autoFocus
              className="h-8 text-sm"
              onChange={(e) => setRenameDraft(e.target.value)}
              onBlur={() => {
                if (renameDraft.trim() && renameDraft.trim() !== folder.name) {
                  void renameFolder.mutateAsync({
                    id: folder.id,
                    name: renameDraft.trim(),
                  });
                }
                setRenamingId(null);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                if (e.key === "Escape") setRenamingId(null);
              }}
            />
          ) : (
            <Button
              type="button"
              variant="ghost"
              className={cn(
                "hover:bg-muted/80 h-auto min-w-0 flex-1 justify-start gap-2 px-2 py-1.5 text-sm font-normal",
                activeFolderId === folder.id && "bg-muted font-medium",
              )}
              onClick={() => onSelectFolder(folder.id)}
            >
              <FolderIcon className="text-muted-foreground size-4 shrink-0" />
              <span className="truncate">{folder.name}</span>
            </Button>
          )}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="size-7 opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
                aria-label={`Folder options for ${folder.name}`}
              >
                <MoreHorizontalIcon className="size-3.5" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem
                onSelect={() => {
                  setRenamingId(folder.id);
                  setRenameDraft(folder.name);
                }}
              >
                Rename
              </DropdownMenuItem>
              <DropdownMenuItem
                className="text-destructive"
                onSelect={() => {
                  void deleteFolder.mutateAsync(folder.id).then(() => {
                    if (activeFolderId === folder.id) onSelectFolder(null);
                  });
                }}
              >
                <Trash2Icon className="size-4" />
                Delete
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      ))}

      {creating ? (
        <div className="flex flex-col gap-1 px-1 pt-1">
          <Input
            value={draftName}
            autoFocus
            placeholder="Folder name"
            className="h-8 text-sm"
            onChange={(e) => setDraftName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void onCreate();
              if (e.key === "Escape") {
                setCreating(false);
                setDraftName("");
              }
            }}
          />
          <div className="flex gap-1">
            <Button
              type="button"
              size="sm"
              className="h-7"
              disabled={!draftName.trim() || createFolder.isPending}
              onClick={() => void onCreate()}
            >
              Create
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-7"
              onClick={() => {
                setCreating(false);
                setDraftName("");
              }}
            >
              Cancel
            </Button>
          </div>
        </div>
      ) : null}
    </aside>
  );
}
