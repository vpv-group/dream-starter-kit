"use client";

import { useEffect, useRef, useState } from "react";
import {
  Banner,
  ConfirmationModal,
  Popup,
  PopupList,
  useModal,
} from "@payloadcms/ui";

import type { ThreadSummary } from "./api";
import { deleteThread, listThreads, renameThread } from "./api";
import { groupThreads, relativeTime } from "./format";
import {
  CheckIcon,
  ChevronLeftIcon,
  CloseIcon,
  MoreIcon,
  NewChatIcon,
  PencilIcon,
  TrashIcon,
} from "./icons";

function Row({
  thread,
  active,
  onOpen,
  onChanged,
  onDeleted,
}: {
  thread: ThreadSummary;
  active: boolean;
  onOpen: () => void;
  onChanged: (title: string) => void;
  onDeleted: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(thread.title);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const { openModal } = useModal();
  const modalSlug = `chat-assistant-delete-${thread.id}`;

  useEffect(() => {
    if (editing) input.current?.select();
  }, [editing]);

  const save = async () => {
    const next = title.trim();
    if (!next || next === thread.title) {
      setEditing(false);
      setTitle(thread.title);
      return;
    }
    try {
      await renameThread(thread.id, next);
      onChanged(next);
      setEditing(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't rename it");
    }
  };

  if (editing) {
    return (
      <li className="mod-chat-assistant__thread mod-chat-assistant__thread--editing">
        <input
          aria-label="Conversation name"
          className="mod-chat-assistant__rename"
          maxLength={120}
          onChange={(e) => setTitle(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") void save();
            if (e.key === "Escape") {
              setEditing(false);
              setTitle(thread.title);
            }
          }}
          ref={input}
          value={title}
        />
        <button
          aria-label="Save name"
          className="mod-chat-assistant__icon-btn mod-chat-assistant__icon-btn--small"
          onClick={() => void save()}
          type="button"
        >
          <CheckIcon />
        </button>
        <button
          aria-label="Cancel renaming"
          className="mod-chat-assistant__icon-btn mod-chat-assistant__icon-btn--small"
          onClick={() => {
            setEditing(false);
            setTitle(thread.title);
          }}
          type="button"
        >
          <CloseIcon />
        </button>
        {error ? (
          <span className="mod-chat-assistant__row-error" role="alert">
            {error}
          </span>
        ) : null}
      </li>
    );
  }

  return (
    <li
      className={`mod-chat-assistant__thread${active ? "mod-chat-assistant__thread--active" : ""}`}
    >
      <button
        className="mod-chat-assistant__thread-open"
        onClick={onOpen}
        type="button"
      >
        <span className="mod-chat-assistant__thread-title">{thread.title}</span>
        <span className="mod-chat-assistant__thread-time">
          {relativeTime(thread.createdAt)}
        </span>
      </button>
      <Popup
        button={
          <span
            aria-label={`More for ${thread.title}`}
            className="mod-chat-assistant__thread-more"
          >
            <MoreIcon />
          </span>
        }
        buttonType="custom"
        className="mod-chat-assistant__thread-menu"
        horizontalAlign="right"
        id={`chat-assistant-thread-${thread.id}`}
        render={({ close }) => (
          <PopupList.ButtonGroup>
            <PopupList.Button
              onClick={() => {
                close();
                setEditing(true);
              }}
            >
              <span className="mod-chat-assistant__menu-item">
                <PencilIcon /> Rename
              </span>
            </PopupList.Button>
            <PopupList.Button
              className="mod-chat-assistant__menu-danger"
              onClick={() => {
                close();
                openModal(modalSlug);
              }}
            >
              <span className="mod-chat-assistant__menu-item">
                <TrashIcon /> Delete
              </span>
            </PopupList.Button>
          </PopupList.ButtonGroup>
        )}
        size="small"
        verticalAlign="bottom"
      />
      <ConfirmationModal
        body={`"${thread.title}" and its messages are deleted for good.`}
        confirmLabel="Delete"
        heading="Delete this conversation?"
        modalSlug={modalSlug}
        onConfirm={async () => {
          await deleteThread(thread.id);
          onDeleted();
        }}
      />
    </li>
  );
}

/**
 * Past conversations (the person's chat threads, the same as /a/chat's):
 * open one, rename it inline, or delete it.
 */
export function Conversations({
  activeId,
  onBack,
  onNew,
  onOpen,
}: {
  activeId: string | null;
  onBack: () => void;
  onNew: () => void;
  onOpen: (thread: ThreadSummary) => void;
}) {
  const [threads, setThreads] = useState<ThreadSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    listThreads()
      .then(setThreads)
      .catch((err: unknown) =>
        setError(err instanceof Error ? err.message : "Couldn't load them"),
      );
  }, []);

  return (
    <>
      <header className="mod-chat-assistant__header">
        <span className="mod-chat-assistant__header-start">
          <button
            aria-label="Back"
            className="mod-chat-assistant__icon-btn mod-chat-assistant__icon-btn--round"
            onClick={onBack}
            title="Back"
            type="button"
          >
            <ChevronLeftIcon />
          </button>
          <h2 className="mod-chat-assistant__heading">Conversations</h2>
        </span>
        <span className="mod-chat-assistant__header-end">
          <button
            aria-label="New chat"
            className="mod-chat-assistant__icon-btn mod-chat-assistant__icon-btn--round"
            onClick={onNew}
            title="New chat"
            type="button"
          >
            <NewChatIcon />
          </button>
        </span>
      </header>
      <div className="mod-chat-assistant__scroll">
        <div className="mod-chat-assistant__column">
          {error ? <Banner type="error">{error}</Banner> : null}
          {threads === null && !error ? (
            <p className="mod-chat-assistant__muted">Loading…</p>
          ) : null}
          {threads?.length === 0 ? (
            <p className="mod-chat-assistant__muted">No conversations yet.</p>
          ) : null}
          {groupThreads(threads ?? []).map((group) => (
            <section className="mod-chat-assistant__group" key={group.label}>
              <h3 className="mod-chat-assistant__group-label">{group.label}</h3>
              <ul className="mod-chat-assistant__threads">
                {group.threads.map((thread) => (
                  <Row
                    active={thread.id === activeId}
                    key={thread.id}
                    onChanged={(title) =>
                      setThreads((prev) =>
                        (prev ?? []).map((t) =>
                          t.id === thread.id ? { ...t, title } : t,
                        ),
                      )
                    }
                    onDeleted={() => {
                      setThreads((prev) =>
                        (prev ?? []).filter((t) => t.id !== thread.id),
                      );
                      if (thread.id === activeId) onNew();
                    }}
                    onOpen={() => onOpen(thread)}
                    thread={thread}
                  />
                ))}
              </ul>
            </section>
          ))}
        </div>
      </div>
    </>
  );
}
