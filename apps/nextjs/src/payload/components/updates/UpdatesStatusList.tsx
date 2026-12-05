"use client";

import { useState } from "react";
import { Button, toast } from "@payloadcms/ui";

import type { UpdateItem, UpdatesStatus } from "./updates-status";
import { AnswerQuestionsButton } from "./AnswerQuestionsButton";
import { FinishUpdateMenu } from "./FinishUpdateMenu";
import { markUpdatesStarted, postOp } from "./updates-status";

/**
 * The rows of the Updates widget: each update with where it stands in plain
 * words and the one thing to click, if any. A green dot when it's ready and
 * waiting for the owner's OK; a calm "needs attention" (never an error) only
 * when nobody is handling it.
 */

const DOT: Record<string, string> = {
  ready: "kit-dot kit-dot--success",
  merging: "kit-dot kit-dot--success",
  attention: "kit-dot kit-dot--attention",
  question: "kit-dot kit-dot--attention",
  checks: "kit-dot kit-dot--progress",
  finishing: "kit-dot kit-dot--progress",
  preparing: "kit-dot kit-dot--progress",
  queued: "kit-dot",
  available: "kit-dot",
};

/** "https://github.com/o/r/pull/1" → "o/r". */
export function repoOf(url: string): string {
  try {
    return new URL(url).pathname.split("/").slice(1, 3).join("/");
  } catch {
    return "";
  }
}

export function UpdateRowActions({
  item,
  data,
}: {
  item: UpdateItem;
  data: UpdatesStatus;
}) {
  const [busy, setBusy] = useState(false);
  const p = item.progress;
  const act = async (body: Record<string, unknown>, done: string) => {
    setBusy(true);
    try {
      await postOp(body);
      markUpdatesStarted();
      toast.success(done);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  switch (item.status.stage) {
    case "available":
      return data.githubConnected ? (
        <Button
          disabled={busy}
          margin={false}
          onClick={() =>
            void act(
              { op: "queue", then: [item.key] },
              "Update started. You'll see its progress here.",
            )
          }
          size="small"
        >
          Update
        </Button>
      ) : null;
    case "ready":
      return p ? (
        <Button
          disabled={busy}
          margin={false}
          onClick={() =>
            void act({ op: "merge", pr: p.number }, "Merging the update.")
          }
          size="small"
        >
          Merge update
        </Button>
      ) : null;
    case "attention":
      return p?.prompt ? (
        <FinishUpdateMenu
          claudeAvailable={data.aiKey !== "missing"}
          pr={p.number}
          prompt={p.prompt}
          repo={repoOf(p.url)}
          url={p.url}
        />
      ) : null;
    case "question":
      return p?.questions ? (
        <AnswerQuestionsButton
          pr={p.number}
          questions={p.questions}
          title={p.title}
          url={p.url}
        />
      ) : null;
    default:
      return null;
  }
}

export function UpdatesStatusList({
  items,
  data,
}: {
  items: UpdateItem[];
  data: UpdatesStatus;
}) {
  return (
    <ul className="kit-update-rows">
      {items.map((item) => (
        <li className="kit-update-row" key={item.key}>
          <span aria-hidden className={DOT[item.status.stage] ?? "kit-dot"} />
          <span className="kit-update-row__main">
            <strong>{item.label}</strong>
            <span className="kit-update-row__status">
              {item.status.label}
              {item.status.detail ? (
                <span className="kit-update-row__detail">
                  {" · "}
                  {item.status.detail}
                </span>
              ) : null}
              {item.progress && item.status.stage === "attention" ? (
                <>
                  {" · "}
                  <a
                    href={item.progress.failedUrl ?? item.progress.url}
                    rel="noreferrer"
                    target="_blank"
                  >
                    Show details
                  </a>
                </>
              ) : null}
            </span>
          </span>
          <span className="kit-update-row__actions">
            <UpdateRowActions data={data} item={item} />
          </span>
        </li>
      ))}
    </ul>
  );
}
