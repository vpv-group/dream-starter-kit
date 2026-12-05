"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { format } from "date-fns";
import {
  LinkIcon,
  MoreHorizontalIcon,
  Share2Icon,
  Trash2Icon,
} from "lucide-react";

import { Badge } from "@acme/ui/badge";
import { Button } from "@acme/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@acme/ui/dropdown-menu";
import { Input } from "@acme/ui/input";
import { Separator } from "@acme/ui/separator";
import { Textarea } from "@acme/ui/textarea";

import type { Note, NoteNotifyLevel } from "../validators/note";
import {
  useCreateNoteComment,
  useNoteDiscussions,
} from "../hooks/use-comments";
import {
  useCreateNote,
  useDeleteNote,
  useNote,
  useUpdateNote,
} from "../hooks/use-notes";
import { NotesEditor } from "./notes-editor";
import { ShareDialog } from "./share-dialog";

function formatWhen(iso: string) {
  try {
    return format(new Date(iso), "MMM d, yyyy 'at' h:mm a");
  } catch {
    return iso;
  }
}

export function NoteEditorPage() {
  const params = useParams();
  const router = useRouter();
  const id = typeof params.id === "string" ? params.id : undefined;
  const noteQuery = useNote(id);
  const updateNote = useUpdateNote();
  const deleteNote = useDeleteNote();
  const createNote = useCreateNote();
  const discussions = useNoteDiscussions(id);
  const addComment = useCreateNoteComment();

  const [title, setTitle] = useState("");
  const [icon, setIcon] = useState<string | null>(null);
  const [content, setContent] = useState<Note["content"]>([]);
  const [shareOpen, setShareOpen] = useState(false);
  const [commentDraft, setCommentDraft] = useState("");
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hydrated = useRef(false);

  const note = noteQuery.data;

  useEffect(() => {
    if (!note || hydrated.current) return;
    setTitle(note.title);
    setIcon(note.icon ?? null);
    setContent(note.content);
    hydrated.current = true;
  }, [note]);

  const scheduleSave = useCallback(
    (patch: {
      title?: string;
      content?: Note["content"];
      icon?: string | null;
    }) => {
      if (!id) return;
      if (saveTimer.current) clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(() => {
        void updateNote.mutateAsync({ id, ...patch });
      }, 600);
    },
    [id, updateNote],
  );

  useEffect(
    () => () => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
    },
    [],
  );

  const notifyLevel = note?.notify_level;

  if (noteQuery.isLoading) {
    return (
      <div className="text-muted-foreground p-8 text-sm">Loading note…</div>
    );
  }

  if (!note) {
    return (
      <div className="p-8">
        <p className="text-muted-foreground text-sm">Note not found.</p>
        <Button asChild variant="link" className="mt-2 px-0">
          <Link href="/a/notes">Back to library</Link>
        </Button>
      </div>
    );
  }

  const onDuplicate = async () => {
    const row = await createNote.mutateAsync({
      workspaceId: note.workspace_id,
      folderId: note.folder_id,
      title: `Copy of ${note.title}`,
      content: note.content,
      icon: note.icon,
      visibility: note.visibility,
    });
    router.push(`/a/notes/${row.id}`);
  };

  const crumbTitle = title.trim() || "Untitled";

  return (
    <div className="flex min-h-full flex-col">
      <header className="border-b px-4 py-2.5 sm:px-6">
        <div className="mx-auto flex max-w-3xl items-center gap-2">
          <nav
            aria-label="Breadcrumb"
            className="text-muted-foreground min-w-0 flex-1 truncate text-sm"
          >
            <Link href="/a/notes" className="hover:text-foreground">
              Notes
            </Link>
            <span className="mx-1.5" aria-hidden>
              ›
            </span>
            <span className="text-foreground">
              {icon ? <span className="mr-1">{icon}</span> : null}
              {crumbTitle}
            </span>
          </nav>
          <Badge
            variant="secondary"
            className="hidden capitalize sm:inline-flex"
          >
            {note.visibility}
          </Badge>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => setShareOpen(true)}
          >
            <Share2Icon className="mr-1 size-4" />
            Share
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                aria-label="More actions"
              >
                <MoreHorizontalIcon className="size-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={() => void onDuplicate()}>
                Duplicate
              </DropdownMenuItem>
              <DropdownMenuItem
                onSelect={() =>
                  void navigator.clipboard.writeText(
                    `${window.location.origin}/a/notes/${note.id}`,
                  )
                }
              >
                <LinkIcon className="size-4" />
                Copy link
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuLabel>Notify me</DropdownMenuLabel>
              <DropdownMenuRadioGroup
                value={notifyLevel ?? "mentions"}
                onValueChange={(v) =>
                  void updateNote.mutateAsync({
                    id: note.id,
                    notifyLevel: v as NoteNotifyLevel,
                  })
                }
              >
                <DropdownMenuRadioItem value="all">All</DropdownMenuRadioItem>
                <DropdownMenuRadioItem value="mentions">
                  Mentions
                </DropdownMenuRadioItem>
                <DropdownMenuRadioItem value="important">
                  Important
                </DropdownMenuRadioItem>
                <DropdownMenuRadioItem value="none">None</DropdownMenuRadioItem>
              </DropdownMenuRadioGroup>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                className="text-destructive focus:text-destructive"
                onSelect={() =>
                  void deleteNote.mutateAsync(note.id).then(() => {
                    router.push("/a/notes");
                  })
                }
              >
                <Trash2Icon className="size-4" />
                Delete
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-8 sm:px-6">
        <div className="mb-2">
          <Input
            value={icon ?? ""}
            onChange={(e) => {
              const next = e.target.value.slice(0, 8) || null;
              setIcon(next);
              scheduleSave({ icon: next });
            }}
            className="h-auto w-16 border-none bg-transparent p-0 text-4xl shadow-none focus-visible:ring-0"
            placeholder="📄"
            aria-label="Note icon"
          />
        </div>
        <Input
          value={title}
          onChange={(e) => {
            const next = e.target.value;
            setTitle(next);
            scheduleSave({ title: next || "Untitled" });
          }}
          className="mb-6 h-auto border-none bg-transparent p-0 text-4xl font-semibold tracking-tight shadow-none focus-visible:ring-0"
          placeholder="Untitled"
          aria-label="Note title"
        />

        <dl className="text-muted-foreground mb-8 grid grid-cols-[6.5rem_1fr] gap-x-3 gap-y-1 text-sm">
          <dt>Created</dt>
          <dd>{formatWhen(note.created_at)}</dd>
          <dt>Last edited</dt>
          <dd>{formatWhen(note.updated_at)}</dd>
        </dl>

        <NotesEditor
          value={content}
          onChange={(next) => {
            setContent(next);
            scheduleSave({ content: next });
          }}
          style="playground"
        />

        <Separator className="my-10" />

        <section>
          <h2 className="mb-3 text-sm font-medium">Discussions</h2>
          <ul className="mb-4 space-y-3">
            {(discussions.data?.comments ?? []).map((c) => (
              <li
                key={c.id}
                className="border-border border-b py-2 text-sm last:border-0"
              >
                {c.body?.trim() ? c.body.trim() : "Comment"}
              </li>
            ))}
          </ul>
          <form
            className="flex flex-col gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (!commentDraft.trim() || !id) return;
              void addComment
                .mutateAsync({
                  noteId: id,
                  workspaceId: note.workspace_id,
                  body: commentDraft,
                })
                .then(() => setCommentDraft(""));
            }}
          >
            <Textarea
              placeholder="Add a comment…"
              value={commentDraft}
              onChange={(e) => setCommentDraft(e.target.value)}
              rows={2}
            />
            <div className="flex justify-end">
              <Button
                type="submit"
                size="sm"
                disabled={addComment.isPending || !commentDraft.trim()}
              >
                Comment
              </Button>
            </div>
          </form>
        </section>
      </main>

      <ShareDialog
        note={{ ...note, title, icon }}
        open={shareOpen}
        onOpenChange={setShareOpen}
      />
    </div>
  );
}
