"use client";

import { useMemo, useState } from "react";
import { format } from "date-fns";
import {
  ActivityIcon,
  BellIcon,
  ClipboardIcon,
  CopyIcon,
  FileInputIcon,
  FileOutputIcon,
  FileTextIcon,
  FolderInputIcon,
  HistoryIcon,
  LanguagesIcon,
  LinkIcon,
  LockIcon,
  MoreHorizontalIcon,
  PaletteIcon,
  PanelTopIcon,
  PencilLineIcon,
  SearchIcon,
  SparklesIcon,
  Trash2Icon,
  Undo2Icon,
  UserIcon,
} from "lucide-react";

import { Button } from "@acme/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@acme/ui/dropdown-menu";
import { Switch } from "@acme/ui/switch";
import { toast } from "@acme/ui/toast";

import type { NoteNotifyLevel } from "../validators/note";

export interface NotePageMenuProps {
  canLock?: boolean;
  locked?: boolean;
  notifyLevel?: NoteNotifyLevel;
  lastEditedAt?: string | null;
  editorName?: string | null;
  wordCount?: number;
  disabled?: boolean;
  onCopyLink?: () => void;
  /** Copy page contents as markdown. */
  onCopyMarkdown?: () => void;
  onDuplicate?: () => void;
  /** Move note into a folder (`null` = workspace root). */
  onMoveTo?: (folderId: string | null) => void;
  folders?: { id: string; name: string }[];
  currentFolderId?: string | null;
  onVersionHistory?: () => void;
  onUpdates?: () => void;
  onAppearance?: () => void;
  /** Whether the fixed formatting toolbar is visible. */
  showToolbar?: boolean;
  onShowToolbarChange?: (show: boolean) => void;
  onUseWithAi?: () => void;
  onSuggestEdits?: () => void;
  onNotifyLevel?: (level: NoteNotifyLevel) => void;
  onLockChange?: (locked: boolean) => void;
  onDelete?: () => void;
  onUndo?: () => void;
  onImport?: () => void;
  onExport?: (format: "markdown" | "html" | "pdf" | "csv" | "docx") => void;
  onTranslate?: () => void;
}

const ACTIONS = [
  "copy link",
  "copy page contents",
  "duplicate",
  "move to",
  "version history",
  "updates",
  "appearance",
  "show toolbar",
  "hide toolbar",
  "use with ai",
  "suggest edits",
  "notify me",
  "lock page",
  "trash",
  "undo",
  "import",
  "export",
  "translate",
] as const;

function stub(label: string) {
  toast(`${label} coming soon`);
}

function run(fn: (() => void) | undefined, label: string) {
  if (fn) fn();
  else stub(label);
}

function notifyLabel(level: NoteNotifyLevel) {
  if (level === "all") return "All updates";
  if (level === "none") return "None";
  if (level === "important") return "All comments";
  return "Replies & @mentions";
}

/**
 * Archive 10 searchable page `…` menu.
 */
export function NotePageMenu({
  canLock,
  locked,
  notifyLevel = "mentions",
  lastEditedAt,
  editorName,
  wordCount = 0,
  disabled,
  onCopyLink,
  onCopyMarkdown,
  onDuplicate,
  onMoveTo,
  folders = [],
  currentFolderId = null,
  onVersionHistory,
  onUpdates,
  onAppearance,
  showToolbar = true,
  onShowToolbarChange,
  onUseWithAi,
  onSuggestEdits,
  onNotifyLevel,
  onLockChange,
  onDelete,
  onUndo,
  onImport,
  onExport,
  onTranslate,
}: NotePageMenuProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");

  const q = query.trim().toLowerCase();
  const show = useMemo(() => {
    if (!q) return new Set(ACTIONS);
    return new Set(ACTIONS.filter((a) => a.includes(q)));
  }, [q]);

  return (
    <DropdownMenu
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setQuery("");
      }}
    >
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          size="icon"
          variant="ghost"
          aria-label="More actions"
          disabled={disabled}
        >
          <MoreHorizontalIcon className="size-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-72 p-0">
        <div className="flex items-center gap-2 border-b px-3 py-2.5">
          <SearchIcon className="text-muted-foreground size-4 shrink-0" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search actions…"
            className="placeholder:text-muted-foreground h-8 w-full bg-transparent text-sm outline-none"
            aria-label="Search actions"
          />
        </div>
        <div className="max-h-80 space-y-0.5 overflow-y-auto p-1.5">
          {show.has("copy link") ? (
            <DropdownMenuItem onSelect={() => run(onCopyLink, "Copy link")}>
              <LinkIcon />
              Copy link
            </DropdownMenuItem>
          ) : null}
          {show.has("copy page contents") ? (
            <DropdownMenuItem
              onSelect={() => run(onCopyMarkdown, "Copy page contents")}
            >
              <ClipboardIcon />
              Copy page contents
            </DropdownMenuItem>
          ) : null}
          {show.has("duplicate") ? (
            <DropdownMenuItem onSelect={() => run(onDuplicate, "Duplicate")}>
              <CopyIcon />
              Duplicate
            </DropdownMenuItem>
          ) : null}
          {show.has("move to") ? (
            <DropdownMenuSub>
              <DropdownMenuSubTrigger>
                <FolderInputIcon />
                Move to
              </DropdownMenuSubTrigger>
              <DropdownMenuSubContent>
                <DropdownMenuItem
                  onSelect={() => {
                    if (onMoveTo) onMoveTo(null);
                    else stub("Move to");
                  }}
                >
                  All notes
                  {currentFolderId === null ? " ✓" : ""}
                </DropdownMenuItem>
                {folders.map((folder) => (
                  <DropdownMenuItem
                    key={folder.id}
                    onSelect={() => {
                      if (onMoveTo) onMoveTo(folder.id);
                      else stub("Move to");
                    }}
                  >
                    {folder.name}
                    {currentFolderId === folder.id ? " ✓" : ""}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuSubContent>
            </DropdownMenuSub>
          ) : null}
          {show.has("version history") ? (
            <DropdownMenuItem
              onSelect={() => run(onVersionHistory, "Version history")}
            >
              <HistoryIcon />
              Version history
            </DropdownMenuItem>
          ) : null}
          {show.has("updates") ? (
            <DropdownMenuItem
              onSelect={() => run(onUpdates, "Updates & analytics")}
            >
              <ActivityIcon />
              Updates & analytics
            </DropdownMenuItem>
          ) : null}

          <DropdownMenuSeparator className="mx-0" />

          {show.has("appearance") ? (
            <DropdownMenuItem onSelect={() => run(onAppearance, "Appearance")}>
              <PaletteIcon />
              Appearance
            </DropdownMenuItem>
          ) : null}

          {(showToolbar
            ? show.has("hide toolbar")
            : show.has("show toolbar")) && onShowToolbarChange ? (
            <DropdownMenuItem
              onSelect={() => onShowToolbarChange(!showToolbar)}
            >
              <PanelTopIcon />
              {showToolbar ? "Hide toolbar" : "Show toolbar"}
            </DropdownMenuItem>
          ) : null}

          {show.has("use with ai") ? (
            <DropdownMenuSub>
              <DropdownMenuSubTrigger>
                <SparklesIcon />
                Use with AI
              </DropdownMenuSubTrigger>
              <DropdownMenuSubContent>
                <DropdownMenuItem onSelect={() => run(onUseWithAi, "Ask AI")}>
                  <SparklesIcon />
                  Ask AI on selection
                </DropdownMenuItem>
              </DropdownMenuSubContent>
            </DropdownMenuSub>
          ) : null}

          {show.has("suggest edits") ? (
            <DropdownMenuItem
              onSelect={() => run(onSuggestEdits, "Suggest edits")}
            >
              <PencilLineIcon />
              Suggest edits
            </DropdownMenuItem>
          ) : null}

          {show.has("notify me") ? (
            <DropdownMenuSub>
              <DropdownMenuSubTrigger>
                <BellIcon />
                <span className="flex-1">Notify me</span>
                <span className="text-muted-foreground text-xs capitalize">
                  {notifyLabel(notifyLevel)}
                </span>
              </DropdownMenuSubTrigger>
              <DropdownMenuSubContent>
                {(
                  [
                    ["all", "All updates"],
                    ["important", "All comments"],
                    ["mentions", "Replies and @mentions"],
                    ["none", "None"],
                  ] as const
                ).map(([value, label]) => (
                  <DropdownMenuItem
                    key={value}
                    onSelect={() => onNotifyLevel?.(value)}
                  >
                    <BellIcon />
                    {label}
                    {notifyLevel === value ? (
                      <DropdownMenuShortcut>✓</DropdownMenuShortcut>
                    ) : null}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuSubContent>
            </DropdownMenuSub>
          ) : null}

          {show.has("lock page") ? (
            <DropdownMenuItem
              className="justify-between gap-2"
              disabled={!canLock}
              onSelect={(e) => {
                e.preventDefault();
                if (canLock) onLockChange?.(!locked);
              }}
            >
              <LockIcon />
              <span className="flex-1">Lock page</span>
              <Switch
                size="sm"
                checked={!!locked}
                disabled={!canLock}
                onCheckedChange={(v) => onLockChange?.(v)}
                onClick={(e) => e.stopPropagation()}
                aria-label="Lock page"
              />
            </DropdownMenuItem>
          ) : null}

          {show.has("trash") ? (
            <DropdownMenuItem
              variant="destructive"
              onSelect={() => run(onDelete, "Move to Trash")}
            >
              <Trash2Icon />
              Move to Trash
            </DropdownMenuItem>
          ) : null}

          <DropdownMenuSeparator className="mx-0" />
          <DropdownMenuSub>
            <DropdownMenuSubTrigger>
              <MoreHorizontalIcon />
              More
            </DropdownMenuSubTrigger>
            <DropdownMenuSubContent>
              {show.has("translate") ? (
                <DropdownMenuItem
                  onSelect={() => run(onTranslate, "Translate")}
                >
                  <LanguagesIcon />
                  Translate
                </DropdownMenuItem>
              ) : null}
              {show.has("undo") ? (
                <DropdownMenuItem onSelect={() => run(onUndo, "Undo")}>
                  <Undo2Icon />
                  Undo
                </DropdownMenuItem>
              ) : null}
              {show.has("import") ? (
                <DropdownMenuItem onSelect={() => run(onImport, "Import")}>
                  <FileInputIcon />
                  Import
                </DropdownMenuItem>
              ) : null}
              {show.has("export") ? (
                <DropdownMenuSub>
                  <DropdownMenuSubTrigger>
                    <FileOutputIcon />
                    Export
                  </DropdownMenuSubTrigger>
                  <DropdownMenuSubContent>
                    {(
                      [
                        ["markdown", "Markdown"],
                        ["html", "HTML"],
                        ["pdf", "PDF"],
                        ["csv", "CSV"],
                        ["docx", "Word"],
                      ] as const
                    ).map(([format, label]) => (
                      <DropdownMenuItem
                        key={format}
                        onSelect={() => {
                          if (onExport) onExport(format);
                          else stub(`Export ${label}`);
                        }}
                      >
                        <FileOutputIcon />
                        {label}
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuSubContent>
                </DropdownMenuSub>
              ) : null}
            </DropdownMenuSubContent>
          </DropdownMenuSub>
        </div>
        <div className="text-muted-foreground space-y-1 border-t p-1.5 text-xs">
          <DropdownMenuLabel className="text-muted-foreground flex items-center gap-2 px-2 py-1 text-xs font-medium">
            <HistoryIcon className="size-4" />
            Last edited
          </DropdownMenuLabel>
          <p className="flex items-start gap-2 px-2 py-0.5">
            <UserIcon className="mt-0.5 size-4 shrink-0" />
            <span>
              {editorName?.trim() ?? "Someone"}
              {lastEditedAt
                ? ` · ${format(new Date(lastEditedAt), "MMM d, yyyy h:mm a")}`
                : null}
            </span>
          </p>
          <p className="flex items-center gap-2 px-2 py-0.5">
            <FileTextIcon className="size-4 shrink-0" />
            {wordCount.toLocaleString()} {wordCount === 1 ? "word" : "words"}
          </p>
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
