/**
 * The dock's own events (the header button ↔ the dock). Modules use
 * `openAdminAssistant()` from `@acme/mod-kit/admin` instead.
 */
export const ASSISTANT_READY_EVENT = "kit:admin-assistant-ready";
export const ASSISTANT_TOGGLE_EVENT = "kit:admin-assistant-toggle";

/** What the header button tells the dock once it's on the page. */
export interface AssistantReady {
  module: string;
  component: string;
  label: string;
}

const READY_KEY = "__kitAdminAssistant";

/**
 * Record what the header button announced, so a dock that mounts (or starts
 * listening) after it still finds it: React runs the button's effect first.
 */
export function announceReady(detail: AssistantReady): void {
  (window as unknown as Record<string, unknown>)[READY_KEY] = detail;
  window.dispatchEvent(
    new CustomEvent<AssistantReady>(ASSISTANT_READY_EVENT, { detail }),
  );
}

/** What the header button announced last, if it's on the page. */
export function announcedReady(): AssistantReady | null {
  return (
    ((window as unknown as Record<string, unknown>)[READY_KEY] as
      AssistantReady | undefined) ?? null
  );
}
