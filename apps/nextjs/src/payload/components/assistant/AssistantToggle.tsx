"use client";

import { useEffect } from "react";

import type { AssistantReady } from "./events";
import { announceReady, ASSISTANT_TOGGLE_EVENT } from "./events";

import "./assistant.css";

/** Sparkle mark for the assistant (decorative). */
export function AssistantMark({ size = 16 }: { size?: number }) {
  return (
    <svg
      aria-hidden="true"
      fill="none"
      height={size}
      viewBox="0 0 24 24"
      width={size}
    >
      <path
        d="M12 3l1.9 4.6L18.5 9.5l-4.6 1.9L12 16l-1.9-4.6L5.5 9.5l4.6-1.9L12 3zM18.5 15l.9 2.1 2.1.9-2.1.9-.9 2.1-.9-2.1-2.1-.9 2.1-.9.9-2.1z"
        fill="currentColor"
      />
    </svg>
  );
}

export function AssistantToggle(props: AssistantReady) {
  const { module, component, label } = props;
  // Tell the dock it may open, and what to draw inside it.
  useEffect(() => {
    announceReady({ module, component, label });
  }, [module, component, label]);

  return (
    <button
      aria-keyshortcuts="Meta+I Control+I"
      aria-label={label}
      className="kit-assistant-toggle"
      onClick={() => window.dispatchEvent(new Event(ASSISTANT_TOGGLE_EVENT))}
      title={`${label} (⌘I)`}
      type="button"
    >
      <AssistantMark />
      <span className="kit-assistant-toggle__label">{label}</span>
    </button>
  );
}
