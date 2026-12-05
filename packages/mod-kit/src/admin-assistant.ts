/**
 * The admin assistant's contract (manifest `admin.assistant`). The kit draws
 * a dock to the right of /admin and keeps whether it is open and expanded;
 * the module's `./admin` parts draw what's inside. Client-safe.
 * docs/MODULES.md → Admin assistant.
 */

import type { UpdateQuestions } from "./update-finish";

/** The window event the dock listens to. */
export const ADMIN_ASSISTANT_EVENT = "kit:admin-assistant";

/** Ask the dock to open the assistant. */
export interface AdminAssistantOpen {
  /** Open full width (the Home composer does) rather than docked. */
  expanded?: boolean;
  /** Start a new conversation with this message. */
  message?: string;
  /** Open on the list of past conversations. */
  view?: "conversations";
  /**
   * Claude's questions about an update PR (module-ops.yml → finish): the
   * dock shows them as a card above the conversation, where the owner
   * answers or asks the assistant about them first.
   */
  updateQuestions?: {
    pr: number;
    title: string;
    url: string;
    questions: UpdateQuestions;
  };
}

/** An open request as the panel receives it: `id` grows with each one. */
export interface AdminAssistantRequest extends AdminAssistantOpen {
  id: number;
}

/** What the dock passes to the module's panel component. */
export interface AdminAssistantProps {
  /** The header button's label (manifest `admin.assistant.label`). */
  label: string;
  /** Full width (the admin sidebar stays) or docked beside the page. */
  expanded: boolean;
  onToggleExpand: () => void;
  onClose: () => void;
  /**
   * The latest open request (a Home composer message, Recents). Act on a
   * request once: remember its `id`.
   */
  request: AdminAssistantRequest | null;
}

/** Open the admin assistant from anywhere in /admin (e.g. a Home composer). */
export function openAdminAssistant(open: AdminAssistantOpen = {}): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent<AdminAssistantOpen>(ADMIN_ASSISTANT_EVENT, {
      detail: open,
    }),
  );
}
