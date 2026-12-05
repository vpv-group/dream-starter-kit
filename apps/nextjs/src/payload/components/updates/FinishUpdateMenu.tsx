"use client";

import { Button, Popup, PopupList, toast } from "@payloadcms/ui";

import type { FinishAgent } from "@acme/mod-kit";
import { copilotComment, FINISH_AGENTS, finishLink } from "@acme/mod-kit";

import { markUpdatesStarted, postOp } from "./updates-status";

/**
 * Finish update: the agents that can finish an update PR, with the prompt
 * filled in (@acme/mod-kit update-finish). GitHub Copilot first (it works
 * in the browser, on the PR); then the desktop apps through their links;
 * then Copy prompt for anything else. "Let Claude finish it" runs the
 * workflow's finish job when the site has an AI Gateway key.
 */

async function copy(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

const APP_NAMES: Record<FinishAgent, string> = {
  copilot: "GitHub Copilot",
  "claude-code": "Claude Code",
  cursor: "Cursor",
  codex: "Codex",
};

export function FinishUpdateMenu({
  repo,
  pr,
  url,
  prompt,
  claudeAvailable,
  size = "small",
}: {
  repo: string;
  pr: number;
  url: string;
  prompt: string;
  /** The site has an AI Gateway key: Claude can finish it on GitHub. */
  claudeAvailable: boolean;
  size?: "small" | "medium";
}) {
  const open = async (agent: FinishAgent) => {
    if (agent === "copilot") {
      const copied = await copy(copilotComment(prompt));
      window.open(url, "_blank", "noopener,noreferrer");
      toast.info(
        copied
          ? "Copied. Paste it as a comment on the pull request and Copilot starts."
          : "Open the pull request and ask @copilot to finish the update.",
      );
      return;
    }
    // Copied too, in case the app isn't installed and nothing opens.
    await copy(prompt);
    window.location.assign(finishLink(agent, { repo, pr, prompt }));
    toast.info(
      `Opening ${APP_NAMES[agent]}. If nothing opens, the prompt is copied: paste it in.`,
    );
  };

  const runClaude = async () => {
    try {
      await postOp({ op: "finish", pr });
      markUpdatesStarted();
      toast.success("Claude is finishing the update.");
    } catch (err) {
      toast.error((err as Error).message);
    }
  };

  return (
    <Popup
      button={
        <Button
          buttonStyle="primary"
          el="span"
          icon="chevron"
          margin={false}
          size={size}
        >
          Finish update
        </Button>
      }
      buttonType="custom"
      horizontalAlign="right"
      render={({ close }) => (
        <PopupList.ButtonGroup>
          {claudeAvailable ? (
            <PopupList.Button
              onClick={() => {
                close();
                void runClaude();
              }}
            >
              Let Claude finish it
            </PopupList.Button>
          ) : null}
          {FINISH_AGENTS.map((agent) => (
            <PopupList.Button
              key={agent.id}
              onClick={() => {
                close();
                void open(agent.id);
              }}
            >
              {agent.label}
            </PopupList.Button>
          ))}
          <PopupList.Button
            onClick={() => {
              close();
              void copy(prompt).then((ok) =>
                ok
                  ? toast.success("Prompt copied.")
                  : toast.error(
                      "Couldn't copy. Open the pull request instead.",
                    ),
              );
            }}
          >
            Copy prompt
          </PopupList.Button>
          <p className="kit-finish__note">
            Claude Code, Cursor and Codex open on this computer: they need the
            app installed and this repository cloned.
          </p>
        </PopupList.ButtonGroup>
      )}
      size="large"
      verticalAlign="bottom"
    />
  );
}
