"use client";

import type { ReactNode } from "react";
import { createContext, useContext, useMemo } from "react";

export interface NotesToolbarVisibilityValue {
  /** When false, the fixed (always-on) formatting bar is hidden. */
  showFixedToolbar: boolean;
}

const NotesToolbarVisibilityContext =
  createContext<NotesToolbarVisibilityValue>({
    showFixedToolbar: true,
  });

export function NotesToolbarVisibilityProvider({
  showFixedToolbar,
  children,
}: {
  showFixedToolbar: boolean;
  children: ReactNode;
}) {
  const value = useMemo(() => ({ showFixedToolbar }), [showFixedToolbar]);
  return (
    <NotesToolbarVisibilityContext.Provider value={value}>
      {children}
    </NotesToolbarVisibilityContext.Provider>
  );
}

export function useNotesToolbarVisibility() {
  return useContext(NotesToolbarVisibilityContext);
}
