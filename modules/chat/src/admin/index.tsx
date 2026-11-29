"use client";

import type { ReactNode } from "react";
import { useEffect, useState } from "react";
import { Banner, Button, Pill } from "@payloadcms/ui";

import { Assistant } from "./assistant/Assistant";
import { AssistantComposer } from "./assistant/AssistantComposer";

/**
 * AI Chat's pieces of its settings page in /admin (Modules → AI Chat →
 * Settings), placed with `modAdminComponent("chat", <name>)` (manifest
 * `admin.components`). Payload's own components, classes and slots only
 * (docs/DESIGN-SYSTEM.md → The admin panel):
 *
 * - Field descriptions with links, in Payload's `Description` slot and its
 *   `field-description` class: ModelsDescription (Models), and
 *   NoTrainingDescription / ZdrDescription (Privacy).
 * - Panels for live data, as `ui` fields with Payload's `field-type` spacing
 *   (a `div`, like every field: Payload drops the margin of the last element
 *   of each type, so a lone `section` would lose it) and the kit's panel
 *   classes: KnowledgeStatus (Knowledge: what's indexed,
 *   Index Changes Now / Rebuild Index) and PaywallActivity (Activity: the
 *   last 30 days of paywall numbers).
 *
 * Data comes from the module's staff-only routes (src/server/index.ts).
 */

const API = "/api/mod/chat";

const GATEWAY_MODELS = "https://vercel.com/ai-gateway/models";
const GATEWAY_MODELS_DOCS =
  "https://vercel.com/docs/ai-gateway/models-and-providers";
const GATEWAY_ZDR_DOCS =
  "https://vercel.com/docs/ai-gateway/security-and-compliance/zdr";
const GATEWAY_NO_TRAINING_DOCS =
  "https://vercel.com/docs/ai-gateway/security-and-compliance/disallow-prompt-training";

function ExternalLink({ href, children }: { href: string; children: string }) {
  return (
    <a href={href} rel="noreferrer" target="_blank">
      {children}
    </a>
  );
}

/** Payload's field description, with room for links. */
function Description({
  marginPlacement,
  children,
}: {
  marginPlacement?: "bottom" | "top";
  children: ReactNode;
}) {
  return (
    <div
      className={[
        "field-description",
        marginPlacement === "bottom" ? "field-description--margin-bottom" : "",
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <span>{children}</span>
    </div>
  );
}

interface DescriptionProps {
  marginPlacement?: "bottom" | "top";
}

function ModelsDescription({ marginPlacement }: DescriptionProps) {
  return (
    <Description marginPlacement={marginPlacement}>
      Shown in this order in the chat's model picker. Any language model the
      Vercel AI Gateway serves works: copy its slug from the{" "}
      <ExternalLink href={GATEWAY_MODELS}>AI Gateway model list</ExternalLink>{" "}
      (how slugs work:{" "}
      <ExternalLink href={GATEWAY_MODELS_DOCS}>
        Models and Providers
      </ExternalLink>
      ). Saving checks each slug with the gateway.
    </Description>
  );
}

function NoTrainingDescription({ marginPlacement }: DescriptionProps) {
  return (
    <Description marginPlacement={marginPlacement}>
      Routes only to providers that don't train on prompts. Free on every plan;
      a model with no such provider fails instead.{" "}
      <ExternalLink href={GATEWAY_NO_TRAINING_DOCS}>
        Disallow prompt training
      </ExternalLink>
    </Description>
  );
}

function ZdrDescription({ marginPlacement }: DescriptionProps) {
  return (
    <Description marginPlacement={marginPlacement}>
      Routes only to providers that keep nothing. Needs a Vercel Pro or
      Enterprise plan or purchased AI Gateway credits; otherwise chats fail with
      a permission error.{" "}
      <ExternalLink href={GATEWAY_ZDR_DOCS}>Zero data retention</ExternalLink>
    </Description>
  );
}

interface KnowledgeState {
  enabled: boolean;
  available: boolean;
  passages: number;
  documents: number;
  byCollection: { collection: string; documents: number }[];
  lastIndexedAt: string | null;
}

interface IndexReport {
  skipped?: "disabled" | "no-gateway-key";
  indexed: number;
  removed: number;
  pending: number;
  missingCollections: string[];
  errors: string[];
}

function KnowledgeStatus() {
  const [state, setState] = useState<KnowledgeState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"changes" | "full" | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [reloads, setReloads] = useState(0);

  useEffect(() => {
    let cancelled = false;
    fetch(`${API}/admin/knowledge`, { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) throw new Error(String(res.status));
        const json = (await res.json()) as KnowledgeState;
        if (!cancelled) setState(json);
      })
      .catch(() => {
        if (!cancelled) setError("Couldn't load the index status.");
      });
    return () => {
      cancelled = true;
    };
  }, [reloads]);

  const run = async (full: boolean) => {
    setBusy(full ? "full" : "changes");
    setNote(null);
    setError(null);
    let indexed = 0;
    let removed = 0;
    const problems: string[] = [];
    try {
      // Each call indexes a batch; keep going while documents are waiting.
      for (let round = 0; round < 50; round++) {
        const res = await fetch(`${API}/admin/knowledge/reindex`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ full: full && round === 0 }),
        });
        if (!res.ok) throw new Error(String(res.status));
        const report = (await res.json()) as IndexReport;
        if (report.skipped === "disabled") {
          setNote("Turn on “Answer from site content” and save first.");
          return;
        }
        if (report.skipped === "no-gateway-key") {
          setError("Indexing needs an AI Gateway key (AI_GATEWAY_API_KEY).");
          return;
        }
        indexed += report.indexed;
        removed += report.removed;
        problems.push(
          ...report.errors,
          ...report.missingCollections.map(
            (c) => `No collection with the slug “${c}”.`,
          ),
        );
        if (report.pending === 0 || report.indexed === 0) break;
      }
      setNote(
        `Indexed ${indexed} ${indexed === 1 ? "item" : "items"}` +
          (removed ? `, removed ${removed}` : "") +
          ".",
      );
      if (problems.length)
        setError([...new Set(problems)].slice(0, 5).join(" "));
    } catch {
      setError("Indexing failed. Try again in a minute.");
    } finally {
      setBusy(null);
      setReloads((n) => n + 1);
    }
  };

  return (
    <div className="card kit-panel field-type">
      <header className="kit-panel__header">
        <h3 className="kit-panel__title">
          Site Content Index{" "}
          {state &&
            (state.enabled ? (
              <Pill pillStyle="success" size="small">
                On
              </Pill>
            ) : (
              <Pill pillStyle="light-gray" size="small">
                Off
              </Pill>
            ))}
        </h3>
        <p className="kit-panel__description">
          New and changed items are indexed every 5 minutes. Save your changes
          before indexing by hand.
        </p>
      </header>
      <div className="kit-panel__body">
        {note && <Banner type="success">{note}</Banner>}
        {error && <Banner type="error">{error}</Banner>}
        {state && !state.available && (
          <Banner type="default">
            Add an AI Gateway key (AI_GATEWAY_API_KEY) to index content.
          </Banner>
        )}
        {state && (
          <>
            <p>
              {state.documents.toLocaleString("en-US")} items ·{" "}
              {state.passages.toLocaleString("en-US")} passages
              {state.lastIndexedAt && (
                <span className="kit-panel__muted">
                  {" "}
                  · last indexed{" "}
                  {new Date(state.lastIndexedAt).toLocaleString()}
                </span>
              )}
            </p>
            <p className="kit-panel__muted kit-panel__small">
              {state.byCollection
                .map((c) => `${c.collection}: ${c.documents}`)
                .join(" · ")}
            </p>
          </>
        )}
      </div>
      <div className="kit-panel__actions">
        <Button
          buttonStyle="secondary"
          disabled={busy !== null}
          onClick={() => void run(false)}
          size="small"
        >
          {busy === "changes" ? "Indexing…" : "Index Changes Now"}
        </Button>
        <Button
          buttonStyle="secondary"
          disabled={busy !== null}
          onClick={() => void run(true)}
          size="small"
        >
          {busy === "full" ? "Rebuilding…" : "Rebuild Index"}
        </Button>
      </div>
    </div>
  );
}

interface Activity {
  days: number;
  blockedHard: number;
  blockedMetered: number;
  gatedAnswers: number;
  ctaClicks: number;
  conversions: number;
  membersReached: number;
}

function PaywallActivity() {
  const [data, setData] = useState<Activity | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    fetch(`${API}/admin/activity`, { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) throw new Error(String(res.status));
        setData((await res.json()) as Activity);
      })
      .catch(() => setError(true));
  }, []);

  const rate =
    data && data.membersReached > 0
      ? `${Math.round((data.conversions / data.membersReached) * 100)}%`
      : "—";
  const rows: [string, string, string][] = data
    ? [
        [
          "Members Who Hit the Paywall",
          String(data.membersReached),
          "Distinct members blocked or shown locked content.",
        ],
        [
          "Stopped by the Hard Paywall",
          String(data.blockedHard),
          "Messages turned away for lack of a plan.",
        ],
        [
          "Stopped by the Meter",
          String(data.blockedMetered),
          "Messages after the free ones ran out.",
        ],
        [
          "Answers From Locked Content",
          String(data.gatedAnswers),
          "Soft paywall: summarized with an unlock link.",
        ],
        [
          "Upgrade Clicks",
          String(data.ctaClicks),
          "Clicks on the chat's upgrade button.",
        ],
        [
          "Conversions",
          String(data.conversions),
          "Members who hit the paywall and now have a paid plan.",
        ],
        ["Conversion Rate", rate, "Conversions ÷ members who hit the paywall."],
      ]
    : [];

  return (
    <div className="card kit-panel field-type">
      <header className="kit-panel__header">
        <h3 className="kit-panel__title">Paywall, Last 30 Days</h3>
        <p className="kit-panel__description">
          Use these to tune the free allowance and the summary style: many
          blocks with few clicks suggests a stingy meter or unclear message;
          many locked-content answers with few conversions suggests the
          summaries give too much away.
        </p>
      </header>
      <div className="kit-panel__body">
        {error && <Banner type="error">Couldn't load the numbers.</Banner>}
        {data && (
          <dl className="kit-panel__stats">
            {rows.map(([label, value, hint]) => (
              <div className="kit-panel__stat" key={label}>
                <dt>
                  {label}
                  <span className="kit-panel__muted kit-panel__small">
                    {hint}
                  </span>
                </dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        )}
      </div>
    </div>
  );
}

export const adminComponents = {
  // The admin assistant (manifest admin.assistant): the docked panel and
  // Home's composer (src/admin/assistant).
  Assistant,
  AssistantComposer,
  ModelsDescription,
  NoTrainingDescription,
  ZdrDescription,
  KnowledgeStatus,
  PaywallActivity,
};
