"use client";

import { useEffect, useState } from "react";
import { useConfig, useFormFields } from "@payloadcms/ui";

/**
 * Theme Settings, side panel (W25): when the live theme was last published,
 * so a draft's editor knows what the site shows now. Read from the global's
 * version history (admins can read it).
 */
export function LastPublished() {
  const {
    config: {
      routes: { api },
    },
  } = useConfig();
  // Changes when this page saves, so a publish here updates the line.
  const updatedAt = useFormFields(([f]) => f.updatedAt?.value);
  const [published, setPublished] = useState<string | null | undefined>(
    undefined,
  );

  useEffect(() => {
    let cancelled = false;
    const query = new URLSearchParams({
      "where[version._status][equals]": "published",
      sort: "-updatedAt",
      limit: "1",
      depth: "0",
    });
    void fetch(`${api}/globals/theme-settings/versions?${query.toString()}`, {
      credentials: "include",
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { docs?: Record<string, unknown>[] } | null) => {
        if (cancelled) return;
        const at = data?.docs?.[0]?.updatedAt;
        setPublished(typeof at === "string" ? at : null);
      })
      .catch(() => {
        if (!cancelled) setPublished(null);
      });
    return () => {
      cancelled = true;
    };
  }, [api, updatedAt]);

  if (published === undefined) return null;
  return (
    <div className="field-type">
      <div className="field-label">Last Published</div>
      <p className="field-description">
        {published
          ? new Date(published).toLocaleString("en-US", {
              dateStyle: "medium",
              timeStyle: "short",
            })
          : "Not published yet. The site shows the built-in theme."}
      </p>
    </div>
  );
}
