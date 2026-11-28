"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Button,
  Popup,
  PopupList,
  toast,
  usePreferences,
} from "@payloadcms/ui";

import type { SnoozeState } from "~/lib/admin/attention";
import {
  ALERTS_PREFERENCE_KEY,
  pruneSnoozes,
  SNOOZE_OPTIONS,
  snoozeUntil,
} from "~/lib/admin/attention";

/**
 * Put an alert away for a while, or bring a snoozed one back. Stored in the
 * signed-in person's own preferences, so it changes nothing for anyone else.
 * A critical alert has no Snooze.
 */
export function SnoozeMenu({
  alertKey,
  snoozed,
}: {
  alertKey: string;
  /** This alert is snoozed now: offer to bring it back. */
  snoozed: boolean;
}) {
  const { getPreference, setPreference } = usePreferences();
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  const save = async (change: (state: SnoozeState) => SnoozeState) => {
    setBusy(true);
    try {
      // Nothing stored yet reads as undefined, whatever the type says.
      const stored = await getPreference<{ snoozed?: SnoozeState } | undefined>(
        ALERTS_PREFERENCE_KEY,
      );
      await setPreference(ALERTS_PREFERENCE_KEY, {
        snoozed: change(pruneSnoozes(stored?.snoozed ?? {})),
      });
      router.refresh();
    } catch {
      toast.error("That didn't save. Try again.");
    } finally {
      setBusy(false);
    }
  };

  if (snoozed) {
    return (
      <Button
        buttonStyle="secondary"
        disabled={busy}
        onClick={() =>
          void save((state) =>
            Object.fromEntries(
              Object.entries(state).filter(([key]) => key !== alertKey),
            ),
          )
        }
        size="small"
      >
        Bring Back
      </Button>
    );
  }

  return (
    <Popup
      button={
        <Button buttonStyle="secondary" disabled={busy} el="div" size="small">
          Snooze
        </Button>
      }
      buttonType="custom"
      horizontalAlign="right"
      size="small"
      verticalAlign="bottom"
    >
      <PopupList.ButtonGroup>
        {SNOOZE_OPTIONS.map((option) => (
          <PopupList.Button
            key={option.hours}
            onClick={() =>
              void save((state) => ({
                ...state,
                [alertKey]: snoozeUntil(option.hours),
              })).then(() => toast.success("Snoozed."))
            }
          >
            {option.label}
          </PopupList.Button>
        ))}
      </PopupList.ButtonGroup>
    </Popup>
  );
}
