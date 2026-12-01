"use client";

import { useEffect, useState } from "react";
import { Banner, Button, toast } from "@payloadcms/ui";

import type { OutdatedState, UpdateOp } from "~/lib/mod/outdated-core";
import { refreshModulesAdmin } from "../modules/use-modules-admin";

/**
 * The banner itself (see UpdatesAlert). Lists what is behind, then:
 * - Update / Update all: ONE module-ops `queue` run for everything without
 *   an update PR yet. It starts them dependencies first — the kit, then the
 *   modules others require — and module-ops.yml starts each waiting one by
 *   itself when what it waits for merges (tooling/mod/src/ops/queue.ts).
 *   Like Update on the Modules screen, the click is the approval: module PRs
 *   merge once their checks pass; the kit PR follows "Merge updates
 *   automatically" (/admin → Updates).
 * - a module that waits shows why: "after the kit update", "after CRM".
 * - GitHub not connected: a link to connect it instead.
 * Dismissing hides the banner until a newer version shows up.
 */

type Outdated = OutdatedState & { githubConnected: boolean; ops: UpdateOp[] };

const CACHE_MS = 60_000;
const DISMISS_KEY = "dream:updates-alert-dismissed";
// One fetch per minute across admin page navigations.
let cached: { at: number; data: Outdated } | null = null;

async function loadOutdated(force = false): Promise<Outdated | null> {
  if (!force && cached && Date.now() - cached.at < CACHE_MS) return cached.data;
  try {
    const res = await fetch("/api/modules/outdated", { cache: "no-store" });
    if (!res.ok) return null;
    const data = (await res.json()) as Outdated;
    cached = { at: Date.now(), data };
    return data;
  } catch {
    return null;
  }
}

/** What's on offer, as one string: a new version re-shows a dismissed banner. */
const signature = (d: Outdated) =>
  [
    d.kit ? `kit@${d.kit.to}` : "",
    ...d.modules.map((m) => `${m.slug}@${m.to}`),
  ].join(",");

function readDismissed(): string | null {
  try {
    return window.localStorage.getItem(DISMISS_KEY);
  } catch {
    return null;
  }
}

export function UpdatesAlertClient() {
  const [data, setData] = useState<Outdated | null>(null);
  // Nothing renders before the data loads, so server and client agree.
  const [dismissed, setDismissed] = useState<string | null>(() =>
    typeof window === "undefined" ? null : readDismissed(),
  );
  const [busy, setBusy] = useState(false);
  const [started, setStarted] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void loadOutdated().then((d) => {
      if (!cancelled) setData(d);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  if (!data || (!data.kit && data.modules.length === 0)) return null;
  const sig = signature(data);
  if (dismissed === sig) return null;

  const items = [
    ...(data.kit
      ? [
          {
            key: "kit",
            label: `Dream Starter Kit ${data.kit.from} → ${data.kit.to}`,
            pr: data.kit.pr,
            note: null as string | null,
          },
        ]
      : []),
    ...data.modules.map((m) => ({
      key: m.slug,
      label: `${m.name} ${m.from} → ${m.to}`,
      pr: m.pr,
      note: m.needsKit
        ? "after the kit update"
        : m.waitsFor.length > 0
          ? `after ${m.waitsFor.join(" and ")}`
          : null,
    })),
  ];

  const updateAll = async () => {
    setBusy(true);
    let failed = 0;
    // One queue run: module-ops.yml orders the updates itself.
    for (const op of data.ops) {
      try {
        const res = await fetch("/api/modules/ops", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(op),
        });
        if (!res.ok) {
          failed++;
          const body = (await res.json().catch(() => ({}))) as {
            error?: string;
          };
          toast.error(
            body.error ?? `Couldn't start the updates (HTTP ${res.status}).`,
          );
        }
      } catch {
        failed++;
        toast.error("Request failed. Check your connection and try again.");
      }
    }
    if (failed < data.ops.length) {
      setStarted(true);
      toast.success(
        "Updates started. Each pull request opens once the updates it needs have merged, and merges once its checks pass.",
      );
    }
    cached = null;
    void refreshModulesAdmin(true);
    setBusy(false);
  };

  const dismiss = () => {
    try {
      window.localStorage.setItem(DISMISS_KEY, sig);
    } catch {
      // Private window: hide it for this page only.
    }
    setDismissed(sig);
  };

  const link = (label: string) => (
    <Button
      el="link"
      url="/admin/updates"
      buttonStyle="secondary"
      size="small"
      margin={false}
    >
      {label}
    </Button>
  );
  const action = !data.githubConnected ? (
    link("Connect GitHub to update")
  ) : started || data.running ? (
    link(
      started ? "Update started · View progress" : "Updating · View progress",
    )
  ) : data.ops.length > 0 ? (
    <Button
      size="small"
      margin={false}
      disabled={busy}
      onClick={() => void updateAll()}
    >
      {busy ? "Starting…" : items.length === 1 ? "Update" : "Update all"}
    </Button>
  ) : (
    link("Review updates")
  );

  return (
    <Banner type="info" className="kit-updates-alert">
      <div role="status" className="kit-updates-alert__content">
        <div className="kit-updates-alert__text">
          <strong>
            {items.length === 1 ? "Update available" : "Updates available"}
          </strong>
          {": "}
          {items.map((item, i) => (
            <span key={item.key}>
              {i > 0 ? " · " : null}
              {item.label}
              {item.pr ? (
                <>
                  {" "}
                  <a href={item.pr.url} target="_blank" rel="noreferrer">
                    (PR #{item.pr.number})
                  </a>
                </>
              ) : item.note ? (
                <> ({item.note})</>
              ) : null}
            </span>
          ))}
        </div>
        <div className="kit-updates-alert__actions">
          {action}
          <Button
            buttonStyle="icon-label"
            icon={["x"]}
            size="small"
            margin={false}
            // No tooltip: Payload renders it (hidden) beside the button, and at
            // the banner's right edge it made every admin page scroll sideways.
            aria-label="Dismiss until the next update"
            onClick={dismiss}
          />
        </div>
      </div>
    </Banner>
  );
}
