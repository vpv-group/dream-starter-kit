"use client";

import type { ReactNode } from "react";
import { useRef } from "react";
import { ImageIcon, SmilePlusIcon, XIcon } from "lucide-react";

import { cn } from "@acme/ui";
import { Button } from "@acme/ui/button";

interface NoteCoverProps {
  coverUrl?: string | null;
  icon?: string | null;
  onCoverChange?: (url: string | null) => void;
  onIconChange?: (icon: string | null) => void;
  readOnly?: boolean;
  className?: string;
  /** Show Add icon / Add cover when missing (blank create chrome). */
  showAddActions?: boolean;
  /** Extra actions beside Add icon / Add cover (e.g. Customize layout). */
  leadingActions?: ReactNode;
}

export function NoteCover({
  coverUrl,
  icon,
  onCoverChange,
  onIconChange,
  readOnly,
  className,
  showAddActions = true,
  leadingActions,
}: NoteCoverProps) {
  const fileRef = useRef<HTMLInputElement>(null);

  const onPickFile = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file || !onCoverChange) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") onCoverChange(reader.result);
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className={cn("relative", className)}>
      {coverUrl ? (
        <div className="group relative -mx-4 h-48 overflow-hidden sm:-mx-6 sm:h-56">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={coverUrl} alt="" className="size-full object-cover" />
          {!readOnly ? (
            <div className="absolute end-3 top-3 flex gap-2 opacity-0 transition-opacity group-hover:opacity-100">
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => fileRef.current?.click()}
              >
                Change cover
              </Button>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => onCoverChange?.(null)}
              >
                <XIcon className="size-4" />
                Remove
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}

      <div className={cn("relative", coverUrl ? "-mt-8 px-1" : undefined)}>
        {icon || coverUrl ? (
          <input
            value={icon ?? ""}
            readOnly={readOnly}
            onChange={(e) => {
              if (readOnly) return;
              onIconChange?.(e.target.value.slice(0, 8) || null);
            }}
            className="placeholder:text-muted-foreground mb-1 h-14 w-16 bg-transparent text-5xl outline-none"
            placeholder=""
            aria-label="Note icon"
          />
        ) : null}

        {!readOnly && showAddActions && !coverUrl ? (
          <div className="text-muted-foreground mb-2 flex flex-wrap gap-1">
            {!icon ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-8 px-2"
                onClick={() => onIconChange?.("📄")}
              >
                <SmilePlusIcon className="size-4" />
                Add icon
              </Button>
            ) : null}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-8 px-2"
              onClick={() => fileRef.current?.click()}
            >
              <ImageIcon className="size-4" />
              Add cover
            </Button>
            {leadingActions}
          </div>
        ) : null}
      </div>

      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => void onPickFile(e.target.files)}
      />
    </div>
  );
}
