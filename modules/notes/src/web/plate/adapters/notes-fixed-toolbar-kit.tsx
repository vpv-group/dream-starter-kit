"use client";

import { createPlatePlugin } from "platejs/react";

import { FixedToolbar } from "../components/ui/fixed-toolbar";
import { FixedToolbarButtons } from "../components/ui/fixed-toolbar-buttons";
import { useNotesToolbarVisibility } from "./notes-toolbar-visibility";

function NotesFixedToolbar() {
  const { showFixedToolbar } = useNotesToolbarVisibility();
  if (!showFixedToolbar) return null;
  return (
    <FixedToolbar>
      <FixedToolbarButtons />
    </FixedToolbar>
  );
}

/**
 * Kit-facing fixed toolbar — respects Show/Hide toolbar from the page menu
 * while leaving the selection (floating) formatter intact.
 */
export const NotesFixedToolbarKit = [
  createPlatePlugin({
    key: "fixed-toolbar",
    render: {
      beforeEditable: () => <NotesFixedToolbar />,
    },
  }),
];
