"use client";

import { useState } from "react";
import { Banner, Button, toast } from "@payloadcms/ui";

import { refreshModulesAdmin } from "../modules/use-modules-admin";

import "./updates.css";

import { AnswerQuestionsButton } from "./AnswerQuestionsButton";
import { FinishUpdateMenu } from "./FinishUpdateMenu";
import {
  markUpdatesStarted,
  postOp,
  summarize,
  updateItems,
  useUpdatesStatus,
} from "./updates-status";
import { repoOf } from "./UpdatesStatusList";

/**
 * The bar above every /admin page (see UpdatesAlert): one line about the
 * kit and module updates, always in Payload's calm info style, leading with
 * the one thing that matters most right now:
 * - Claude has a question → Answer questions (the assistant dock);
 * - an update needs a finishing step nobody is handling → Finish update;
 * - updates passed their checks and wait for the owner → Merge updates;
 * - updates under way → where each one is ("running checks 3/7");
 * - updates available → Update / Update all, which starts them one at a
 *   time, the kit first (tooling/mod/src/ops/queue.ts).
 * The Updates widget on Home has the same, row by row
 * (shared poll: updates-status.ts). Dismissing hides the bar until
 * something changes.
 */

const DISMISS_KEY = "dream:updates-alert-dismissed";

function readDismissed(): string | null {
  try {
    return window.localStorage.getItem(DISMISS_KEY);
  } catch {
    return null;
  }
}

export function UpdatesAlertClient() {
  const data = useUpdatesStatus();
  const [dismissed, setDismissed] = useState<string | null>(() =>
    typeof window === "undefined" ? null : readDismissed(),
  );
  const [busy, setBusy] = useState(false);

  const items = data ? updateItems(data) : [];
  if (!data || items.length === 0) return null;
  const summary = summarize(items);
  // A new version or a new state re-shows a dismissed bar.
  const sig = `${summary}:${items.map((i) => `${i.label}|${i.status.stage}`).join(",")}`;
  if (dismissed === sig) return null;

  const run = async (fn: () => Promise<void>, done: string) => {
    setBusy(true);
    try {
      await fn();
      markUpdatesStarted();
      void refreshModulesAdmin(true);
      toast.success(done);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const link = (label: string) => (
    <Button
      buttonStyle="secondary"
      el="link"
      margin={false}
      size="small"
      url="/admin"
    >
      {label}
    </Button>
  );

  const question = items.find((i) => i.status.stage === "question");
  const attention = items.find((i) => i.status.stage === "attention");
  const ready = items.filter((i) => i.status.stage === "ready" && i.progress);

  let text: React.ReactNode;
  let action: React.ReactNode;
  switch (summary) {
    case "question":
      text = (
        <>
          <strong>Claude has a question about an update.</strong>{" "}
          {question?.label}: answer it and Claude carries on.
        </>
      );
      action = question?.progress?.questions ? (
        <AnswerQuestionsButton
          pr={question.progress.number}
          questions={question.progress.questions}
          title={question.progress.title}
          url={question.progress.url}
        />
      ) : null;
      break;
    case "attention":
      text = (
        <>
          <strong>An update needs a finishing step.</strong> {attention?.label}:{" "}
          {attention?.status.detail} Pick an assistant to finish it, then it
          merges itself once its checks pass.
        </>
      );
      action = attention?.progress?.prompt ? (
        <FinishUpdateMenu
          claudeAvailable={data.aiKey !== "missing"}
          pr={attention.progress.number}
          prompt={attention.progress.prompt}
          repo={repoOf(attention.progress.url)}
          url={attention.progress.url}
        />
      ) : null;
      break;
    case "ready":
      text = (
        <>
          <span aria-hidden className="kit-dot kit-dot--success" />{" "}
          <strong>Ready to merge, checks passed:</strong>{" "}
          {ready.map((i) => i.label).join(" · ")}
        </>
      );
      action = (
        <Button
          disabled={busy}
          margin={false}
          onClick={() =>
            void run(async () => {
              for (const i of ready) {
                await postOp({ op: "merge", pr: i.progress?.number });
              }
            }, "Merging the updates, one at a time.")
          }
          size="small"
        >
          Merge updates
        </Button>
      );
      break;
    case "moving":
      text = (
        <>
          <strong>Updating:</strong>{" "}
          {items.map((i, n) => (
            <span key={i.key}>
              {n > 0 ? " · " : null}
              {i.label} ({i.status.label.toLowerCase()})
            </span>
          ))}
        </>
      );
      action = link("View progress");
      break;
    default:
      text = (
        <>
          <strong>
            {items.length === 1 ? "Update available" : "Updates available"}
          </strong>
          {": "}
          {items.map((i, n) => (
            <span key={i.key}>
              {n > 0 ? " · " : null}
              {i.label}
              {i.status.detail ? ` (${i.status.detail})` : null}
            </span>
          ))}
        </>
      );
      action = !data.githubConnected ? (
        <Button
          buttonStyle="secondary"
          el="link"
          margin={false}
          size="small"
          url="/admin/connections#github"
        >
          Connect GitHub to update
        </Button>
      ) : data.ops.length > 0 ? (
        <Button
          disabled={busy}
          margin={false}
          onClick={() =>
            void run(async () => {
              // One queue run: module-ops.yml starts them one at a time.
              for (const op of data.ops) await postOp(op as never);
            }, "Updates started: the kit first, then each module in turn.")
          }
          size="small"
        >
          {busy ? "Starting…" : items.length === 1 ? "Update" : "Update all"}
        </Button>
      ) : (
        link("Review updates")
      );
  }

  const dismiss = () => {
    try {
      window.localStorage.setItem(DISMISS_KEY, sig);
    } catch {
      // Private window: hide it for this page only.
    }
    setDismissed(sig);
  };

  return (
    <Banner className="kit-updates-alert" type="info">
      <div className="kit-updates-alert__content" role="status">
        <div className="kit-updates-alert__text">{text}</div>
        <div className="kit-updates-alert__actions">
          {action}
          <Button
            aria-label="Dismiss until the next update"
            buttonStyle="icon-label"
            icon={["x"]}
            margin={false}
            onClick={dismiss}
            size="small"
          />
        </div>
      </div>
    </Banner>
  );
}
