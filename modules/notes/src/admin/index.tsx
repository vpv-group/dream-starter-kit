"use client";

import { useState } from "react";
import { Banner, Button } from "@payloadcms/ui";

import {
  useNotesSite,
  useSetNotesSharingMode,
  type NotesSharingMode,
} from "../hooks/use-workspace";

const MODES: { value: NotesSharingMode; label: string; hint: string }[] = [
  {
    value: "individual",
    label: "Individual",
    hint: "Each person has a private notes workspace.",
  },
  {
    value: "workspace",
    label: "Workspace",
    hint: "One shared site-wide notes workspace for all members.",
  },
  {
    value: "companies",
    label: "Companies",
    hint: "One notes workspace per organization (kit workspace).",
  },
];

/**
 * Modules → Notes: sharing mode (who shares a notes workspace).
 * Editor style and public links are configured in Payload (Notes settings).
 */
export function AdminSettings() {
  const site = useNotesSite();
  const setMode = useSetNotesSharingMode();
  const [message, setMessage] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const locked = site.data?.locked_mode;
  const current = site.data?.mode ?? "individual";

  const save = (mode: NotesSharingMode) => {
    setMessage(null);
    setErr(null);
    setMode.mutate(mode, {
      onSuccess: () => setMessage("Sharing mode updated."),
      onError: (e) => setErr(e.message),
    });
  };

  return (
    <div className="kit-panels">
      <section className="card kit-panel">
        <header className="kit-panel__header">
          <h3 className="kit-panel__title">Notes sharing mode</h3>
          <p className="kit-panel__description">
            Controls whether notes are personal, site-wide, or per company
            workspace. Editor defaults and whether public view links are allowed
            are set under the Notes settings collection (Payload).
          </p>
        </header>
        <div className="kit-panel__body">
          {message ? <Banner type="success">{message}</Banner> : null}
          {err ? (
            <Banner type="error">
              <strong>Could not save.</strong> {err}
            </Banner>
          ) : null}
          {locked ? (
            <Banner type="info">
              Locked to <strong>{locked}</strong>
              {site.data?.locked_by ? ` by ${site.data.locked_by}` : ""}. Staff
              cannot change the mode until the lock is cleared.
            </Banner>
          ) : null}
          <ul className="flex flex-col gap-2">
            {MODES.map((m) => (
              <li
                key={m.value}
                className="flex flex-wrap items-center justify-between gap-2 rounded border px-3 py-2"
              >
                <div>
                  <p className="font-medium">{m.label}</p>
                  <p className="kit-panel__small text-muted-foreground">
                    {m.hint}
                  </p>
                </div>
                <Button
                  buttonStyle={current === m.value ? "primary" : "secondary"}
                  size="small"
                  disabled={
                    setMode.isPending || !!locked || current === m.value
                  }
                  onClick={() => save(m.value)}
                >
                  {current === m.value ? "Active" : "Use this mode"}
                </Button>
              </li>
            ))}
          </ul>
        </div>
      </section>
    </div>
  );
}