"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  ChevronDownIcon,
  FileTextIcon,
  GripVerticalIcon,
  MoreHorizontalIcon,
  PlusIcon,
} from "lucide-react";

import { Badge } from "@acme/ui/badge";
import { Button } from "@acme/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@acme/ui/dropdown-menu";

import type { NoteTemplate } from "../validators/template";
import {
  useCreateTemplate,
  useDeleteTemplate,
  useNotesTemplates,
  useSetDefaultTemplate,
} from "../hooks/use-templates";

interface NewNoteMenuProps {
  workspaceId: string | undefined;
  folderId?: string | null;
  /** Base path for notes routes (default /a/notes). */
  basePath?: string;
  disabled?: boolean;
}

/**
 * Notion-style "New ▾" control: pick a template, Empty, or + New template.
 * Choosing Empty opens the blank-page flow with the in-editor template picker.
 * Choosing a template creates a note seeded from that template.
 */
export function NewNoteMenu({
  workspaceId,
  folderId = null,
  basePath = "/a/notes",
  disabled,
}: NewNoteMenuProps) {
  const router = useRouter();
  const templates = useNotesTemplates(workspaceId);
  const createTemplate = useCreateTemplate();
  const setDefault = useSetDefaultTemplate();
  const deleteTemplate = useDeleteTemplate();
  const [open, setOpen] = useState(false);

  const goNew = (opts: {
    templateId?: string | null;
    emptyPicker?: boolean;
  }) => {
    const params = new URLSearchParams();
    if (folderId) params.set("folder", folderId);
    if (opts.templateId) params.set("template", opts.templateId);
    if (opts.emptyPicker) params.set("picker", "1");
    const q = params.toString();
    router.push(`${basePath}/new${q ? `?${q}` : ""}`);
    setOpen(false);
  };

  const onNewTemplate = async () => {
    if (!workspaceId) return;
    const row = await createTemplate.mutateAsync({
      workspaceId,
      name: "New template",
      icon: "📄",
      content: [
        { type: "h1", children: [{ text: "New template" }] },
        { type: "p", children: [{ text: "" }] },
      ],
    });
    setOpen(false);
    router.push(`${basePath}/templates/${row.id}`);
  };

  return (
    <div className="inline-flex">
      <Button
        type="button"
        size="sm"
        disabled={!!disabled || !workspaceId}
        className="rounded-r-none"
        onClick={() => {
          const def = templates.data?.find((t) => t.is_default);
          if (def) goNew({ templateId: def.id });
          else goNew({ emptyPicker: true });
        }}
      >
        New
      </Button>
      <DropdownMenu open={open} onOpenChange={setOpen}>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            size="sm"
            disabled={!!disabled || !workspaceId}
            className="border-primary-foreground/20 rounded-l-none border-l px-2"
            aria-label="Templates"
          >
            <ChevronDownIcon className="size-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-72">
          <DropdownMenuLabel className="text-muted-foreground font-normal">
            Templates
          </DropdownMenuLabel>
          {workspaceId
            ? (templates.data ?? []).map((t) => (
                <TemplateRow
                  key={t.id}
                  template={t}
                  workspaceId={workspaceId}
                  onPick={() => goNew({ templateId: t.id })}
                  onSetDefault={() =>
                    void setDefault.mutateAsync({
                      workspaceId,
                      templateId: t.id,
                    })
                  }
                  onClearDefault={() =>
                    void setDefault.mutateAsync({
                      workspaceId,
                      templateId: null,
                    })
                  }
                  onEdit={() => {
                    setOpen(false);
                    router.push(`${basePath}/templates/${t.id}`);
                  }}
                  onDelete={() =>
                    void deleteTemplate.mutateAsync({
                      id: t.id,
                      workspaceId,
                    })
                  }
                />
              ))
            : null}
          <DropdownMenuItem onSelect={() => goNew({ emptyPicker: true })}>
            <FileTextIcon className="size-4" />
            Empty
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            onSelect={() => void onNewTemplate()}
            disabled={createTemplate.isPending}
          >
            <PlusIcon className="size-4" />
            New template
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

function TemplateRow({
  template,
  onPick,
  onSetDefault,
  onClearDefault,
  onEdit,
  onDelete,
}: {
  template: NoteTemplate;
  workspaceId: string;
  onPick: () => void;
  onSetDefault: () => void;
  onClearDefault: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  return (
    <div className="hover:bg-accent flex items-center gap-1 rounded-sm px-1 py-0.5">
      <Button
        type="button"
        variant="ghost"
        className="text-muted-foreground hover:text-foreground h-auto min-w-0 flex-1 justify-start gap-2 px-1 py-1.5 text-sm font-normal"
        onClick={onPick}
      >
        <GripVerticalIcon className="size-3.5 shrink-0 opacity-40" />
        <span className="shrink-0 text-base leading-none">
          {template.icon ?? "📄"}
        </span>
        <span className="min-w-0 flex-1 truncate">{template.name}</span>
        {template.is_default ? (
          <Badge variant="secondary" className="shrink-0 text-[10px]">
            Default
          </Badge>
        ) : null}
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="size-7 shrink-0"
            aria-label={`More for ${template.name}`}
          >
            <MoreHorizontalIcon className="size-3.5" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={onEdit}>Edit template</DropdownMenuItem>
          {template.is_default ? (
            <DropdownMenuItem onSelect={onClearDefault}>
              Clear default
            </DropdownMenuItem>
          ) : (
            <DropdownMenuItem onSelect={onSetDefault}>
              Set as default
            </DropdownMenuItem>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem
            className="text-destructive focus:text-destructive"
            onSelect={onDelete}
          >
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
