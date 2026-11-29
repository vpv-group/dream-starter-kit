"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Button,
  ConfirmationModal,
  PopupList,
  toast,
  useAuth,
  useConfig,
  useDocumentInfo,
  useFormFields,
  useModal,
} from "@payloadcms/ui";
import { formatAdminURL } from "payload/shared";

import type { ModerationRequest } from "./api";
import type { ReportTargetSummary } from "./use-report-target";
import { errorMessage, moderate } from "./api";
import { useReportTarget } from "./use-report-target";

import "./moderation.css";

const REMOVE_MODAL = "report-remove-content";
const SUSPEND_MODAL = "report-suspend-user";
const OPEN_STATUSES = ["open", "reviewing"];

// Moderation is for admins and editors (payload/access: `isStaff`).
const STAFF_ROLES = ["admin", "editor"];

/** The saved report's id, for staff only. */
function useReportId(): string | null {
  const { user } = useAuth<{ roles?: string[] | null }>();
  const { id, collectionSlug } = useDocumentInfo();
  const staff = (user?.roles ?? []).some((r) => STAFF_ROLES.includes(r));
  return staff && collectionSlug === "reports" && id != null
    ? String(id)
    : null;
}

function useRun(reportId: string | null) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const run = async (
    action: Extract<ModerationRequest, { collection: "reports" }>["action"],
  ) => {
    if (!reportId) return;
    setBusy(true);
    try {
      toast.success(
        await moderate({ collection: "reports", id: reportId, action }),
      );
      router.refresh();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  return { busy, run };
}

function quote(target: ReportTargetSummary | null): string {
  if (!target) return "the reported content";
  return target.excerpt
    ? `the ${target.noun} “${target.excerpt}”`
    : `this ${target.noun}`;
}

/**
 * Report edit view → **Resolve** and **Dismiss** (`beforeDocumentControls`)
 * while the report is open, plus the two confirmation modals the ⋯ menu
 * opens (`ReportMenuItems`). Status is read-only on the form: these buttons
 * are how it changes (PLAN §11.11).
 */
export function ReportActionButtons() {
  const reportId = useReportId();
  const status = useFormFields(([fields]) => fields.status?.value);
  const target = useReportTarget();
  const { busy, run } = useRun(reportId);
  if (!reportId) return null;

  const open = typeof status === "string" && OPEN_STATUSES.includes(status);
  const author = target?.authorName ?? "the author";

  return (
    <>
      {open ? (
        <div className="kit-moderation__buttons">
          <Button
            buttonStyle="secondary"
            disabled={busy}
            margin={false}
            onClick={() => void run("dismiss")}
            size="medium"
          >
            Dismiss
          </Button>
          <Button
            buttonStyle="primary"
            disabled={busy}
            margin={false}
            onClick={() => void run("resolve")}
            size="medium"
          >
            Resolve
          </Button>
        </div>
      ) : null}
      <ConfirmationModal
        body={
          <p>
            This moves {quote(target)} by {author} to the Trash, so members no
            longer see it, and resolves this report. You can restore it from the
            Trash.
          </p>
        }
        confirmLabel="Remove Content"
        confirmingLabel="Removing…"
        heading={`Remove this ${target?.noun ?? "content"}?`}
        modalSlug={REMOVE_MODAL}
        onConfirm={() => run("remove-content")}
      />
      <ConfirmationModal
        body={
          <p>
            {author} wrote {quote(target)}. Suspending sets their account status
            to Suspended and resolves this report. You can change it back on
            their Users page.
          </p>
        }
        confirmLabel="Suspend User"
        confirmingLabel="Suspending…"
        heading={`Suspend ${author}?`}
        modalSlug={SUSPEND_MODAL}
        onConfirm={() => run("suspend-user")}
      />
    </>
  );
}

/**
 * The report's ⋯ menu (`editMenuItems`): View Target, Copy Report ID, then
 * Remove Content and Suspend User.
 */
export function ReportMenuItems() {
  const reportId = useReportId();
  const target = useReportTarget();
  const {
    config: {
      routes: { admin: adminRoute },
    },
  } = useConfig();
  if (!reportId) return null;
  return (
    <>
      {target && !target.inTrash ? (
        <PopupList.Button
          href={formatAdminURL({
            adminRoute,
            path: `/collections/${target.collection}/${target.id}`,
          })}
        >
          View Target
        </PopupList.Button>
      ) : null}
      <PopupList.Button
        onClick={() => {
          void navigator.clipboard
            .writeText(reportId)
            .then(() => toast.success("Report ID copied."))
            .catch(() => toast.error("Couldn't copy."));
        }}
      >
        Copy Report ID
      </PopupList.Button>
      {target ? <PopupList.Divider /> : null}
      {!target ? null : <ReportTargetActions target={target} />}
    </>
  );
}

function ReportTargetActions({ target }: { target: ReportTargetSummary }) {
  const { openModal } = useModal();
  return (
    <>
      {target.inTrash ? null : (
        <PopupList.Button onClick={() => openModal(REMOVE_MODAL)}>
          Remove Content
        </PopupList.Button>
      )}
      {target.authorName ? (
        <PopupList.Button onClick={() => openModal(SUSPEND_MODAL)}>
          Suspend User
        </PopupList.Button>
      ) : null}
    </>
  );
}
