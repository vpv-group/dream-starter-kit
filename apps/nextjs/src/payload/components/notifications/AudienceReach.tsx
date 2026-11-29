"use client";

import { useEffect, useState } from "react";
import { useFormFields } from "@payloadcms/ui";

import "./notifications.css";

/** A count for one audience (`key` is the request it answers). */
type Reach = { key: string } & (
  { state: "ready"; members: number } | { state: "error" }
);

const DEBOUNCE_MS = 400;

/**
 * Push Notifications → Audience: "Reaches 1,204 members", counted by the
 * server with the same SQL the send uses (PLAN §11.13, W19). Updates as the
 * audience, segment or picked users change.
 */
export function AudienceReach() {
  const audience = useFormFields(([f]) => f.audience?.value);
  const targetUsers = useFormFields(([f]) => f.targetUsers?.value);
  const segment = useFormFields(([f]) => f.segment?.value);
  const [result, setResult] = useState<Reach | null>(null);
  const body = JSON.stringify({
    audience: typeof audience === "string" ? audience : "all",
    targetUsers: Array.isArray(targetUsers) ? targetUsers : null,
    segment:
      segment && typeof segment === "object" && !Array.isArray(segment)
        ? segment
        : null,
  });

  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(() => {
      void fetch("/api/cms/notifications/reach", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body,
      })
        .then(async (res) => {
          const data = (await res.json().catch(() => ({}))) as {
            members?: number;
          };
          if (cancelled) return;
          setResult(
            res.ok && typeof data.members === "number"
              ? { key: body, state: "ready", members: data.members }
              : { key: body, state: "error" },
          );
        })
        .catch(() => {
          if (!cancelled) setResult({ key: body, state: "error" });
        });
    }, DEBOUNCE_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [body]);

  // An answer for an earlier audience reads as still counting.
  const reach = result?.key === body ? result : null;
  return (
    <p className="kit-push-reach" aria-live="polite">
      {!reach
        ? "Counting who this reaches…"
        : reach.state === "error"
          ? "Couldn't count who this reaches."
          : `Reaches ${reach.members.toLocaleString("en-US")} ${
              reach.members === 1 ? "member" : "members"
            }.`}
    </p>
  );
}
