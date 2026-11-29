"use client";

import { Button, ConfirmationModal, useModal } from "@payloadcms/ui";

import type { ToolInput } from "./tool-labels";
import { CheckIcon, CloseIcon, SpinnerIcon } from "./icons";
import { isHighRisk, recordHref, toolLabel } from "./tool-labels";

export interface ToolPartData {
  type: string;
  toolCallId: string;
  state: string;
  input?: unknown;
  output?: unknown;
  errorText?: string;
  approval?: { id: string; approved?: boolean };
}

/**
 * One tool call in a reply: a status line for reads, and for a change a
 * card the person confirms or cancels before it runs (PLAN §18.4).
 */
export function ToolPart({
  part,
  onRespond,
}: {
  part: ToolPartData;
  onRespond: (approvalId: string, approved: boolean) => void;
}) {
  const name = part.type.replace(/^tool-/, "");
  const input = part.input as ToolInput;
  const label = toolLabel(name, input);
  const { openModal } = useModal();
  const modalSlug = `chat-assistant-confirm-${part.toolCallId}`;

  if (part.state === "approval-requested" && part.approval) {
    const approvalId = part.approval.id;
    const risky = isHighRisk(name);
    return (
      <div
        className="mod-chat-assistant__approval"
        role="group"
        aria-label={label}
      >
        <p className="mod-chat-assistant__approval-title">{label}</p>
        <p className="mod-chat-assistant__approval-note">
          Nothing changes until you confirm.
        </p>
        <div className="mod-chat-assistant__approval-actions">
          <Button
            buttonStyle="primary"
            margin={false}
            onClick={() =>
              risky ? openModal(modalSlug) : onRespond(approvalId, true)
            }
            size="small"
          >
            Confirm
          </Button>
          <Button
            buttonStyle="secondary"
            margin={false}
            onClick={() => onRespond(approvalId, false)}
            size="small"
          >
            Cancel
          </Button>
        </div>
        {risky ? (
          <ConfirmationModal
            body={
              name.includes("delete")
                ? "This can't be undone from here."
                : "This reaches people's phones."
            }
            confirmLabel="Confirm"
            heading={`${label}?`}
            modalSlug={modalSlug}
            onConfirm={() => onRespond(approvalId, true)}
          />
        ) : null}
      </div>
    );
  }

  if (part.state === "output-denied" || part.approval?.approved === false) {
    return (
      <p className="mod-chat-assistant__tool mod-chat-assistant__tool--muted">
        <CloseIcon /> Cancelled: {label}
      </p>
    );
  }

  if (part.state === "output-error") {
    return (
      <p className="mod-chat-assistant__tool mod-chat-assistant__tool--error">
        <CloseIcon /> {label}: {part.errorText ?? "failed"}
      </p>
    );
  }

  if (part.state === "output-available") {
    const out = part.output as { error?: string } | undefined;
    if (out?.error) {
      return (
        <p className="mod-chat-assistant__tool mod-chat-assistant__tool--error">
          <CloseIcon /> {label}: {out.error.split("\n")[0]}
        </p>
      );
    }
    const href = part.approval ? recordHref(name, input, part.output) : null;
    return (
      <p className="mod-chat-assistant__tool">
        <CheckIcon /> {label}
        {href ? (
          <>
            {" · "}
            <a href={href}>Open</a>
          </>
        ) : null}
      </p>
    );
  }

  return (
    <p className="mod-chat-assistant__tool mod-chat-assistant__tool--muted">
      <SpinnerIcon /> {label}…
    </p>
  );
}
