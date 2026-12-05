"use client";

/**
 * Kit-facing EditorKit adapter. Composes upstream kits but swaps AI + Copilot
 * for Notes module API routes. Re-run `pnpm plate:sync` freely — this file
 * is never overwritten by shadcn.
 */
import type { Value } from "platejs";
import type { TPlateEditor } from "platejs/react";
import { TrailingBlockPlugin } from "platejs";
import { useEditorRef } from "platejs/react";

import { AlignKit } from "../components/editor/plugins/align-kit";
import { AutoformatKit } from "../components/editor/plugins/autoformat-kit";
import { BasicBlocksKit } from "../components/editor/plugins/basic-blocks-kit";
import { BasicMarksKit } from "../components/editor/plugins/basic-marks-kit";
import { BlockMenuKit } from "../components/editor/plugins/block-menu-kit";
import { BlockPlaceholderKit } from "../components/editor/plugins/block-placeholder-kit";
import { CalloutKit } from "../components/editor/plugins/callout-kit";
import { CodeBlockKit } from "../components/editor/plugins/code-block-kit";
import { ColumnKit } from "../components/editor/plugins/column-kit";
import { CommentKit } from "../components/editor/plugins/comment-kit";
import { CursorOverlayKit } from "../components/editor/plugins/cursor-overlay-kit";
import { DateKit } from "../components/editor/plugins/date-kit";
import { DiscussionKit } from "../components/editor/plugins/discussion-kit";
import { DndKit } from "../components/editor/plugins/dnd-kit";
import { DocxKit } from "../components/editor/plugins/docx-kit";
import { EmojiKit } from "../components/editor/plugins/emoji-kit";
import { ExitBreakKit } from "../components/editor/plugins/exit-break-kit";
import { FixedToolbarKit } from "../components/editor/plugins/fixed-toolbar-kit";
import { FloatingToolbarKit } from "../components/editor/plugins/floating-toolbar-kit";
import { FontKit } from "../components/editor/plugins/font-kit";
import { LineHeightKit } from "../components/editor/plugins/line-height-kit";
import { LinkKit } from "../components/editor/plugins/link-kit";
import { ListKit } from "../components/editor/plugins/list-kit";
import { MarkdownKit } from "../components/editor/plugins/markdown-kit";
import { MathKit } from "../components/editor/plugins/math-kit";
import { MediaKit } from "../components/editor/plugins/media-kit";
import { MentionKit } from "../components/editor/plugins/mention-kit";
import { SlashKit } from "../components/editor/plugins/slash-kit";
import { SuggestionKit } from "../components/editor/plugins/suggestion-kit";
import { TableKit } from "../components/editor/plugins/table-kit";
import { TocKit } from "../components/editor/plugins/toc-kit";
import { ToggleKit } from "../components/editor/plugins/toggle-kit";
import { NotesAIKit } from "./notes-ai-kit";
import { NotesCopilotKit } from "./notes-copilot-kit";

/**
 * Matches Potion playground feature surface:
 * AI · Copilot · Callout · Equation (Math) · Upload/Media · Slash · Block menu ·
 * Floating + Fixed toolbars · TOC · Comments/Suggestions · DnD · Emoji · etc.
 */
const NotesEditorKitCore = [
  ...NotesCopilotKit,
  ...NotesAIKit,

  // Elements
  ...BasicBlocksKit,
  ...CodeBlockKit,
  ...TableKit,
  ...ToggleKit,
  ...TocKit,
  ...MediaKit,
  ...CalloutKit,
  ...ColumnKit,
  ...MathKit,
  ...DateKit,
  ...LinkKit,
  ...MentionKit,

  // Marks
  ...BasicMarksKit,
  ...FontKit,

  // Block Style
  ...ListKit,
  ...AlignKit,
  ...LineHeightKit,

  // Collaboration
  ...DiscussionKit,
  ...CommentKit,
  ...SuggestionKit,

  // Editing
  ...SlashKit,
  ...AutoformatKit,
  ...CursorOverlayKit,
  ...BlockMenuKit,
  ...DndKit,
  ...EmojiKit,
  ...ExitBreakKit,
  TrailingBlockPlugin,

  // Parsers
  ...DocxKit,
  ...MarkdownKit,

  // UI
  ...BlockPlaceholderKit,
] as const;

/** Full playground surface including fixed + floating toolbars. */
export const NotesEditorKit = [
  ...NotesEditorKitCore,
  ...FixedToolbarKit,
  ...FloatingToolbarKit,
];

/** Locked / read-only surface — same plugins minus chrome toolbars. */
export const NotesEditorKitLocked = [...NotesEditorKitCore];

export type NotesPlateEditor = TPlateEditor<
  Value,
  (typeof NotesEditorKit)[number]
>;

export const useNotesPlateEditor = () => useEditorRef<NotesPlateEditor>();
