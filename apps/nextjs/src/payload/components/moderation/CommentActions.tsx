"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Button,
  ConfirmationModal,
  PopupList,
  toast,
  useAuth,
  useDocumentInfo,
  useFormFields,
  useModal,
  useSelection,
} from "@payloadcms/ui";

import { errorMessage, moderate } from "./api";

import "./moderation.css";

const HIDE_SELECTED_MODAL = "comments-hide-selected";
// Moderation is for admins and editors (payload/access: `isStaff`).
const STAFF_ROLES = ["admin", "editor"];

function useIsStaff(): boolean {
  const { user } = useAuth<{ roles?: string[] | null }>();
  return (user?.roles ?? []).some((r) => STAFF_ROLES.includes(r));
}

function useModerateComments() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const run = async (ids: (string | number)[], action: "approve" | "hide") => {
    if (ids.length === 0) return;
    setBusy(true);
    try {
      toast.success(await moderate({ collection: "comments", ids, action }));
      router.refresh();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  return { busy, run };
}

/**
 * Comment edit view → **Approve** / **Hide** (`beforeDocumentControls`). The
 * stored values are `approved` and `spam`; /admin labels `spam` Hidden.
 */
export function CommentActionButtons() {
  const staff = useIsStaff();
  const { id, collectionSlug } = useDocumentInfo();
  const status = useFormFields(([fields]) => fields.status?.value);
  const { busy, run } = useModerateComments();
  if (!staff || collectionSlug !== "comments" || id == null) return null;

  return (
    <div className="kit-moderation__buttons">
      {status !== "spam" ? (
        <Button
          buttonStyle="secondary"
          disabled={busy}
          margin={false}
          onClick={() => void run([id], "hide")}
          size="medium"
        >
          Hide
        </Button>
      ) : null}
      {status !== "approved" ? (
        <Button
          buttonStyle="primary"
          disabled={busy}
          margin={false}
          onClick={() => void run([id], "approve")}
          size="medium"
        >
          Approve
        </Button>
      ) : null}
    </div>
  );
}

/**
 * Comments list ⋯ menu (`listMenuItems`): **Approve Selected** at once, and
 * **Hide Selected** after a confirmation naming how many.
 */
export function CommentBulkActions() {
  const staff = useIsStaff();
  const { count, getSelectedIds } = useSelection();
  const { openModal } = useModal();
  const { busy, run } = useModerateComments();
  if (!staff) return null;

  const selected = count > 0;
  const noun = count === 1 ? "comment" : `${count} comments`;

  return (
    <>
      <PopupList.Button
        disabled={!selected || busy}
        onClick={() => void run(getSelectedIds(), "approve")}
      >
        Approve Selected
      </PopupList.Button>
      <PopupList.Button
        disabled={!selected || busy}
        onClick={() => openModal(HIDE_SELECTED_MODAL)}
      >
        Hide Selected
      </PopupList.Button>
      <ConfirmationModal
        body={
          <p>
            Members will no longer see {count === 1 ? "this" : "these"} {noun}.
            You can approve {count === 1 ? "it" : "them"} again later.
          </p>
        }
        confirmLabel="Hide"
        confirmingLabel="Hiding…"
        heading={`Hide ${noun}?`}
        modalSlug={HIDE_SELECTED_MODAL}
        onConfirm={() => run(getSelectedIds(), "hide")}
      />
    </>
  );
}
