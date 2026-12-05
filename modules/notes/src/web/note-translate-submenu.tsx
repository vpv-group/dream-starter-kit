"use client";

import { useMemo, useState } from "react";
import { ChevronRightIcon, SearchIcon } from "lucide-react";

import { cn } from "@acme/ui";
import { Input } from "@acme/ui/input";
import {
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from "@acme/ui/dropdown-menu";

import { TRANSLATE_LANGUAGES } from "./translate-languages";

export interface NoteTranslateSubmenuProps {
  translating?: boolean;
  translatedToLabel?: string | null;
  onSelectLanguage: (languageId: string, languageLabel: string) => void;
  onStop?: () => void;
}

/**
 * More → Translate submenu: From (detected) + searchable To list.
 */
export function NoteTranslateSubmenu({
  translating,
  translatedToLabel,
  onSelectLanguage,
  onStop,
}: NoteTranslateSubmenuProps) {
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const languages = useMemo(() => {
    if (!q) return TRANSLATE_LANGUAGES;
    return TRANSLATE_LANGUAGES.filter((l) => l.label.toLowerCase().includes(q));
  }, [q]);

  return (
    <div className="flex max-h-80 w-64 flex-col">
      {translatedToLabel || translating ? (
        <>
          <DropdownMenuItem
            className="text-destructive focus:text-destructive"
            onSelect={(e) => {
              e.preventDefault();
              onStop?.();
            }}
          >
            Stop
          </DropdownMenuItem>
          <DropdownMenuSeparator className="mx-0" />
        </>
      ) : null}

      <DropdownMenuLabel className="text-muted-foreground px-2 py-1.5 text-xs font-medium">
        From
      </DropdownMenuLabel>
      <div className="text-foreground flex items-center justify-between px-2 py-1.5 text-sm">
        <div>
          <div>English</div>
          <div className="text-muted-foreground text-xs">Detected language</div>
        </div>
        <ChevronRightIcon className="text-muted-foreground size-4" />
      </div>

      <DropdownMenuSeparator className="mx-0" />

      <DropdownMenuLabel className="text-muted-foreground px-2 py-1.5 text-xs font-medium">
        To
      </DropdownMenuLabel>
      <div className="flex items-center gap-2 border-b px-2 py-1.5">
        <SearchIcon className="text-muted-foreground size-3.5 shrink-0" />
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search languages…"
          className="h-7 border-0 bg-transparent px-0 text-sm shadow-none focus-visible:ring-0"
          aria-label="Search languages"
          onKeyDown={(e) => e.stopPropagation()}
        />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto py-1">
        {languages.map((lang) => (
          <DropdownMenuItem
            key={lang.id}
            className={cn(
              translatedToLabel === lang.label && "bg-muted",
              translating && "opacity-60",
            )}
            disabled={!!translating}
            onSelect={() => onSelectLanguage(lang.id, lang.label)}
          >
            {lang.label}
          </DropdownMenuItem>
        ))}
        {languages.length === 0 ? (
          <p className="text-muted-foreground px-2 py-2 text-xs">No matches</p>
        ) : null}
      </div>
    </div>
  );
}
