"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { usePreferences } from "@payloadcms/ui";

import { SETUP_PREFERENCE_KEY } from "~/lib/admin/setup";

/**
 * "Hide" on Finish Setting Up: puts the guide away for this admin (their
 * preferences). The steps themselves stay reachable from Settings.
 */
export function DismissSetupButton() {
  const { setPreference } = usePreferences();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <button
      className="kit-widget__link"
      disabled={busy}
      onClick={() => {
        setBusy(true);
        void setPreference(SETUP_PREFERENCE_KEY, { dismissed: true }).then(() =>
          router.refresh(),
        );
      }}
      type="button"
    >
      Hide
    </button>
  );
}
