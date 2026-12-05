"use client";

import { CopyIcon, LanguagesIcon, XIcon } from "lucide-react";

import { Button } from "@acme/ui/button";

export interface NoteTranslationBannerProps {
  languageLabel: string;
  busy?: boolean;
  onDuplicateToEdit: () => void;
  onDismiss: () => void;
}

/** Light sky bar: Translated to X · Duplicate to edit · dismiss. */
export function NoteTranslationBanner({
  languageLabel,
  busy,
  onDuplicateToEdit,
  onDismiss,
}: NoteTranslationBannerProps) {
  return (
    <div
      className="flex h-10 shrink-0 items-center gap-2 border-b border-sky-200 bg-sky-50 px-4 text-sky-900 sm:px-6"
      role="status"
    >
      <LanguagesIcon className="size-4 shrink-0" />
      <span className="min-w-0 flex-1 truncate text-sm">
        {busy ? (
          <>Translating to {languageLabel}…</>
        ) : (
          <>
            Translated to{" "}
            <span className="font-medium">{languageLabel}</span>
          </>
        )}
      </span>
      {!busy ? (
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="h-7 border-sky-300 bg-white text-sky-900 hover:bg-sky-100"
          onClick={onDuplicateToEdit}
        >
          <CopyIcon className="mr-1 size-3.5" />
          Duplicate to edit
        </Button>
      ) : null}
      <Button
        type="button"
        size="icon"
        variant="ghost"
        className="size-7 text-sky-800 hover:bg-sky-100"
        aria-label="Dismiss translation"
        onClick={onDismiss}
      >
        <XIcon className="size-4" />
      </Button>
    </div>
  );
}
