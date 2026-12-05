"use client";

import { useMemo, useState } from "react";
import { format } from "date-fns";
import {
  BellIcon,
  ClipboardIcon,
  ClockIcon,
  CopyIcon,
  FileInputIcon,
  FileOutputIcon,
  FolderInputIcon,
  HistoryIcon,
  LanguagesIcon,
  LinkIcon,
  LockIcon,
  MoreHorizontalIcon,
  PencilLineIcon,
  SearchIcon,
  SparklesIcon,
  Trash2Icon,
  Undo2Icon,
} from "lucide-react";

import { Button } from "@acme/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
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
        <div className="flex items-center gap-2 border-b px-2 py-2">
          <SearchIcon className="text-muted-foreground size-4 shrink-0" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search actions…"
            className="placeholder:text-muted-foreground h-8 w-full bg-transparent text-sm outline-none"
            aria-label="Search actions"
          />
        </div>
        <div className="max-h-80 overflow-y-auto p-1">
          {show.has("copy link") ? (
            <DropdownMenuItem onSelect={() => run(onCopyLink, "Copy link")}>
              <LinkIcon className="size-4" />
              Copy link
            </DropdownMenuItem>
          ) : null}
          {show.has("copy page contents") ? (
            <DropdownMenuItem
              onSelect={() => run(onCopyMarkdown, "Copy page contents")}
            >
              <ClipboardIcon className="size-4" />
              Copy page contents
            </DropdownMenuItem>
          ) : null}
          {show.has("duplicate") ? (
            <DropdownMenuItem onSelect={() => run(onDuplicate, "Duplicate")}>
              <CopyIcon className="size-4" />
              Duplicate
            </DropdownMenuItem>
          ) : null}
          {show.has("move to") ? (
            <DropdownMenuSub>
              <DropdownMenuSubTrigger>
                <FolderInputIcon className="size-4" />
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
              <HistoryIcon className="size-4" />
              Version history
            </DropdownMenuItem>
          ) : null}
          {show.has("updates") ? (
            <DropdownMenuItem
              onSelect={() => run(onUpdates, "Updates & analytics")}
            >
              <ClockIcon className="size-4" />
              Updates & analytics
            </DropdownMenuItem>
          ) : null}

          <DropdownMenuSeparator />

          {show.has("appearance") ? (
            <DropdownMenuItem onSelect={() => run(onAppearance, "Appearance")}>
              Appearance
            </DropdownMenuItem>
          ) : null}

          {show.has("use with ai") ? (
            <DropdownMenuSub>
              <DropdownMenuSubTrigger>
                <SparklesIcon className="size-4" />
                Use with AI
              </DropdownMenuSubTrigger>
              <DropdownMenuSubContent>
                <DropdownMenuItem onSelect={() => run(onUseWithAi, "Ask AI")}>
                  Ask AI on selection
                </DropdownMenuItem>
              </DropdownMenuSubContent>
            </DropdownMenuSub>
          ) : null}

          {show.has("suggest edits") ? (
            <DropdownMenuItem
              onSelect={() => run(onSuggestEdits, "Suggest edits")}
            >
              <PencilLineIcon className="size-4" />
              Suggest edits
            </DropdownMenuItem>
          ) : null}

          {show.has("notify me") ? (
            <DropdownMenuSub>
              <DropdownMenuSubTrigger>
                <BellIcon className="size-4" />
                Notify me
                <span className="text-muted-foreground ms-auto text-xs capitalize">
                  {notifyLevel === "all"
                    ? "All"
                    : notifyLevel === "none"
                      ? "None"
                      : notifyLevel === "important"
                        ? "Important"
                        : "Mentions"}
                </span>
              </DropdownMenuSubTrigger>
              <DropdownMenuSubContent>
                {(
                  [
                    ["all", "All"],
                    ["mentions", "Mentions"],
                    ["important", "Important"],
                    ["none", "None"],
                  ] as const
                ).map(([value, label]) => (
                  <DropdownMenuItem
                    key={value}
                    onSelect={() => onNotifyLevel?.(value)}
                  >
                    {label}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuSubContent>
            </DropdownMenuSub>
          ) : null}

          {show.has("lock page") ? (
            <DropdownMenuItem
              className="justify-between"
              disabled={!canLock}
              onSelect={(e) => {
                e.preventDefault();
                if (canLock) onLockChange?.(!locked);
              }}
            >
              <span className="flex items-center gap-2">
                <LockIcon className="size-4" />
                Lock page
              </span>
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
              <Trash2Icon className="size-4" />
              Move to Trash
            </DropdownMenuItem>
          ) : null}

          <DropdownMenuSeparator />
          <DropdownMenuSub>
            <DropdownMenuSubTrigger>
              <MoreHorizontalIcon className="size-4" />
              More
            </DropdownMenuSubTrigger>
            <DropdownMenuSubContent>
              {show.has("translate") ? (
                <DropdownMenuItem
                  onSelect={() => run(onTranslate, "Translate")}
                >
                  <LanguagesIcon className="size-4" />
                  Translate
                </DropdownMenuItem>
              ) : null}
              {show.has("undo") ? (
                <DropdownMenuItem onSelect={() => run(onUndo, "Undo")}>
                  <Undo2Icon className="size-4" />
                  Undo
                </DropdownMenuItem>
              ) : null}
              {show.has("import") ? (
                <DropdownMenuItem onSelect={() => run(onImport, "Import")}>
                  <FileInputIcon className="size-4" />
                  Import
                </DropdownMenuItem>
              ) : null}
              {show.has("export") ? (
                <DropdownMenuSub>
                  <DropdownMenuSubTrigger>
                    <FileOutputIcon className="size-4" />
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
                        {label}
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuSubContent>
                </DropdownMenuSub>
              ) : null}
            </DropdownMenuSubContent>
          </DropdownMenuSub>
        </div>
        <div className="text-muted-foreground border-t px-3 py-2 text-xs">
          <DropdownMenuLabel className="px-0 text-xs">
            Last edited
          </DropdownMenuLabel>
          <p>
            {editorName?.trim() ?? "Someone"}
            {lastEditedAt
              ? ` · ${format(new Date(lastEditedAt), "MMM d, yyyy h:mm a")}`
              : null}
          </p>
          <p>
            {wordCount.toLocaleString()} {wordCount === 1 ? "word" : "words"}
          </p>
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
