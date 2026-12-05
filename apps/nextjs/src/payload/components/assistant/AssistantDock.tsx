"use client";

import type { ReactNode } from "react";
import { useCallback, useEffect, useRef, useState } from "react";

import type {
  AdminAssistantOpen,
  AdminAssistantRequest,
} from "@acme/mod-kit/admin";
import { ADMIN_ASSISTANT_EVENT } from "@acme/mod-kit/admin";

import type { AssistantReady } from "./events";
import { ModComponent } from "../ModComponent";
import { UpdateQuestions } from "../updates/UpdateQuestions";
import {
  announcedReady,
  ASSISTANT_READY_EVENT,
  ASSISTANT_TOGGLE_EVENT,
} from "./events";

import "./assistant.css";

const STORE_KEY = "kit-assistant";

interface Stored {
  open: boolean;
  expanded: boolean;
}

function readStored(): Stored {
  try {
    const raw = window.localStorage.getItem(STORE_KEY);
    if (raw) {
      const v = JSON.parse(raw) as Partial<Stored>;
      return { open: v.open === true, expanded: v.expanded === true };
    }
  } catch {
    // Storage blocked: start closed.
  }
  return { open: false, expanded: false };
}

function writeStored(v: Stored) {
  try {
    window.localStorage.setItem(STORE_KEY, JSON.stringify(v));
  } catch {
    // Storage blocked: the dock still works for this page.
  }
}

/**
 * The admin assistant's dock (`admin.components.providers`, so it lives
 * across page navigation): a panel to the right of the page, or across the
 * whole content area when expanded (the sidebar stays). The module named
 * by manifest `admin.assistant` draws what's inside; it only opens once the
 * header button (AssistantButton, staff + module enabled) is on the page.
 * Open from the button, ⌘/Ctrl + I, or `openAdminAssistant()`.
 */
export function AssistantDock({ children }: { children?: ReactNode }) {
  const [ready, setReady] = useState<AssistantReady | null>(null);
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [request, setRequest] = useState<AdminAssistantRequest | null>(null);
  // Claude's update questions (a request's `updateQuestions`), until answered.
  const [answeredQuestions, setAnsweredQuestions] = useState(0);
  const nextId = useRef(1);
  const restored = useRef(false);

  // The header button announces the assistant; restore last open state once.
  useEffect(() => {
    const accept = (detail: AssistantReady) => {
      setReady(detail);
      if (!restored.current) {
        restored.current = true;
        const stored = readStored();
        setOpen(stored.open);
        setExpanded(stored.expanded);
      }
    };
    const onReady = (e: Event) =>
      accept((e as CustomEvent<AssistantReady>).detail);
    // The button's effect runs before this one: pick up what it announced.
    const already = announcedReady();
    if (already) accept(already);
    window.addEventListener(ASSISTANT_READY_EVENT, onReady);
    return () => window.removeEventListener(ASSISTANT_READY_EVENT, onReady);
  }, []);

  const toggle = useCallback(() => setOpen((v) => !v), []);

  useEffect(() => {
    if (!ready) return;
    const onToggle = () => toggle();
    const onOpen = (e: Event) => {
      const detail = (e as CustomEvent<AdminAssistantOpen>).detail;
      setOpen(true);
      if (detail.expanded !== undefined) setExpanded(detail.expanded);
      setRequest({ ...detail, id: nextId.current++ });
    };
    const onKey = (e: KeyboardEvent) => {
      if (
        (e.metaKey || e.ctrlKey) &&
        !e.shiftKey &&
        e.key.toLowerCase() === "i"
      ) {
        e.preventDefault();
        toggle();
      }
    };
    window.addEventListener(ASSISTANT_TOGGLE_EVENT, onToggle);
    window.addEventListener(ADMIN_ASSISTANT_EVENT, onOpen);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener(ASSISTANT_TOGGLE_EVENT, onToggle);
      window.removeEventListener(ADMIN_ASSISTANT_EVENT, onOpen);
      window.removeEventListener("keydown", onKey);
    };
  }, [ready, toggle]);

  const shown = Boolean(ready) && open;

  // Narrow the page (or hide it, expanded) through one attribute on <html>.
  useEffect(() => {
    const root = document.documentElement;
    if (shown) root.dataset.kitAssistant = expanded ? "expanded" : "docked";
    else delete root.dataset.kitAssistant;
    if (ready) writeStored({ open, expanded });
    return () => {
      delete root.dataset.kitAssistant;
    };
  }, [shown, open, expanded, ready]);

  return (
    <>
      {children}
      {shown && ready ? (
        <aside aria-label={ready.label} className="kit-assistant-dock">
          {request?.updateQuestions && answeredQuestions !== request.id ? (
            <div className="kit-assistant-dock__task">
              <UpdateQuestions
                onDone={() => setAnsweredQuestions(request.id)}
                pr={request.updateQuestions.pr}
                questions={request.updateQuestions.questions}
                title={request.updateQuestions.title}
                url={request.updateQuestions.url}
              />
            </div>
          ) : null}
          <ModComponent
            expanded={expanded}
            label={ready.label}
            module={ready.module}
            name={ready.component}
            onClose={() => setOpen(false)}
            onToggleExpand={() => setExpanded((v) => !v)}
            request={request}
          />
        </aside>
      ) : null}
    </>
  );
}
