"use client";

import type { ReactNode } from "react";
import { ALargeSmallIcon, ListIcon, MoveHorizontalIcon } from "lucide-react";

import { cn } from "@acme/ui";
import { Button } from "@acme/ui/button";
import {
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from "@acme/ui/dropdown-menu";
import { Switch } from "@acme/ui/switch";

import type { NoteAppearance, NoteFont } from "../validators/appearance";

const FONTS: { id: NoteFont; label: string; sampleClass: string }[] = [
  {
    id: "default",
    label: "Default",
    sampleClass: "font-sans",
  },
  {
    id: "serif",
    label: "Serif",
    sampleClass: "font-serif",
  },
  {
    id: "mono",
    label: "Mono",
    sampleClass: "font-mono",
  },
];

export interface NoteAppearanceSubmenuProps {
  value: NoteAppearance;
  onChange: (next: NoteAppearance) => void;
}

/**
 * Appearance & layout submenu (font + density/width/TOC). No Customize layout.
 */
export function NoteAppearanceSubmenu({
  value,
  onChange,
}: NoteAppearanceSubmenuProps) {
  const set = (patch: Partial<NoteAppearance>) =>
    onChange({ ...value, ...patch });

  return (
    <div className="w-64 p-2">
      <DropdownMenuLabel className="text-muted-foreground px-1 py-1 text-xs font-medium">
        Font style
      </DropdownMenuLabel>
      <div className="mb-2 grid grid-cols-3 gap-1.5 px-1">
        {FONTS.map((font) => {
          const active = value.font === font.id;
          return (
            <Button
              key={font.id}
              type="button"
              variant="ghost"
              className={cn(
                "hover:bg-muted flex h-auto flex-col items-center rounded-md border px-1 py-2 transition-colors",
                active && "border-sky-500 ring-1 ring-sky-500",
              )}
              onClick={() => set({ font: font.id })}
            >
              <span className={cn("text-lg leading-none", font.sampleClass)}>
                Ag
              </span>
              <span className="text-muted-foreground mt-1 text-[10px]">
                {font.label}
              </span>
            </Button>
          );
        })}
      </div>

      <DropdownMenuSeparator className="mx-0" />

      <AppearanceToggle
        icon={<ALargeSmallIcon className="size-4" />}
        label="Small text"
        checked={value.smallText}
        onCheckedChange={(smallText) => set({ smallText })}
      />
      <AppearanceToggle
        icon={<MoveHorizontalIcon className="size-4" />}
        label="Full width"
        checked={value.fullWidth}
        onCheckedChange={(fullWidth) => set({ fullWidth })}
      />
      <AppearanceToggle
        icon={<ListIcon className="size-4" />}
        label="Table of contents"
        checked={value.showToc}
        onCheckedChange={(showToc) => set({ showToc })}
      />
    </div>
  );
}

function AppearanceToggle({
  icon,
  label,
  checked,
  onCheckedChange,
}: {
  icon: ReactNode;
  label: string;
  checked: boolean;
  onCheckedChange: (next: boolean) => void;
}) {
  return (
    <label className="hover:bg-muted flex cursor-pointer items-center gap-2 rounded-md px-2 py-2 text-sm">
      <span className="text-muted-foreground">{icon}</span>
      <span className="flex-1">{label}</span>
      <Switch
        checked={checked}
        onCheckedChange={onCheckedChange}
        onClick={(e) => e.stopPropagation()}
      />
    </label>
  );
}
