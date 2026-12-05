"use client";

import { useEffect, useMemo, useState } from "react";
import { FileTextIcon, PlusIcon } from "lucide-react";

import { cn } from "@acme/ui";
import { Button } from "@acme/ui/button";

import type { NoteTemplate } from "../validators/template";
import { useNotesTemplates } from "../hooks/use-templates";

export type TemplatePickerChoice =
  | { kind: "empty" }
  | { kind: "template"; template: NoteTemplate }
  | { kind: "new-template" };

interface TemplatePickerProps {
  workspaceId: string | undefined;
  /** Called when the user confirms a choice (Enter or click). */
  onChoose: (choice: TemplatePickerChoice) => void;
  className?: string;
}

/**
 * Shown on a blank new page: "Press enter to continue with an empty page,
 * or pick a template (use ↑ and ↓ to select)". Lists workspace templates,
 * Empty, and + New template — matching the Notion create flow.
 */
export function TemplatePicker({
  workspaceId,
  onChoose,
  className,
}: TemplatePickerProps) {
  const templates = useNotesTemplates(workspaceId);
  const templateRows = templates.data;
  const items = useMemo<TemplatePickerChoice[]>(
    () => [
      ...(templateRows ?? []).map((template): TemplatePickerChoice => ({
        kind: "template",
        template,
      })),
      { kind: "empty" },
      { kind: "new-template" },
    ],
    [templateRows],
  );
  const [index, setIndex] = useState(0);
  const safeIndex = Math.min(index, Math.max(0, items.length - 1));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setIndex((i) => Math.min(i + 1, items.length - 1));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setIndex((i) => Math.max(i - 1, 0));
      } else if (e.key === "Enter") {
        e.preventDefault();
        const choice = items[safeIndex];
        if (choice) onChoose(choice);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [safeIndex, items, onChoose]);

  return (
    <div className={cn("mx-auto w-full max-w-xl px-4 py-8", className)}>
      <p className="text-muted-foreground mb-4 text-sm">
        Press &apos;enter&apos; to continue with an empty page, or pick a
        template (use &apos;↑&apos; and &apos;↓&apos; to select)
      </p>
      <ul
        className="flex flex-col gap-0.5"
        role="listbox"
        aria-label="Templates"
      >
        {items.map((choice, i) => (
          <li key={choiceKey(choice)}>
            <Button
              type="button"
              variant="ghost"
              role="option"
              aria-selected={i === safeIndex}
              className={cn(
                "h-auto w-full justify-start gap-3 px-3 py-2 text-sm font-normal",
                i === safeIndex ? "bg-accent" : "hover:bg-muted/60",
              )}
              onMouseEnter={() => setIndex(i)}
              onClick={() => onChoose(choice)}
            >
              <ChoiceIcon choice={choice} />
              <span className="min-w-0 flex-1 truncate">
                {choiceLabel(choice)}
              </span>
              {choice.kind === "template" && choice.template.is_default ? (
                <span className="text-muted-foreground text-xs">Default</span>
              ) : null}
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function choiceKey(choice: TemplatePickerChoice): string {
  if (choice.kind === "template") return choice.template.id;
  return choice.kind;
}

function choiceLabel(choice: TemplatePickerChoice): string {
  if (choice.kind === "template") return choice.template.name;
  if (choice.kind === "empty") return "Empty";
  return "New template";
}

function ChoiceIcon({ choice }: { choice: TemplatePickerChoice }) {
  if (choice.kind === "template") {
    return (
      <span className="text-base leading-none">
        {choice.template.icon ?? "📄"}
      </span>
    );
  }
  if (choice.kind === "empty") {
    return <FileTextIcon className="text-muted-foreground size-4" />;
  }
  return <PlusIcon className="text-muted-foreground size-4" />;
}
