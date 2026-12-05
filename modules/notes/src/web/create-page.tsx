"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";

import { Separator } from "@acme/ui/separator";

import type { TemplatePickerChoice } from "./template-picker";
import { useCreateNote } from "../hooks/use-notes";
import { useCreateTemplate } from "../hooks/use-templates";
import { useNotesWorkspace } from "../hooks/use-workspace";
import { TemplatePicker } from "./template-picker";

export function NoteCreatePage() {
  const router = useRouter();
  const search = useSearchParams();
  const templateId = search.get("template");
  const picker = search.get("picker") === "1" || !templateId;
  const folderId = search.get("folder");
  const ws = useNotesWorkspace();
  const createNote = useCreateNote();
  const createTemplate = useCreateTemplate();
  const booting = useRef(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (picker || !templateId || !ws.data?.id || booting.current) return;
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
  }, [picker, templateId, ws.data?.id, folderId, createNote, router]);

  const onChoose = async (choice: TemplatePickerChoice) => {
    if (!ws.data?.id) return;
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
      const row = await createNote.mutateAsync({
        workspaceId: ws.data.id,
        folderId: folderId ?? null,
        templateId: choice.kind === "template" ? choice.template.id : null,
      });
      router.push(`/a/notes/${row.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not create note");
    }
  };

  if (!picker && templateId) {
    return (
      <div className="text-muted-foreground flex min-h-[40vh] items-center justify-center p-8 text-sm">
        {error ?? "Creating your page…"}
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-10">
      <div className="mb-8">
        <Link
          href="/a/notes"
          className="text-muted-foreground hover:text-foreground text-sm"
        >
          ← All notes
        </Link>
        <h1 className="mt-4 text-3xl font-semibold tracking-tight">New page</h1>
        <dl className="text-muted-foreground mt-6 space-y-2 text-sm">
          <div className="flex gap-2">
            <dt className="w-28 shrink-0">Properties</dt>
            <dd>Added after you save this page</dd>
          </div>
        </dl>
        <section className="mt-8">
          <h2 className="text-muted-foreground mb-2 text-sm font-medium">
            Discussions
          </h2>
          <p className="text-muted-foreground text-sm">
            Start writing to open discussions on this page.
          </p>
        </section>
      </div>
      <Separator className="my-8" />
      {error ? <p className="text-destructive mb-4 text-sm">{error}</p> : null}
      <TemplatePicker
        workspaceId={ws.data?.id}
        onChoose={(c) => void onChoose(c)}
      />
    </div>
  );
}
