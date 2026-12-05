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
import { Input } from "@acme/ui/input";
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

import type { NoteAppearance } from "../validators/appearance";
import type { NoteNotifyLevel } from "../validators/note";
import { NoteAppearanceSubmenu } from "./note-appearance-submenu";
import { NoteTranslateSubmenu } from "./note-translate-submenu";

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
  appearance?: NoteAppearance;
  onAppearanceChange?: (next: NoteAppearance) => void;
  /** Whether the fixed formatting toolbar is visible. */
  showToolbar?: boolean;
  onShowToolbarChange?: (show: boolean) => void;
  /** Opens the Ask AI sidepanel with this page as markdown context. */
  onUseWithAi?: () => void;
  onSuggestEdits?: () => void;
  suggesting?: boolean;
  onNotifyLevel?: (level: NoteNotifyLevel) => void;
  onLockChange?: (locked: boolean) => void;
  onDelete?: () => void;
  onUndo?: () => void;
  onImport?: () => void;
  onExport?: (format: "markdown" | "html" | "pdf" | "csv" | "docx") => void;
  /** Start translating the page into a target language. */
  onTranslateTo?: (languageId: string, languageLabel: string) => void;
  /** Clear the active translation overlay. */
  onStopTranslate?: () => void;
  translating?: boolean;
  translatedToLabel?: string | null;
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
  appearance,
  onAppearanceChange,
  showToolbar = true,
  onShowToolbarChange,
  onUseWithAi,
  onSuggestEdits,
  suggesting = false,
  onNotifyLevel,
  onLockChange,
  onDelete,
  onUndo,
  onImport,
  onExport,
  onTranslateTo,
  onStopTranslate,
  translating = false,
  translatedToLabel = null,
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
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search actions…"
            className="h-8 border-0 bg-transparent px-0 shadow-none focus-visible:ring-0"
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

          {show.has("appearance") && appearance && onAppearanceChange ? (
            <DropdownMenuSub>
              <DropdownMenuSubTrigger>
                <PaletteIcon />
                Appearance & layout
              </DropdownMenuSubTrigger>
              <DropdownMenuSubContent className="p-0">
                <NoteAppearanceSubmenu
                  value={appearance}
                  onChange={onAppearanceChange}
                />
              </DropdownMenuSubContent>
            </DropdownMenuSub>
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
            <DropdownMenuItem onSelect={() => run(onUseWithAi, "Use with AI")}>
              <SparklesIcon />
              Use with AI
              <DropdownMenuShortcut className="text-muted-foreground ms-auto font-normal tracking-normal normal-case">
                Skill
              </DropdownMenuShortcut>
            </DropdownMenuItem>
          ) : null}

          {show.has("suggest edits") ? (
            <DropdownMenuItem
              onSelect={() => run(onSuggestEdits, "Suggest edits")}
            >
              <PencilLineIcon />
              {suggesting ? "Stop suggesting" : "Suggest edits"}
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
                // Toggle from the row; Switch uses onCheckedChange only.
                e.preventDefault();
                if (!canLock) return;
                onLockChange?.(!locked);
              }}
            >
              <LockIcon />
              <span className="flex-1">Lock page</span>
              <Switch
                size="sm"
                checked={!!locked}
                disabled={!canLock}
                onCheckedChange={(v) => {
                  if (!canLock) return;
                  // Avoid double-toggle with the row onSelect: only fire when
                  // the switch value actually differs from current locked.
                  if (v !== !!locked) onLockChange?.(v);
                }}
                onClick={(e) => e.stopPropagation()}
                onPointerDown={(e) => e.stopPropagation()}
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
                <DropdownMenuSub>
                  <DropdownMenuSubTrigger className="gap-2">
                    <LanguagesIcon />
                    <span className="flex-1">Translate</span>
                    {translatedToLabel || translating ? (
                      <span
                        role="button"
                        tabIndex={0}
                        className="text-destructive text-xs font-medium"
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          onStopTranslate?.();
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            e.stopPropagation();
                            onStopTranslate?.();
                          }
                        }}
                      >
                        Stop
                      </span>
                    ) : null}
                  </DropdownMenuSubTrigger>
                  <DropdownMenuSubContent className="p-0">
                    <NoteTranslateSubmenu
                      translating={translating}
                      translatedToLabel={translatedToLabel}
                      onSelectLanguage={(id, label) =>
                        onTranslateTo?.(id, label)
                      }
                      onStop={onStopTranslate}
                    />
                  </DropdownMenuSubContent>
                </DropdownMenuSub>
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
