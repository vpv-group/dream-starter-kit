"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, toast, usePreferences } from "@payloadcms/ui";

import { NAV_PINS_PREFERENCE_KEY } from "~/lib/admin/nav-model";

/**
 * Pin to Sidebar / Unpin on a module's page: pinned module groups are listed
 * first in the sidebar, under "Pinned", in the order they were pinned. Kept
 * in the signed-in person's own preferences, so it changes nobody else's
 * sidebar.
 */
export function PinModuleButton({
  slug,
  pinned,
}: {
  slug: string;
  pinned: boolean;
}) {
  const { getPreference, setPreference } = usePreferences();
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  const toggle = async () => {
    setBusy(true);
    try {
      const stored = await getPreference<{ pinned?: string[] } | undefined>(
        NAV_PINS_PREFERENCE_KEY,
      );
      const current = (stored?.pinned ?? []).filter((s) => s !== slug);
      await setPreference(NAV_PINS_PREFERENCE_KEY, {
        pinned: pinned ? current : [...current, slug],
      });
      router.refresh();
    } catch {
      toast.error("That didn't save. Try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Button
      buttonStyle="secondary"
      disabled={busy}
      onClick={() => void toggle()}
      size="medium"
    >
      {pinned ? "Unpin" : "Pin to Sidebar"}
    </Button>
  );
}
