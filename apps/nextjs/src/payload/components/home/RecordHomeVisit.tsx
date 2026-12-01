"use client";

import { useEffect, useRef } from "react";
import { usePreferences } from "@payloadcms/ui";

import type { HomeVisits } from "~/lib/admin/setup-headline";
import { HOME_VISITS_PREFERENCE_KEY } from "~/lib/admin/setup-headline";

/**
 * Saves this visit to Home (the record HomeHeader worked out on the server)
 * in the person's Payload preferences, so the next visit knows how many
 * sessions they've had and which setup line they saw. Renders nothing.
 */
export function RecordHomeVisit({ visits }: { visits: HomeVisits }) {
  const { setPreference } = usePreferences();
  const saved = useRef(false);
  useEffect(() => {
    if (saved.current) return;
    saved.current = true;
    void setPreference(HOME_VISITS_PREFERENCE_KEY, visits).catch(
      () => undefined,
    );
  }, [setPreference, visits]);
  return null;
}
