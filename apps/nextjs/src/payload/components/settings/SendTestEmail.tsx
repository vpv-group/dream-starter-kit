"use client";

import { useState } from "react";
import { Button, toast, useAuth } from "@payloadcms/ui";

/**
 * Authentication → **Send Test Email** (document controls, admins): sends
 * a sign-in email to you through Supabase, to check auth emails arrive.
 */
export function SendTestEmailButton() {
  const { user } = useAuth<{ roles?: string[] | null }>();
  const [busy, setBusy] = useState(false);
  if (!(user?.roles ?? []).includes("admin")) return null;

  const send = async () => {
    setBusy(true);
    try {
      const res = await fetch("/api/cms/auth/test-email", {
        method: "POST",
        credentials: "include",
      });
      const data = (await res.json().catch(() => ({}))) as {
        message?: string;
        error?: string;
      };
      if (res.ok) toast.success(data.message ?? "Test email sent.");
      else toast.error(data.error ?? "Couldn't send the test email.");
    } catch {
      toast.error("Couldn't send the test email.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Button
      buttonStyle="secondary"
      disabled={busy}
      margin={false}
      onClick={() => void send()}
      size="medium"
    >
      {busy ? "Sending…" : "Send Test Email"}
    </Button>
  );
}
