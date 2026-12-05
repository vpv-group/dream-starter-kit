import type { Note } from "../../validators/note";
import type { ViewConfig } from "../../validators/view";

export interface NotesViewContext {
  notes: Note[];
  filteredNotes: Note[];
  workspaceId: string;
  folderId: string | null;
  config: ViewConfig;
  currentUserId?: string;
  onOpenNote: (noteId: string) => void;
  showIcon: boolean;
}
