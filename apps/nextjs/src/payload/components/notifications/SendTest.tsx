"use client";

import { useState } from "react";
import {
  Button,
  PopupList,
  toast,
  useAuth,
  useFormFields,
} from "@payloadcms/ui";

import "./notifications.css";

const STAFF_ROLES = ["admin", "editor"];

function useSendTest() {
  const { user } = useAuth<{ roles?: string[] | null }>();
  const allowed = (user?.roles ?? []).some((r) => STAFF_ROLES.includes(r));
  const title = useFormFields(([f]) => f.title?.value);
  const body = useFormFields(([f]) => f.body?.value);
  const url = useFormFields(([f]) => f.deepLink?.value);
  const [busy, setBusy] = useState(false);

  const send = async () => {
    if (typeof title !== "string" || !title.trim()) {
      toast.error("Add a title before sending a test.");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/cms/notifications/test", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          body: typeof body === "string" ? body : null,
          url: typeof url === "string" ? url : null,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        sent?: number;
      };
      if (!res.ok) throw new Error(data.error ?? "Something went wrong.");
      const n = data.sent ?? 0;
      toast.success(
        `Test sent to your ${n === 1 ? "device" : `${n} devices`}.`,
      );
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  };
  return { allowed, busy, send };
}

/**
 * Push Notifications → **Send Test to Me** (`beforeDocumentControls`): sends
 * what is in the form now, saved or not, to the signed-in staff member's own
 * devices only (/api/cms/notifications/test). Below 768 px it is in the ⋯
 * menu instead (`SendTestMenuItem`).
 */
export function SendTestButton() {
  const { allowed, busy, send } = useSendTest();
  if (!allowed) return null;
  return (
    <Button
      buttonStyle="secondary"
      className="kit-send-test__button"
      disabled={busy}
      margin={false}
      onClick={() => void send()}
      size="medium"
    >
      Send Test to Me
    </Button>
  );
}

export function SendTestMenuItem() {
  const { allowed, busy, send } = useSendTest();
  if (!allowed) return null;
  return (
    <PopupList.Button
      className="kit-send-test__menu-item"
      disabled={busy}
      onClick={() => void send()}
    >
      Send Test to Me
    </PopupList.Button>
  );
}
