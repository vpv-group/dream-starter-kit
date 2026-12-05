"use client";

import { useEffect, useRef, useState } from "react";

import { cn } from "@acme/ui";
import { Button } from "@acme/ui/button";

export interface TocHeading {
  id: string;
  title: string;
  level: number;
}

interface NoteTocRailProps {
  headings: TocHeading[];
  activeId?: string | null;
  onNavigate?: (id: string) => void;
  className?: string;
}

/**
 * Idle: vertical tick marks. Hover: floating TOC panel (Potion / Notion rail).
 */
export function NoteTocRail({
  headings,
  activeId,
  onNavigate,
  className,
}: NoteTocRailProps) {
  const [open, setOpen] = useState(false);
  const leaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (leaveTimer.current) clearTimeout(leaveTimer.current);
    },
    [],
  );

  if (headings.length === 0) return null;

  const onEnter = () => {
    if (leaveTimer.current) clearTimeout(leaveTimer.current);
    setOpen(true);
  };

  const onLeave = () => {
    if (leaveTimer.current) clearTimeout(leaveTimer.current);
    leaveTimer.current = setTimeout(() => setOpen(false), 180);
  };

  return (
    <div
      className={cn(
        "pointer-events-auto absolute end-2 top-24 z-20 hidden md:block",
        className,
      )}
      onMouseEnter={onEnter}
      onMouseLeave={onLeave}
    >
      {!open ? (
        <div className="flex flex-col items-end gap-1.5 py-2 pe-1" aria-hidden>
          {headings.map((h) => (
            <Button
              key={h.id}
              type="button"
              size="icon"
              variant="ghost"
              className={cn(
                "bg-muted-foreground/40 hover:bg-muted-foreground/70 h-0.5 min-h-0 rounded-full p-0 transition-all",
                h.id === activeId ? "bg-foreground w-4" : "w-2.5",
              )}
              aria-label={h.title || "Untitled"}
              onClick={() => onNavigate?.(h.id)}
            />
          ))}
        </div>
      ) : (
        <nav
          className="bg-popover/95 max-h-[min(60vh,28rem)] w-52 overflow-y-auto rounded-xl border p-2 shadow-md backdrop-blur-sm"
          aria-label="Table of contents"
        >
          <ul className="space-y-0.5">
            {headings.map((h) => (
              <li key={h.id}>
                <Button
                  type="button"
                  variant="ghost"
                  className={cn(
                    "h-auto w-full justify-start rounded-md px-2 py-1.5 text-sm font-normal",
                    h.id === activeId
                      ? "text-primary font-medium"
                      : "text-muted-foreground",
                  )}
                  style={{ paddingInlineStart: 8 + (h.level - 1) * 10 }}
                  onClick={() => onNavigate?.(h.id)}
                >
                  {h.title || "Untitled"}
                </Button>
              </li>
            ))}
          </ul>
        </nav>
      )}
    </div>
  );
}
