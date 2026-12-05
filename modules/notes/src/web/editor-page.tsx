"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { formatDistanceToNow } from "date-fns";
import {
  LinkIcon,
  MessageSquareIcon,
  PencilLineIcon,
  Share2Icon,
  StarIcon,
  XIcon,
} from "lucide-react";

import { useSession, useSupabase } from "@acme/api";
import { useProfile } from "@acme/app";
import { cn } from "@acme/ui";
import { Badge } from "@acme/ui/badge";
import { Button } from "@acme/ui/button";
import { Input } from "@acme/ui/input";
import { toast } from "@acme/ui/toast";

import type { NoteAppearance } from "../validators/appearance";
import type { Note, NoteNotifyLevel } from "../validators/note";
import type { DiscussionCommentDraft } from "./discussion-composer";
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
import {
  extractSuggestionsFromContent,
  parseSuggestionDocumentContent,
  suggestionCommentBody,
  suggestionDocumentContent,
} from "../suggestion-utils";
import {
  DEFAULT_NOTE_APPEARANCE,
  parseNoteAppearance,
} from "../validators/appearance";
import { NoteCommentsPanel } from "./note-comments-panel";
import { NoteCover } from "./note-cover";
import { NoteDiscussions } from "./note-discussions";
import { NotePageMenu } from "./note-page-menu";
import { collectWorkspaceTags, NoteProperties } from "./note-properties";
import { NoteTocRail } from "./note-toc-rail";
import { NoteTranslationBanner } from "./note-translation-banner";
import { NoteVersionHistory } from "./note-version-history";
import { NotesAiPanel } from "./notes-ai-panel";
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
import {
  acceptNotesSuggestion,
  rejectNotesSuggestion,
  setNotesSuggesting,
} from "./plate/adapters/notes-suggestion-actions";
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
  const [aiOpen, setAiOpen] = useState(false);
  const [suggesting, setSuggesting] = useState(false);
  const [appearance, setAppearance] = useState<NoteAppearance>(
    DEFAULT_NOTE_APPEARANCE,
  );
  const [commentsSeenAt, setCommentsSeenAt] = useState<string | null>(null);
  const [editorStyle, setEditorStyle] = useState<
    "playground" | "editor-ai" | "basic"
  >("playground");
  const [showFixedToolbar, setShowFixedToolbar] = useState(true);
  const [lockOverride, setLockOverride] = useState<boolean | null>(null);
  const [translating, setTranslating] = useState(false);
  const [versionHistoryOpen, setVersionHistoryOpen] = useState(false);
  const [translation, setTranslation] = useState<{
    languageId: string;
    languageLabel: string;
    content: Note["content"];
    title: string;
  } | null>(null);
  const sourceContentRef = useRef<Note["content"] | null>(null);
  const sourceTitleRef = useRef<string | null>(null);
  const translateAbort = useRef<AbortController | null>(null);
  const syncedSuggestionIds = useRef<Set<string>>(new Set());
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
  const lockedFromNote = !!(note?.locked_by && note.locked_at);
  const locked = lockOverride ?? lockedFromNote;
  const translationActive = !!translation || translating;
  const editorReadOnly = locked || translationActive;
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
    setAppearance(
      parseNoteAppearance((note as Note & { appearance?: unknown }).appearance),
    );
    hydrated.current = true;
    allowEditTracking.current = false;
    const t = setTimeout(() => {
      allowEditTracking.current = true;
    }, 1500);
    return () => clearTimeout(t);
  }, [note]);

  // Reset ephemeral UI when navigating between notes.
  const [ephemeralNoteId, setEphemeralNoteId] = useState(id);
  if (id !== ephemeralNoteId) {
    setEphemeralNoteId(id);
    setSuggesting(false);
    setAiOpen(false);
    setLockOverride(null);
    setTranslation(null);
    setTranslating(false);
    setVersionHistoryOpen(false);
  }

  // Clear optimistic lock once the server note catches up.
  if (lockOverride !== null && lockOverride === lockedFromNote) {
    setLockOverride(null);
  }

  useEffect(() => {
    hydrated.current = false;
    sourceContentRef.current = null;
    sourceTitleRef.current = null;
    translateAbort.current?.abort();
    translateAbort.current = null;
    syncedSuggestionIds.current = new Set();
  }, [id]);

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
      // Never persist the temporary translation overlay onto the source note.
      if (translation || translating) return;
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
    [id, note, updateNote, recordEdit, translation, translating],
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

  const crumbTitleLive = title.trim() || "Untitled";
  const pageMarkdown = useMemo(() => {
    const lines: string[] = [`# ${crumbTitleLive}`, ""];
    const walk = (nodes: Note["content"]) => {
      for (const node of nodes) {
        const n = node as {
          type?: string;
          text?: string;
          children?: Note["content"];
        };
        if (typeof n.text === "string") lines.push(n.text);
        if (n.children) walk(n.children);
        if (n.type === "p" || n.type?.startsWith("h")) lines.push("\n");
      }
    };
    walk(content);
    return lines.join("").trim();
  }, [content, crumbTitleLive]);

  // Remember suggestion discussions already on the server.
  useEffect(() => {
    for (const d of discussions.data?.discussions ?? []) {
      const sid = parseSuggestionDocumentContent(d.document_content);
      if (sid) syncedSuggestionIds.current.add(sid);
    }
  }, [discussions.data?.discussions]);

  // Sync new Plate suggestions into discussion comments while suggesting
  // (or whenever content gains suggestion marks not yet on the server).
  // Opening the comments panel happens when Suggest edits is toggled on.
  useEffect(() => {
    if (!note || !user || !discussions.isSuccess) return;
    const extracted = extractSuggestionsFromContent(content);
    if (extracted.length === 0) return;
    for (const s of extracted) {
      if (syncedSuggestionIds.current.has(s.suggestionId)) continue;
      syncedSuggestionIds.current.add(s.suggestionId);
      const body = suggestionCommentBody(s);
      void addComment.mutateAsync({
        noteId: note.id,
        workspaceId: note.workspace_id,
        body,
        contentRich: [{ type: "p", children: [{ text: body }] }],
        documentContent: suggestionDocumentContent(s.suggestionId),
      });
    }
  }, [content, note, user, addComment, discussions.isSuccess]);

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

  const crumbTitle = crumbTitleLive;
  const openComments = () => {
    setAiOpen(false);
    setCommentsOpen(true);
    if (id)
      void markSeen
        .mutateAsync(id)
        .then(() => setCommentsSeenAt(new Date().toISOString()));
  };

  const openAiPanel = () => {
    setCommentsOpen(false);
    setAiOpen(true);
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

  const handleAppearanceChange = (next: NoteAppearance) => {
    setAppearance(next);
    scheduleSave({ appearance: next });
  };

  const handleAcceptSuggestion = (
    discussionId: string,
    suggestionId: string,
  ) => {
    acceptNotesSuggestion(plateRef.current as never, suggestionId);
    const next = plateRef.current?.children;
    if (next) {
      setContent(next);
      scheduleSave({ content: next });
    }
    void resolveDiscussion.mutateAsync({
      discussionId,
      noteId: note.id,
      resolved: true,
    });
  };

  const handleDeclineSuggestion = (
    discussionId: string,
    suggestionId: string,
  ) => {
    rejectNotesSuggestion(plateRef.current as never, suggestionId);
    const next = plateRef.current?.children;
    if (next) {
      setContent(next);
      scheduleSave({ content: next });
    }
    void resolveDiscussion.mutateAsync({
      discussionId,
      noteId: note.id,
      resolved: true,
    });
  };

  const stopSuggesting = () => {
    setSuggesting(false);
    setNotesSuggesting(plateRef.current as never, false);
  };

  const mainMaxWidth = appearance.fullWidth ? "max-w-5xl" : "max-w-3xl";
  const fontClass =
    appearance.font === "serif"
      ? "font-serif"
      : appearance.font === "mono"
        ? "font-mono"
        : "font-sans";
  const textSizeClass = appearance.smallText ? "text-sm" : "text-base";

  return (
    <NotesMentionablesProvider noteId={note.id}>
      <div className="relative flex min-h-full items-stretch">
        <div className="flex min-h-full min-w-0 flex-1 flex-col">
          {appearance.showToc ? (
            <NoteTocRail
              headings={headings}
              onNavigate={(hid) => {
                const el = document.getElementById(hid);
                el?.scrollIntoView({ behavior: "smooth", block: "start" });
              }}
            />
          ) : null}

          <header className="border-border flex h-12 max-h-12 min-h-12 shrink-0 items-center overflow-hidden border-b px-4 sm:px-6">
            <div
              className={cn(
                "mx-auto flex h-full w-full items-center gap-2",
                mainMaxWidth,
              )}
            >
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
              {suggesting ? (
                <div
                  className="inline-flex h-8 items-center gap-1 rounded-full border border-sky-300 bg-sky-50 px-2.5 text-sky-700"
                  role="status"
                >
                  <PencilLineIcon className="size-3.5" />
                  <span className="text-xs font-medium">Suggesting</span>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="ms-0.5 size-auto rounded-full p-0.5 hover:bg-sky-100"
                    aria-label="End suggesting"
                    onClick={stopSuggesting}
                  >
                    <XIcon className="size-3.5" />
                  </Button>
                </div>
              ) : null}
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
                appearance={appearance}
                onAppearanceChange={handleAppearanceChange}
                onUseWithAi={openAiPanel}
                suggesting={suggesting}
                onSuggestEdits={() => {
                  if (suggesting) stopSuggesting();
                  else {
                    setSuggesting(true);
                    setNotesSuggesting(plateRef.current as never, true);
                    openComments();
                  }
                }}
                onNotifyLevel={(level: NoteNotifyLevel) =>
                  void updateNote.mutateAsync({
                    id: note.id,
                    notifyLevel: level,
                  })
                }
                onLockChange={(next) => {
                  if (!canLock || !user) return;
                  setLockOverride(next);
                  void updateNote
                    .mutateAsync({
                      id: note.id,
                      lockedBy: next ? user.id : null,
                      lockedAt: next ? new Date().toISOString() : null,
                    })
                    .catch(() => {
                      setLockOverride(null);
                      toast.error("Could not update page lock");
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
                translating={translating}
                translatedToLabel={translation?.languageLabel ?? null}
                onStopTranslate={() => {
                  translateAbort.current?.abort();
                  translateAbort.current = null;
                  setTranslating(false);
                  if (sourceContentRef.current) {
                    setContent(sourceContentRef.current);
                    plateRef.current?.tf.setValue(sourceContentRef.current);
                  }
                  if (sourceTitleRef.current !== null) {
                    setTitle(sourceTitleRef.current);
                  }
                  setTranslation(null);
                  sourceContentRef.current = null;
                  sourceTitleRef.current = null;
                }}
                onTranslateTo={(languageId, languageLabel) => {
                  void (async () => {
                    const ed = plateRef.current;
                    const markdown = ed
                      ? serializeNoteMarkdown(ed)
                      : pageMarkdown;
                    if (!markdown.trim()) {
                      toast.error("Nothing to translate");
                      return;
                    }
                    translateAbort.current?.abort();
                    const ac = new AbortController();
                    translateAbort.current = ac;
                    if (!sourceContentRef.current) {
                      sourceContentRef.current = content;
                      sourceTitleRef.current = title;
                    }
                    setTranslating(true);
                    setTranslation(null);
                    try {
                      const res = await fetch("/api/mod/notes/ai/translate", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        signal: ac.signal,
                        body: JSON.stringify({
                          markdown,
                          targetLanguage: languageLabel,
                          sourceLanguage: "English",
                          noteTitle: crumbTitle,
                        }),
                      });
                      if (!res.ok) {
                        const err = (await res.json().catch(() => null)) as {
                          error?: string;
                        } | null;
                        throw new Error(err?.error ?? "Translation failed");
                      }
                      const json = (await res.json()) as {
                        markdown?: string;
                      };
                      const translatedMd = (json.markdown ?? "").trim();
                      let nextContent: Note["content"] = [
                        { type: "p", children: [{ text: translatedMd }] },
                      ];
                      if (ed) {
                        try {
                          const { MarkdownPlugin } =
                            await import("@platejs/markdown");
                          nextContent = ed
                            .getApi(MarkdownPlugin)
                            .markdown.deserialize(translatedMd);
                        } catch {
                          /* keep paragraph fallback */
                        }
                      }
                      setContent(nextContent);
                      ed?.tf.setValue(nextContent);
                      setTranslation({
                        languageId,
                        languageLabel,
                        content: nextContent,
                        title: crumbTitle,
                      });
                    } catch (err) {
                      if ((err as Error).name === "AbortError") return;
                      toast.error(
                        err instanceof Error
                          ? err.message
                          : "Translation failed",
                      );
                      // sourceContentRef is seeded before the request starts.
                      setContent(sourceContentRef.current);
                      plateRef.current?.tf.setValue(sourceContentRef.current);
                      setTranslation(null);
                    } finally {
                      setTranslating(false);
                      translateAbort.current = null;
                    }
                  })();
                }}
                onVersionHistory={() => {
                  setAiOpen(false);
                  setCommentsOpen(false);
                  setVersionHistoryOpen(true);
                }}
              />
            </div>
          </header>

          {translationActive ? (
            <NoteTranslationBanner
              languageLabel={translation?.languageLabel ?? "…"}
              busy={translating && !translation}
              onDismiss={() => {
                translateAbort.current?.abort();
                setTranslating(false);
                if (sourceContentRef.current) {
                  setContent(sourceContentRef.current);
                  plateRef.current?.tf.setValue(sourceContentRef.current);
                }
                if (sourceTitleRef.current !== null) {
                  setTitle(sourceTitleRef.current);
                }
                setTranslation(null);
                sourceContentRef.current = null;
                sourceTitleRef.current = null;
              }}
              onDuplicateToEdit={() => {
                const translated = translation?.content ?? content;
                void createNote
                  .mutateAsync({
                    workspaceId: note.workspace_id,
                    folderId: note.folder_id,
                    title: `${crumbTitle} (${translation?.languageLabel ?? "translated"})`,
                    content: translated,
                    icon: note.icon,
                    coverUrl: note.cover_url,
                    visibility: note.visibility,
                  })
                  .then((row) => router.push(`/a/notes/${row.id}`))
                  .catch(() =>
                    toast.error("Could not duplicate translated page"),
                  );
              }}
            />
          ) : null}

          <main
            className={cn(
              "mx-auto w-full flex-1 px-4 py-8 sm:px-6",
              mainMaxWidth,
              fontClass,
              textSizeClass,
            )}
          >
            <NoteCover
              coverUrl={coverUrl}
              icon={icon}
              readOnly={editorReadOnly}
              onCoverChange={(url) => {
                setCoverUrl(url);
                scheduleSave({ coverUrl: url });
              }}
              onIconChange={(next) => {
                setIcon(next);
                scheduleSave({ icon: next });
              }}
            />
            <Input
              value={title}
              readOnly={editorReadOnly}
              onChange={(e) => {
                const next = e.target.value;
                setTitle(next);
                scheduleSave({ title: next || "Untitled" });
              }}
              className="placeholder:text-muted-foreground mb-6 h-auto border-0 bg-transparent px-0 text-4xl font-semibold tracking-tight shadow-none focus-visible:ring-0"
              placeholder="Untitled"
              aria-label="Note title"
            />

            <NoteProperties
              readOnly={editorReadOnly}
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
                if (patch.tags !== undefined)
                  scheduleSave({ tags: patch.tags });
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
                onAcceptSuggestion={handleAcceptSuggestion}
                onDeclineSuggestion={handleDeclineSuggestion}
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
                readOnly={editorReadOnly}
                hideToolbars={editorReadOnly}
                hideFixedToolbar={!showFixedToolbar || translationActive}
                suggesting={suggesting && !editorReadOnly}
                editorRef={plateRef as never}
                onChange={(next) => {
                  if (translationActive) return;
                  setContent(next);
                  scheduleSave({ content: next });
                }}
              />
            </div>
          </main>

          <ShareDialog
            note={note}
            open={shareOpen}
            onOpenChange={setShareOpen}
          />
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
          onAcceptSuggestion={handleAcceptSuggestion}
          onDeclineSuggestion={handleDeclineSuggestion}
          onOpenThread={() => {
            document.getElementById("discussions")?.scrollIntoView({
              behavior: "smooth",
            });
          }}
        />
        <NotesAiPanel
          open={aiOpen}
          onOpenChange={setAiOpen}
          noteId={note.id}
          noteTitle={crumbTitle}
          pageMarkdown={pageMarkdown}
        />
        <NoteVersionHistory
          open={versionHistoryOpen}
          onOpenChange={setVersionHistoryOpen}
          note={note}
          liveTitle={title}
          liveContent={content}
          liveIcon={icon}
          liveCoverUrl={coverUrl}
          comments={discussions.data?.comments ?? []}
          discussions={discussions.data?.discussions ?? []}
          profiles={profiles}
          currentUserId={user?.id}
          onRestored={(next) => {
            setTitle(next.title);
            setContent(next.content);
            setIcon(next.icon);
            setCoverUrl(next.coverUrl);
            plateRef.current?.tf.setValue(next.content);
          }}
        />
      </div>
    </NotesMentionablesProvider>
  );
}
