"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";

import { Button } from "@acme/ui/button";
import { Input } from "@acme/ui/input";

import {
  useSetDefaultTemplate,
  useTemplate,
  useUpdateTemplate,
} from "../hooks/use-templates";
import type { NoteTemplate } from "../validators/template";
import { NotesEditor } from "./notes-editor";

export function TemplateEditorPage() {
  const params = useParams();
  const router = useRouter();
  const id = typeof params.id === "string" ? params.id : undefined;
  const tplQuery = useTemplate(id);
  const update = useUpdateTemplate();
  const setDefault = useSetDefaultTemplate();
  const [name, setName] = useState("");
  const [icon, setIcon] = useState("📄");
  const [content, setContent] = useState<NoteTemplate["content"]>([]);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const ready = useRef(false);

  const tpl = tplQuery.data;

  useEffect(() => {
    if (!tpl || ready.current) return;
    setName(tpl.name);
    setIcon(tpl.icon ?? "📄");
    setContent(tpl.content);
    ready.current = true;
  }, [tpl]);

  const save = (patch: {
    name?: string;
    icon?: string;
    content?: NoteTemplate["content"];
  }) => {
    if (!tpl) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      void update.mutateAsync({
        id: tpl.id,
        workspaceId: tpl.workspace_id,
        ...patch,
      });
    }, 600);
  };

  if (tplQuery.isLoading) {
    return (
      <div className="text-muted-foreground p-8 text-sm">Loading template…</div>
    );
  }

  if (!tpl) {
    return (
      <div className="p-8">
        <p className="text-muted-foreground text-sm">Template not found.</p>
        <Button asChild variant="link" className="mt-2 px-0">
          <Link href="/a/notes">Back</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <Button asChild variant="ghost" size="sm">
          <Link href="/a/notes">← Notes</Link>
        </Button>
        <Input
          className="w-14 text-center text-lg"
          value={icon}
          maxLength={4}
          onChange={(e) => {
            const next = e.target.value;
            setIcon(next);
            save({ icon: next });
          }}
          aria-label="Icon"
        />
        <Input
          className="flex-1 text-lg font-semibold"
          value={name}
          onChange={(e) => {
            const next = e.target.value;
            setName(next);
            save({ name: next });
          }}
        />
        <Button
          type="button"
          variant="outline"
          disabled={setDefault.isPending || tpl.is_default}
          onClick={() =>
            void setDefault.mutateAsync({
              workspaceId: tpl.workspace_id,
              templateId: tpl.id,
            })
          }
        >
          {tpl.is_default ? "Default template" : "Set as default"}
        </Button>
        <Button
          type="button"
          variant="secondary"
          onClick={() => router.push("/a/notes/new")}
        >
          Use template
        </Button>
      </div>
      <NotesEditor
        value={content}
        onChange={(next) => {
          setContent(next);
          save({ content: next });
        }}
        style="playground"
      />
    </div>
  );
}
