"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { formatDistanceToNow } from "date-fns";
import {
  LinkIcon,
  MessageSquareIcon,
  Share2Icon,
  StarIcon,
} from "lucide-react";

import { useSession, useSupabase } from "@acme/api";
import { useProfile } from "@acme/app";
import { Badge } from "@acme/ui/badge";
import { Button } from "@acme/ui/button";

import type { Note, NoteNotifyLevel } from "../validators/note";
import type { TocHeading } from "./note-toc-rail";
import {
  useMarkCommentsSeen,
  useToggleCommentReaction,
} from "../hooks/use-comment-reactions";
import {
  useCreateNoteComment,
  useDeleteNoteComment,
  useNoteDiscussions,
  useResolveDiscussion,
  useUpdateNoteComment,
} from "../hooks/use-comments";
import { useAllFolders } from "../hooks/use-folders";
import {
  useNoteAnalytics,
  useRecordNoteEdit,
  useRecordNoteView,
} from "../hooks/use-note-analytics";
import { useNoteAuthors } from "../hooks/use-note-authors";
import {
  useAllNotes,
  useCreateNote,
  useDeleteNote,
  useNote,
  useUpdateNote,
} from "../hooks/use-notes";
import { NoteCommentsPanel } from "./note-comments-panel";
import { NoteCover } from "./note-cover";
import { NoteDiscussions } from "./note-discussions";
import { NotePageMenu } from "./note-page-menu";
import { collectWorkspaceTags, NoteProperties } from "./note-properties";
import { NoteTocRail } from "./note-toc-rail";
import type { DiscussionCommentDraft } from "./discussion-composer";
import { NotesEditor } from "./notes-editor";
import {
  exportNoteCsv,
  exportNoteDocx,
  exportNoteHtml,
  exportNoteMarkdown,
  exportNotePdf,
  importFileToNodes,
  serializeNoteMarkdown,
} from "./plate/adapters/notes-io";
import { NotesMentionablesProvider } from "./plate/adapters/notes-mentionables";
import { ShareDialog } from "./share-dialog";

function extractHeadings(content: Note["content"]): TocHeading[] {
  const out: TocHeading[] = [];
  content.forEach((node, i) => {
    const n = node as { type?: string; children?: { text?: string }[] };
    if (!n.type?.startsWith("h")) return;
    const level = Number(n.type.replace("h", "")) || 1;
    const title =
      (n.children ?? []).map((c) => c.text ?? "").join("") || "Untitled";
    out.push({ id: `heading-${i}`, title, level });
  });
  return out;
}

function countWords(content: Note["content"]): number {
  let text = "";
  const walk = (nodes: Note["content"]) => {
    for (const node of nodes) {
      const n = node as { text?: string; children?: Note["content"] };
      if (typeof n.text === "string") text += ` ${n.text}`;
      if (n.children) walk(n.children);
    }
  };
  walk(content);
  return text.trim() ? text.trim().split(/\s+/).length : 0;
}

export function NoteEditorPage() {
  const params = useParams();
  const router = useRouter();
  const supabase = useSupabase();
  const { user } = useSession();
  const profile = useProfile();
  const id = typeof params.id === "string" ? params.id : undefined;
  const noteQuery = useNote(id);
  const updateNote = useUpdateNote();
  const deleteNote = useDeleteNote();
  const createNote = useCreateNote();
  const discussions = useNoteDiscussions(id);
  const analytics = useNoteAnalytics(id);
  const recordView = useRecordNoteView();
  const recordEdit = useRecordNoteEdit();
  const addComment = useCreateNoteComment();
  const resolveDiscussion = useResolveDiscussion();
  const updateComment = useUpdateNoteComment();
  const deleteComment = useDeleteNoteComment();
  const react = useToggleCommentReaction();
  const markSeen = useMarkCommentsSeen();
  const viewRecorded = useRef<string | null>(null);
  const lastEditRecordedAt = useRef(0);
  const allowEditTracking = useRef(false);

  const [title, setTitle] = useState("");
  const [icon, setIcon] = useState<string | null>(null);
  const [coverUrl, setCoverUrl] = useState<string | null>(null);
  const [content, setContent] = useState<Note["content"]>([]);
  const [shareOpen, setShareOpen] = useState(false);
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [commentsSeenAt, setCommentsSeenAt] = useState<string | null>(null);
  const [editorStyle, setEditorStyle] = useState<
    "playground" | "editor-ai" | "basic"
  >("playground");
  const [showFixedToolbar, setShowFixedToolbar] = useState(true);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hydrated = useRef(false);
  const plateRef = useRef<{
    getApi: (p: unknown) => {
      markdown: {
        serialize: () => string;
        deserialize: (t: string) => Note["content"];
      };
    };
    api: {
      html: { deserialize: (a: { element: HTMLElement }) => Note["content"] };
    };
    children: Note["content"];
    tf: {
      setValue: (v: Note["content"]) => void;
      undo: () => void;
      insertNodes: (n: Note["content"]) => void;
    };
  } | null>(null);
  const importRef = useRef<HTMLInputElement>(null);
  const editorDomRef = useRef<HTMLDivElement>(null);

  const note = noteQuery.data;
  const folders = useAllFolders(note?.workspace_id);
  const allNotes = useAllNotes(note?.workspace_id);
  const workspaceTags = useMemo(
    () => collectWorkspaceTags(allNotes.data ?? []),
    [allNotes.data],
  );
  const [roleKind, setRoleKind] = useState<string | null>(null);
  const locked = !!(note?.locked_by && note.locked_at);
  const canLock =
    !!profile.data?.is_staff || roleKind === "staff" || roleKind === "partner";

  useEffect(() => {
    if (!user) return;
    void supabase.rpc("caller_role_kind").then(({ data }) => {
      if (typeof data === "string") setRoleKind(data);
    });
  }, [user, supabase]);

  useEffect(() => {
    if (!note || hydrated.current) return;
    setTitle(note.title);
    setIcon(note.icon ?? null);
    setCoverUrl(note.cover_url ?? null);
    setContent(note.content);
    hydrated.current = true;
    allowEditTracking.current = false;
    const t = setTimeout(() => {
      allowEditTracking.current = true;
    }, 1500);
    return () => clearTimeout(t);
  }, [note]);

  useEffect(() => {
    void fetch("/api/mod/notes/config")
      .then((r) => r.json())
      .then((j: { defaultEditorStyle?: typeof editorStyle }) => {
        if (j.defaultEditorStyle) setEditorStyle(j.defaultEditorStyle);
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!id || !user) return;
    void supabase
      .from("mod_notes_note_reads")
      .select("comments_seen_at")
      .eq("user_id", user.id)
      .eq("note_id", id)
      .maybeSingle()
      .then(({ data }) => {
        setCommentsSeenAt(
          (data as { comments_seen_at?: string } | null)?.comments_seen_at ??
            null,
        );
      });
  }, [id, user, supabase]);

  useEffect(() => {
    if (!note || !user || viewRecorded.current === note.id) return;
    viewRecorded.current = note.id;
    void recordView.mutateAsync({
      noteId: note.id,
      workspaceId: note.workspace_id,
    });
  }, [note, user, recordView]);

  const scheduleSave = useCallback(
    (patch: Record<string, unknown>) => {
      if (!id || !note) return;
      if (saveTimer.current) clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(() => {
        void updateNote.mutateAsync({ id, ...patch }).then(() => {
          const tracksEdit =
            patch.content !== undefined ||
            patch.title !== undefined ||
            patch.icon !== undefined ||
            patch.coverUrl !== undefined;
          if (!tracksEdit || !allowEditTracking.current) return;
          const now = Date.now();
          if (now - lastEditRecordedAt.current < 15_000) return;
          lastEditRecordedAt.current = now;
          void recordEdit.mutateAsync({
            noteId: note.id,
            workspaceId: note.workspace_id,
            title: typeof patch.title === "string" ? patch.title : note.title,
            content: patch.content ?? note.content,
            icon:
              patch.icon !== undefined
                ? (patch.icon as string | null)
                : note.icon,
            coverUrl:
              patch.coverUrl !== undefined
                ? (patch.coverUrl as string | null)
                : note.cover_url,
          });
        });
      }, 600);
    },
    [id, note, updateNote, recordEdit],
  );

  useEffect(
    () => () => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
    },
    [],
  );

  const headings = useMemo(() => extractHeadings(content), [content]);
  const wordCount = useMemo(() => countWords(content), [content]);
  const unreadCount = useMemo(() => {
    if (!user) return 0;
    const seen = commentsSeenAt ? new Date(commentsSeenAt).getTime() : 0;
    return (discussions.data?.comments ?? []).filter(
      (c) =>
        c.created_by !== user.id && new Date(c.created_at).getTime() > seen,
    ).length;
  }, [discussions.data?.comments, commentsSeenAt, user]);

  const actorIds = useMemo(() => {
    const ids: string[] = [];
    if (note?.created_by) ids.push(note.created_by);
    if (note?.updated_by) ids.push(note.updated_by);
    for (const row of analytics.data?.activity ?? []) {
      if (row.actor_id) ids.push(row.actor_id);
    }
    for (const row of analytics.data?.reads ?? []) {
      ids.push(row.user_id);
    }
    for (const c of discussions.data?.comments ?? []) {
      ids.push(c.created_by);
    }
    if (user?.id) ids.push(user.id);
    return ids;
  }, [
    note,
    analytics.data?.activity,
    analytics.data?.reads,
    discussions.data?.comments,
    user,
  ]);
  const authors = useNoteAuthors(actorIds);

  const profiles = useMemo(() => {
    const map: Record<
      string,
      { id: string; display_name?: string | null; avatar_url?: string | null }
    > = { ...(authors.data ?? {}) };
    if (profile.data) {
      map[profile.data.id] = {
        id: profile.data.id,
        display_name: profile.data.display_name,
        avatar_url: profile.data.avatar_url,
      };
    }
    return map;
  }, [authors.data, profile.data]);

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

  const crumbTitle = title.trim() || "Untitled";
  const openComments = () => {
    setCommentsOpen(true);
    if (id)
      void markSeen
        .mutateAsync(id)
        .then(() => setCommentsSeenAt(new Date().toISOString()));
  };

  const currentUserProfile = profile.data
    ? {
        id: profile.data.id,
        display_name: profile.data.display_name,
        avatar_url: profile.data.avatar_url,
      }
    : null;

  const postComment = async (
    draft: DiscussionCommentDraft,
    opts?: { parentId?: string | null },
  ) => {
    const parent = opts?.parentId
      ? (discussions.data?.comments ?? []).find((c) => c.id === opts.parentId)
      : undefined;
    await addComment.mutateAsync({
      noteId: note.id,
      workspaceId: note.workspace_id,
      body: draft.body,
      contentRich: draft.contentRich,
      mentionedUserIds: draft.mentionedUserIds,
      parentId: opts?.parentId ?? null,
      discussionId: parent?.discussion_id,
    });
  };

  const copyCommentLink = (commentId: string) => {
    const url = `${window.location.origin}${window.location.pathname}#comment-${commentId}`;
    void navigator.clipboard.writeText(url);
  };

  const markCommentUnread = (commentId: string) => {
    const comment = (discussions.data?.comments ?? []).find(
      (c) => c.id === commentId,
    );
    if (!comment || !id || !user) return;
    const earlier = new Date(
      new Date(comment.created_at).getTime() - 1,
    ).toISOString();
    setCommentsSeenAt(earlier);
    void supabase.from("mod_notes_note_reads").upsert(
      {
        user_id: user.id,
        note_id: id,
        comments_seen_at: earlier,
      } as never,
      { onConflict: "user_id,note_id" },
    );
  };

  return (
    <NotesMentionablesProvider noteId={note.id}>
    <div className="relative flex min-h-full items-stretch">
      <div className="flex min-h-full min-w-0 flex-1 flex-col">
        <NoteTocRail
          headings={headings}
          onNavigate={(hid) => {
            const el = document.getElementById(hid);
            el?.scrollIntoView({ behavior: "smooth", block: "start" });
          }}
        />

        <header className="border-border flex h-12 max-h-12 min-h-12 shrink-0 items-center overflow-hidden border-b px-4 sm:px-6">
          <div className="mx-auto flex h-full w-full max-w-3xl items-center gap-2">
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
            <span className="text-muted-foreground hidden text-xs sm:inline">
              Edited{" "}
              {formatDistanceToNow(new Date(note.updated_at), {
                addSuffix: true,
              })}
            </span>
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
            <Button
              type="button"
              size="icon"
              variant="ghost"
              aria-label="Copy link"
              onClick={() =>
                void navigator.clipboard.writeText(
                  `${window.location.origin}/a/notes/${note.id}`,
                )
              }
            >
              <LinkIcon className="size-4" />
            </Button>
            <Button
              type="button"
              size="icon"
              variant="ghost"
              aria-label="Comments"
              className="relative"
              onClick={openComments}
            >
              <MessageSquareIcon className="size-4" />
              {unreadCount > 0 ? (
                <span className="bg-destructive text-destructive-foreground absolute -end-0.5 -top-0.5 flex size-4 items-center justify-center rounded-full text-[10px]">
                  {unreadCount}
                </span>
              ) : null}
            </Button>
            <Button
              type="button"
              size="icon"
              variant="ghost"
              aria-label="Favorite"
              disabled
            >
              <StarIcon className="size-4" />
            </Button>
            <NotePageMenu
              canLock={canLock}
              locked={locked}
              notifyLevel={note.notify_level}
              lastEditedAt={note.updated_at}
              editorName={profile.data?.display_name ?? undefined}
              wordCount={wordCount}
              showToolbar={showFixedToolbar}
              onShowToolbarChange={setShowFixedToolbar}
              onCopyLink={() =>
                void navigator.clipboard.writeText(
                  `${window.location.origin}/a/notes/${note.id}`,
                )
              }
              onCopyMarkdown={() => {
                const ed = plateRef.current;
                if (!ed) return;
                void navigator.clipboard.writeText(serializeNoteMarkdown(ed));
              }}
              onDuplicate={() => {
                void createNote
                  .mutateAsync({
                    workspaceId: note.workspace_id,
                    folderId: note.folder_id,
                    title: `Copy of ${note.title}`,
                    content: note.content,
                    icon: note.icon,
                    coverUrl: note.cover_url,
                    visibility: note.visibility,
                  })
                  .then((row) => router.push(`/a/notes/${row.id}`));
              }}
              folders={(folders.data ?? []).map((f) => ({
                id: f.id,
                name: f.name,
              }))}
              currentFolderId={note.folder_id}
              onMoveTo={(folderId) => {
                void updateNote.mutateAsync({ id: note.id, folderId });
              }}
              onUpdates={openComments}
              onNotifyLevel={(level: NoteNotifyLevel) =>
                void updateNote.mutateAsync({ id: note.id, notifyLevel: level })
              }
              onLockChange={(next) => {
                if (!canLock || !user) return;
                void updateNote.mutateAsync({
                  id: note.id,
                  lockedBy: next ? user.id : null,
                  lockedAt: next ? new Date().toISOString() : null,
                });
              }}
              onDelete={() =>
                void deleteNote.mutateAsync(note.id).then(() => {
                  router.push("/a/notes");
                })
              }
              onUndo={() => plateRef.current?.tf.undo()}
              onImport={() => importRef.current?.click()}
              onExport={(format) => {
                const ed = plateRef.current;
                if (!ed) return;
                const value = ed.children as never;
                if (format === "markdown") void exportNoteMarkdown(ed);
                else if (format === "html") void exportNoteHtml(value);
                else if (format === "csv") void exportNoteCsv(value);
                else if (format === "docx") void exportNoteDocx(value);
                else if (editorDomRef.current) {
                  void exportNotePdf(editorDomRef.current);
                }
              }}
              onTranslate={() => undefined}
              onVersionHistory={() => openComments()}
            />
          </div>
        </header>

        <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-8 sm:px-6">
          <NoteCover
            coverUrl={coverUrl}
            icon={icon}
            readOnly={locked}
            onCoverChange={(url) => {
              setCoverUrl(url);
              scheduleSave({ coverUrl: url });
            }}
            onIconChange={(next) => {
              setIcon(next);
              scheduleSave({ icon: next });
            }}
          />
          <input
            value={title}
            readOnly={locked}
            onChange={(e) => {
              const next = e.target.value;
              setTitle(next);
              scheduleSave({ title: next || "Untitled" });
            }}
            className="placeholder:text-muted-foreground mb-6 w-full bg-transparent text-4xl font-semibold tracking-tight outline-none"
            placeholder="Untitled"
            aria-label="Note title"
          />

          <NoteProperties
            readOnly={locked}
            availableTags={workspaceTags}
            value={{
              createdAt: note.created_at,
              dueAt: note.due_at,
              tags: note.tags,
              linkUrl: note.link_url,
            }}
            onChange={(patch) => {
              if (patch.dueAt !== undefined)
                scheduleSave({ dueAt: patch.dueAt });
              if (patch.tags !== undefined) scheduleSave({ tags: patch.tags });
              if (patch.linkUrl !== undefined) {
                scheduleSave({ linkUrl: patch.linkUrl });
              }
            }}
          />

          <div className="mt-8">
            <NoteDiscussions
              comments={discussions.data?.comments ?? []}
              discussions={discussions.data?.discussions ?? []}
              currentUserId={user?.id}
              currentUser={currentUserProfile}
              profiles={profiles}
              commentsSeenAt={commentsSeenAt}
              onOpen={() => openComments()}
              onReact={(commentId, emoji) =>
                void react.mutateAsync({ commentId, noteId: note.id, emoji })
              }
              onResolve={(discussionId) => {
                const d = (discussions.data?.discussions ?? []).find(
                  (row) => row.id === discussionId,
                );
                void resolveDiscussion.mutateAsync({
                  discussionId,
                  noteId: note.id,
                  resolved: !d?.is_resolved,
                });
              }}
              onEdit={(commentId, body) =>
                void updateComment.mutateAsync({
                  commentId,
                  noteId: note.id,
                  body,
                })
              }
              onDelete={(commentId) =>
                void deleteComment.mutateAsync({
                  commentId,
                  noteId: note.id,
                })
              }
              onCopyLink={copyCommentLink}
              onMarkUnread={markCommentUnread}
              onAddComment={async (draft) => {
                await postComment(draft);
              }}
              onReply={async (parentId, draft) => {
                await postComment(draft, { parentId });
              }}
            />
          </div>

          <div ref={editorDomRef} className="mt-8">
            {content.map((node, i) => {
              const n = node as { type?: string };
              if (n.type?.startsWith("h")) {
                return (
                  <div key={i} id={`heading-${i}`} className="scroll-mt-24" />
                );
              }
              return null;
            })}
            <NotesEditor
              value={content}
              style={editorStyle}
              readOnly={locked}
              hideToolbars={locked}
              hideFixedToolbar={!showFixedToolbar}
              editorRef={plateRef as never}
              onChange={(next) => {
                setContent(next);
                scheduleSave({ content: next });
              }}
            />
          </div>
        </main>

        <ShareDialog note={note} open={shareOpen} onOpenChange={setShareOpen} />
        <input
          ref={importRef}
          type="file"
          className="hidden"
          accept=".md,.mdx,.txt,.html,.htm,.docx,.csv,.pdf,.epub"
          onChange={(e) => {
            const file = e.target.files?.[0];
            const ed = plateRef.current;
            if (!file || !ed) return;
            void importFileToNodes(ed as never, file).then((nodes) => {
              ed.tf.insertNodes(nodes);
              setContent(ed.children);
              scheduleSave({ content: ed.children });
            });
            e.target.value = "";
          }}
        />
      </div>

      <NoteCommentsPanel
        open={commentsOpen}
        onOpenChange={setCommentsOpen}
        noteTitle={crumbTitle}
        comments={discussions.data?.comments ?? []}
        discussions={discussions.data?.discussions ?? []}
        currentUserId={user?.id}
        currentUser={currentUserProfile}
        profiles={profiles}
        commentsSeenAt={commentsSeenAt}
        createdAt={note.created_at}
        updatedAt={note.updated_at}
        createdBy={note.created_by}
        updatedBy={note.updated_by}
        activity={analytics.data?.activity ?? []}
        reads={analytics.data?.reads ?? []}
        notifyLevel={note.notify_level ?? "mentions"}
        onNotifyLevel={(level: NoteNotifyLevel) =>
          void updateNote.mutateAsync({ id: note.id, notifyLevel: level })
        }
        onAddComment={async (draft) => {
          await postComment(draft);
        }}
        onReply={async (parentId, draft) => {
          await postComment(draft, { parentId });
        }}
        onReact={(commentId, emoji) =>
          void react.mutateAsync({ commentId, noteId: note.id, emoji })
        }
        onResolve={(discussionId) => {
          const d = (discussions.data?.discussions ?? []).find(
            (row) => row.id === discussionId,
          );
          void resolveDiscussion.mutateAsync({
            discussionId,
            noteId: note.id,
            resolved: !d?.is_resolved,
          });
        }}
        onEdit={(commentId, body) =>
          void updateComment.mutateAsync({
            commentId,
            noteId: note.id,
            body,
          })
        }
        onDelete={(commentId) =>
          void deleteComment.mutateAsync({
            commentId,
            noteId: note.id,
          })
        }
        onCopyLink={copyCommentLink}
        onMarkUnread={markCommentUnread}
        onOpenThread={() => {
          document.getElementById("discussions")?.scrollIntoView({
            behavior: "smooth",
          });
        }}
      />
    </div>
    </NotesMentionablesProvider>
  );
}
