"use client";

import { useEffect, useState } from "react";
import { Banner, Button, Pill } from "@payloadcms/ui";

/**
 * AI Chat's pieces of its page in /admin (Modules → AI Chat), placed in the
 * settings tabs with `modAdminComponent("chat", <name>)` (manifest
 * `admin.components`). Built with Payload's components and the kit's panel
 * classes, like the rest of /admin (docs/MODULES.md → Settings panels).
 *
 * - ModelsHelp (Models tab): where to find model slugs.
 * - SkillsLink (Skills tab): the Chat Skills list.
 * - KnowledgeStatus (Knowledge tab): what's indexed, Index now / Rebuild.
 * - PrivacyHelp (Privacy tab): the Vercel docs for the two options.
 * - PaywallActivity (Activity tab): the last 30 days of paywall numbers.
 *
 * Data comes from the module's staff-only routes (src/server/index.ts).
 */

const API = "/api/mod/chat";

const GATEWAY_MODELS = "https://vercel.com/ai-gateway/models";
const GATEWAY_MODELS_DOCS =
  "https://vercel.com/docs/ai-gateway/models-and-providers";
const GATEWAY_PRIVACY_DOCS =
  "https://vercel.com/docs/ai-gateway/security-and-compliance";
const GATEWAY_ZDR_DOCS =
  "https://vercel.com/docs/ai-gateway/security-and-compliance/zdr";
const GATEWAY_NO_TRAINING_DOCS =
  "https://vercel.com/docs/ai-gateway/security-and-compliance/disallow-prompt-training";

function ExternalLink({ href, children }: { href: string; children: string }) {
  return (
    <a href={href} rel="noreferrer" target="_blank">
      {children} ↗
    </a>
  );
}

function ModelsHelp() {
  return (
    <section className="card kit-panel">
      <header className="kit-panel__header">
        <h3 className="kit-panel__title">Choosing models</h3>
        <p className="kit-panel__description">
          The chat runs on the Vercel AI Gateway, so any language model it
          serves works. Find a model in the{" "}
          <ExternalLink href={GATEWAY_MODELS}>
            AI Gateway model list
          </ExternalLink>{" "}
          and copy its slug (like <code>anthropic/claude-sonnet-5.5</code>) into
          a row below. Saving checks the slug against the gateway.
        </p>
      </header>
      <div className="kit-panel__body">
        <p className="kit-panel__muted kit-panel__small">
          How slugs and providers work:{" "}
          <ExternalLink href={GATEWAY_MODELS_DOCS}>
            Models and providers
          </ExternalLink>
          . Each model is billed by the gateway at its own price; the model's
          page shows it.
        </p>
      </div>
    </section>
  );
}

function SkillsLink() {
  return (
    <section className="card kit-panel">
      <header className="kit-panel__header">
        <h3 className="kit-panel__title">Chat skills</h3>
        <p className="kit-panel__description">
          Skills are personas the chat switches to when a message matches their
          keywords (or the routing model picks them). Write each one's prompt in
          the Chat Skills list, then turn routing on below.
        </p>
      </header>
      <div className="kit-panel__actions">
        <Button
          buttonStyle="secondary"
          el="link"
          size="small"
          url="/admin/collections/mod-chat-skills"
        >
          Open Chat Skills
        </Button>
        <Button
          buttonStyle="secondary"
          el="link"
          size="small"
          url="/admin/collections/mod-chat-skills/create"
        >
          New Skill
        </Button>
      </div>
    </section>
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
    <section className="card kit-panel">
      <header className="kit-panel__header">
        <h3 className="kit-panel__title">
          Site content index{" "}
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
          New and changed items are indexed every 5 minutes. Each passage keeps
          its item's Access Level, so members only get full answers from content
          they can open.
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
    </section>
  );
}

function PrivacyHelp() {
  return (
    <section className="card kit-panel">
      <header className="kit-panel__header">
        <h3 className="kit-panel__title">Your content and the AI providers</h3>
        <p className="kit-panel__description">
          The AI Gateway keeps no prompts or responses itself. The options below
          decide which model providers it may route to. They apply to every chat
          request, title, document the chat writes and the content index.
        </p>
      </header>
      <div className="kit-panel__body">
        <p className="kit-panel__muted kit-panel__small">
          <ExternalLink href={GATEWAY_NO_TRAINING_DOCS}>
            Disallow prompt training
          </ExternalLink>{" "}
          ·{" "}
          <ExternalLink href={GATEWAY_ZDR_DOCS}>
            Zero data retention
          </ExternalLink>{" "}
          ·{" "}
          <ExternalLink href={GATEWAY_PRIVACY_DOCS}>
            Security and compliance
          </ExternalLink>
        </p>
        <p className="kit-panel__muted kit-panel__small">
          Retrieval stays inside your database: premium passages are only sent
          to the model for members who can open them, or as a short excerpt to
          summarize under the soft paywall.
        </p>
      </div>
    </section>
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
          "Members who hit the paywall",
          String(data.membersReached),
          "Distinct members blocked or shown locked content.",
        ],
        [
          "Stopped by the hard paywall",
          String(data.blockedHard),
          "Messages turned away for lack of a plan.",
        ],
        [
          "Stopped by the meter",
          String(data.blockedMetered),
          "Messages after the free ones ran out.",
        ],
        [
          "Answers from locked content",
          String(data.gatedAnswers),
          "Soft paywall: summarized with an unlock link.",
        ],
        [
          "Upgrade clicks",
          String(data.ctaClicks),
          "Clicks on the chat's upgrade button.",
        ],
        [
          "Conversions",
          String(data.conversions),
          "Members who hit the paywall and now have a paid plan.",
        ],
        ["Conversion rate", rate, "Conversions ÷ members who hit the paywall."],
      ]
    : [];

  return (
    <section className="card kit-panel">
      <header className="kit-panel__header">
        <h3 className="kit-panel__title">Paywall, last 30 days</h3>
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
          <table className="kit-panel__small" style={{ width: "100%" }}>
            <tbody>
              {rows.map(([label, value, hint]) => (
                <tr key={label}>
                  <td>
                    {label}
                    <div className="kit-panel__muted">{hint}</div>
                  </td>
                  <td style={{ textAlign: "right", fontWeight: 600 }}>
                    {value}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}

export const adminComponents = {
  ModelsHelp,
  SkillsLink,
  KnowledgeStatus,
  PrivacyHelp,
  PaywallActivity,
};
