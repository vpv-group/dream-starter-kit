"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";

import { useProfile } from "@acme/app";

import type { NotePropertiesValue } from "./note-properties";
import type { TemplatePickerChoice } from "./template-picker";
import { useAllNotes, useCreateNote } from "../hooks/use-notes";
import { useCreateTemplate, useNotesTemplates } from "../hooks/use-templates";
import { useNotesWorkspace } from "../hooks/use-workspace";
import { BlankCreatePage } from "./blank-create-page";
import { collectWorkspaceTags } from "./note-properties";
import { TemplatePicker } from "./template-picker";

/**
 * New note flow. With zero templates: blank Notion-style chrome + Enter to
 * create. With templates: ↑↓ picker (Empty / templates / New template).
 */
export function NoteCreatePage() {
  const router = useRouter();
  const search = useSearchParams();
  const templateId = search.get("template");
  const folderId = search.get("folder");
  const forcePicker = search.get("picker") === "1";
  const ws = useNotesWorkspace();
  const profile = useProfile();
  const templates = useNotesTemplates(ws.data?.id);
  const allNotes = useAllNotes(ws.data?.id);
  const workspaceTags = useMemo(
    () => collectWorkspaceTags(allNotes.data ?? []),
    [allNotes.data],
  );
  const createNote = useCreateNote();
  const createTemplate = useCreateTemplate();
  const booting = useRef(false);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [icon, setIcon] = useState<string | null>(null);
  const [coverUrl, setCoverUrl] = useState<string | null>(null);
  const [properties, setProperties] = useState<NotePropertiesValue>(() => ({
    createdAt: new Date().toISOString(),
    dueAt: null,
    tags: [],
    linkUrl: null,
  }));

  const hasTemplates = (templates.data?.length ?? 0) > 0;
  const showTemplateList = forcePicker || hasTemplates;
  const waitingTemplates = templates.isLoading && !templates.data;

  const createEmpty = useCallback(async () => {
    if (!ws.data?.id || creating) return;
    setCreating(true);
    setError(null);
    try {
      const row = await createNote.mutateAsync({
        workspaceId: ws.data.id,
        folderId: folderId ?? null,
        title: title.trim() || "Untitled",
        icon,
        coverUrl,
        tags: properties.tags,
        linkUrl: properties.linkUrl,
        dueAt: properties.dueAt,
        content: [{ type: "p", children: [{ text: "" }] }],
      });
      router.replace(`/a/notes/${row.id}`);
    } catch (e) {
      setCreating(false);
      setError(e instanceof Error ? e.message : "Could not create note");
    }
  }, [
    ws.data,
    creating,
    createNote,
    folderId,
    title,
    icon,
    coverUrl,
    properties,
    router,
  ]);

  // Seed from ?template= without picker
  useEffect(() => {
    if (forcePicker || !templateId || !ws.data?.id || booting.current) return;
    booting.current = true;
    void createNote
      .mutateAsync({
        workspaceId: ws.data.id,
        templateId,
        folderId: folderId ?? null,
      })
      .then((row) => router.replace(`/a/notes/${row.id}`))
      .catch((e: Error) => {
        booting.current = false;
        setError(e.message);
      });
  }, [forcePicker, templateId, ws.data?.id, folderId, createNote, router]);

  const onChoose = useCallback(
    async (choice: TemplatePickerChoice) => {
      if (!ws.data?.id) {
        setError("Workspace is still loading. Try again in a moment.");
        return;
      }
      setError(null);
      try {
        if (choice.kind === "new-template") {
          const tpl = await createTemplate.mutateAsync({
            workspaceId: ws.data.id,
            name: "New template",
            icon: "📄",
          });
          router.push(`/a/notes/templates/${tpl.id}`);
          return;
        }
        if (choice.kind === "empty") {
          await createEmpty();
          return;
        }
        const row = await createNote.mutateAsync({
          workspaceId: ws.data.id,
          folderId: folderId ?? null,
          templateId: choice.template.id,
        });
        router.push(`/a/notes/${row.id}`);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Could not create note");
      }
    },
    [ws.data, createTemplate, router, createEmpty, createNote, folderId],
  );

  if (!forcePicker && templateId) {
    return (
      <div className="text-muted-foreground flex min-h-[40vh] items-center justify-center p-8 text-sm">
        {error ?? "Creating your page…"}
      </div>
    );
  }

  if (waitingTemplates) {
    return (
      <div className="text-muted-foreground flex min-h-[40vh] items-center justify-center p-8 text-sm">
        Loading…
      </div>
    );
  }

  if (showTemplateList && hasTemplates) {
    return (
      <div className="mx-auto w-full max-w-3xl px-4 py-10">
        <Link
          href="/a/notes"
          className="text-muted-foreground hover:text-foreground text-sm"
        >
          ← All notes
        </Link>
        <h1 className="mt-4 text-3xl font-semibold tracking-tight">New page</h1>
        {error ? (
          <p className="text-destructive mt-4 text-sm">{error}</p>
        ) : null}
        <TemplatePicker
          workspaceId={ws.data?.id}
          onChoose={(c) => void onChoose(c)}
        />
      </div>
    );
  }

  return (
    <BlankCreatePage
      className="flex min-h-full flex-col"
      title={title}
      onTitleChange={setTitle}
      icon={icon}
      onIconChange={setIcon}
      coverUrl={coverUrl}
      onCoverChange={setCoverUrl}
      properties={properties}
      onPropertiesChange={(patch) =>
        setProperties((prev) => ({ ...prev, ...patch }))
      }
      availableTags={workspaceTags}
      onContinueEmpty={() => void createEmpty()}
      onCreateTemplate={() => void onChoose({ kind: "new-template" })}
      currentUser={
        profile.data
          ? {
              id: profile.data.id,
              display_name: profile.data.display_name,
              avatar_url: profile.data.avatar_url,
            }
          : null
      }
      error={error}
      creating={creating || createNote.isPending}
    />
  );
}
