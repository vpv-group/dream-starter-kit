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

import {
  useCreateNoteComment,
  useNoteDiscussions,
} from "../hooks/use-comments";
import {
  useCreateNote,
  useDeleteNote,
  useNote,
  useUpdateNote,
  type NoteNotifyLevel,
} from "../hooks/use-notes";
import type { Note } from "../validators/note";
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
  const [content, setContent] = useState<Note["content"]>([]);
  const [shareOpen, setShareOpen] = useState(false);
  const [commentDraft, setCommentDraft] = useState("");
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hydrated = useRef(false);

  const note = noteQuery.data;

  useEffect(() => {
    if (!note || hydrated.current) return;
    setTitle(note.title);
    setContent(note.content);
    hydrated.current = true;
  }, [note]);

  const scheduleSave = useCallback(
    (patch: { title?: string; content?: Note["content"] }) => {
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

  const notifyLevel = (note as Note & { notify_level?: NoteNotifyLevel })
    ?.notify_level;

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

  return (
    <div className="flex min-h-full flex-col">
      <header className="border-b px-4 py-3 sm:px-6">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-2">
          <Link
            href="/a/notes"
            className="text-muted-foreground hover:text-foreground mr-2 hidden text-sm sm:inline"
          >
            Notes
          </Link>
          <Input
            value={title}
            onChange={(e) => {
              const next = e.target.value;
              setTitle(next);
              scheduleSave({ title: next || "Untitled" });
            }}
            className="h-auto flex-1 border-none text-lg font-semibold shadow-none focus-visible:ring-0"
            placeholder="Untitled"
          />
          <Badge variant="secondary" className="capitalize">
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
              <Button type="button" size="icon" variant="ghost">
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

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:px-6">
        <section className="text-muted-foreground mb-8 space-y-1 text-sm">
          <h2 className="text-foreground mb-2 font-medium">Properties</h2>
          <div className="grid grid-cols-[7rem_1fr] gap-y-1">
            <span>Created</span>
            <span>{formatWhen(note.created_at)}</span>
            <span>Last edited</span>
            <span>{formatWhen(note.updated_at)}</span>
          </div>
        </section>

        <section className="mb-10">
          <h2 className="mb-3 font-medium">Discussions</h2>
          <ul className="mb-4 space-y-3">
            {(discussions.data?.comments ?? []).map((c) => (
              <li
                key={c.id}
                className="rounded-md border px-3 py-2 text-sm"
              >
                {c.body?.trim() || "Comment"}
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

        <Separator className="mb-8" />

        <NotesEditor
          value={content}
          onChange={(next) => {
            setContent(next);
            scheduleSave({ content: next });
          }}
          style="playground"
        />
      </main>

      <ShareDialog
        note={{ ...note, title }}
        open={shareOpen}
        onOpenChange={setShareOpen}
      />
    </div>
  );
}
