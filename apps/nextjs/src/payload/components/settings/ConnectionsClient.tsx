"use client";

import { useEffect, useMemo, useState } from "react";
import { Banner, Button, Pill, toast } from "@payloadcms/ui";
import { formatAdminURL } from "payload/shared";

import type {
  ConnectionAction,
  ConnectionCard,
  ConnectionCategory,
} from "~/lib/admin/connections/types";
import type { SiteEnvironment } from "~/lib/dream/site-kind";
import {
  CATEGORY_LABEL,
  CONNECTION_CATEGORIES,
  GITHUB_CONNECT_ERRORS,
  needsAttention,
  STATUS_LABEL,
  STATUS_PILL_STYLE,
  summarize,
  summaryLine,
} from "~/lib/admin/connections/types";

/**
 * The /admin/connections page body (ConnectionsView): summary, category
 * tabs, a Needs Attention filter and one card per connection, in Payload's
 * own components and the kit's admin CSS. Cards carry names, statuses and
 * variable names only, never a secret value.
 */

type Filter = "all" | ConnectionCategory;

/** `?<param>=…` the connect flows return with → the card to scroll to. */
const CALLBACKS: { param: string; id: string; name: string; ok: string }[] = [
  { param: "github", id: "github", name: "GitHub", ok: "connected" },
  { param: "supabase", id: "supabase", name: "Supabase", ok: "configured" },
  { param: "vercel", id: "vercel", name: "Vercel", ok: "connected" },
  { param: "hosting", id: "vercel", name: "Vercel", ok: "connected" },
];

async function postJson(
  url: string,
  body?: unknown,
): Promise<Record<string, unknown>> {
  const res = await fetch(url, {
    method: "POST",
    credentials: "include",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body ?? {}),
  });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const message =
      (typeof json.message === "string" && json.message) ||
      (typeof json.error === "string" && json.error) ||
      `Request failed (HTTP ${res.status}).`;
    throw new Error(message);
  }
  return json;
}

export function ConnectionsClient({
  adminRoute,
  cards: initialCards,
  environment,
  onVercel,
  vercelSettingsUrl,
}: {
  adminRoute: string;
  cards: ConnectionCard[];
  environment: SiteEnvironment;
  onVercel: boolean;
  vercelSettingsUrl: string | null;
}) {
  const [cards, setCards] = useState(initialCards);
  const [filter, setFilter] = useState<Filter>("all");
  const [attentionOnly, setAttentionOnly] = useState(false);
  const [callbackError, setCallbackError] = useState<string | null>(null);
  const [callbackOk, setCallbackOk] = useState<string | null>(null);

  const summary = useMemo(() => summarize(cards), [cards]);
  const tabs = useMemo<Filter[]>(
    () => [
      "all",
      ...CONNECTION_CATEGORIES.filter((c) =>
        cards.some((card) => card.category === c),
      ),
    ],
    [cards],
  );
  const visible = cards.filter(
    (c) =>
      (filter === "all" ? c.category !== "available" : c.category === filter) &&
      (!attentionOnly || needsAttention(c)),
  );

  // Back from a connect flow (`?github=connected`), or a link to `#<id>`:
  // say how it went and bring the card into view.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    let target = decodeURIComponent(window.location.hash.slice(1));
    let error: string | null = null;
    let ok: string | null = null;
    for (const cb of CALLBACKS) {
      const value = params.get(cb.param);
      if (value === null) continue;
      target = cb.id;
      // A banner, not a toast: on first render the toaster may not be
      // listening yet, and a toast sent then is lost.
      if (value === cb.ok) ok = `${cb.name} is connected.`;
      else {
        error =
          (cb.param === "github" ? GITHUB_CONNECT_ERRORS[value] : undefined) ??
          `${cb.name} didn't connect. Try again.`;
      }
    }
    if (!target && !error && !ok) return;
    const frame = requestAnimationFrame(() => {
      if (error) setCallbackError(error);
      if (ok) setCallbackOk(ok);
      if (!target) return;
      // The card may sit under another tab.
      const card = initialCards.find((c) => c.id === target);
      setFilter(card?.category === "available" ? "available" : "all");
      setAttentionOnly(false);
      requestAnimationFrame(() => {
        document
          .getElementById(target)
          ?.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [initialCards]);

  const replace = (card: ConnectionCard) =>
    setCards((all) => all.map((c) => (c.id === card.id ? card : c)));

  return (
    <div className="kit-connections-page">
      {environment === "production" && summary.requiredMissing > 0 ? (
        <Banner type="error">
          <strong>
            {summary.requiredMissing === 1
              ? "A required connection is missing."
              : `${summary.requiredMissing} required connections are missing.`}
          </strong>{" "}
          Parts of this site won&apos;t work until it&apos;s connected. Use{" "}
          <em>Needs Attention</em> to see what to fix.
        </Banner>
      ) : null}
      {callbackOk ? <Banner type="success">{callbackOk}</Banner> : null}
      {callbackError ? (
        <Banner type="info">
          <strong>That didn&apos;t connect yet.</strong> {callbackError}
        </Banner>
      ) : null}

      <div className="kit-connections__summary">
        <p data-testid="connections-summary">{summaryLine(summary)}</p>
        <Button
          buttonStyle="secondary"
          margin={false}
          onClick={() => {
            void postJson("/api/cms/connections/check")
              .then(() => window.location.reload())
              .catch((err: unknown) => toast.error((err as Error).message));
          }}
          size="small"
        >
          Check All Again
        </Button>
      </div>

      <div className="kit-connections__filters">
        <div aria-label="Categories" className="kit-connections__tabs">
          {tabs.map((tab) => (
            <button
              aria-pressed={filter === tab}
              className="kit-connections__tab"
              key={tab}
              onClick={() => setFilter(tab)}
              type="button"
            >
              {tab === "all" ? "All" : CATEGORY_LABEL[tab]}
            </button>
          ))}
        </div>
        <button
          aria-pressed={attentionOnly}
          className="kit-connections__tab kit-connections__attention"
          onClick={() => setAttentionOnly((v) => !v)}
          type="button"
        >
          Needs Attention
        </button>
      </div>

      {visible.length === 0 ? (
        <p className="kit-settings__empty">
          {attentionOnly
            ? "Nothing here needs attention."
            : filter === "available"
              ? "No other connectors are available right now."
              : "No connections here."}
        </p>
      ) : (
        <ul className="kit-connections">
          {visible.map((card) => (
            <ConnectionCardItem
              adminRoute={adminRoute}
              card={card}
              key={card.id}
              onChange={replace}
              onVercel={onVercel}
              vercelSettingsUrl={vercelSettingsUrl}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

function adminHref(adminRoute: string, path: string): string {
  return formatAdminURL({ adminRoute, path: path as `/${string}` });
}

function ConnectionCardItem({
  adminRoute,
  card,
  onChange,
  onVercel,
  vercelSettingsUrl,
}: {
  adminRoute: string;
  card: ConnectionCard;
  onChange: (card: ConnectionCard) => void;
  onVercel: boolean;
  vercelSettingsUrl: string | null;
}) {
  const [busy, setBusy] = useState(false);
  const [howOpen, setHowOpen] = useState(false);
  const broken = card.status !== "connected" && card.status !== "unknown";

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const checkAgain = () =>
    void run(async () => {
      const json = await postJson("/api/cms/connections/check", {
        id: card.id,
      });
      if (json.card) onChange(json.card as ConnectionCard);
    });

  const sendTestEmail = (url: string) =>
    void run(async () => {
      const json = await postJson(url);
      toast.success(
        typeof json.message === "string" ? json.message : "Test email sent.",
      );
    });

  const actionButton = (action: ConnectionAction) => {
    switch (action.type) {
      case "connect":
        return (
          <Button
            buttonStyle={broken ? "primary" : "secondary"}
            disabled={busy}
            margin={false}
            onClick={() =>
              void run(async () => {
                const json = await postJson("/api/modules/updates/connect", {
                  target: action.target,
                  returnTo: "/admin/connections",
                });
                if (typeof json.url === "string") {
                  window.location.assign(json.url);
                }
              })
            }
            size="small"
          >
            {card.status === "connected" ? "Reconnect" : "Connect"}
          </Button>
        );
      case "settings":
        return (
          <Button
            buttonStyle={broken ? "primary" : "secondary"}
            el="link"
            margin={false}
            size="small"
            url={adminHref(adminRoute, action.path)}
          >
            {card.status === "error" ? "Fix" : "Open Settings"}
          </Button>
        );
      case "install":
        return (
          <Button
            buttonStyle="secondary"
            el="link"
            margin={false}
            size="small"
            url={adminHref(adminRoute, "/collections/kit-modules")}
          >
            Install
          </Button>
        );
      case "env":
        return (
          <Button
            aria-expanded={howOpen}
            buttonStyle={broken ? "primary" : "secondary"}
            margin={false}
            onClick={() => setHowOpen((v) => !v)}
            size="small"
          >
            How to Connect
          </Button>
        );
      case "none":
        return null;
    }
  };

  const { action } = card;

  return (
    <li className="card kit-connection" id={card.id}>
      <div className="kit-connection__main">
        <div className="kit-connection__title">
          <h2>{card.name}</h2>
          <Pill pillStyle={STATUS_PILL_STYLE[card.status]} size="small">
            {STATUS_LABEL[card.status]}
          </Pill>
          {card.required ? (
            <Pill pillStyle="light" size="small">
              Required
            </Pill>
          ) : null}
        </div>
        <p>Used for: {card.uses}</p>
        {card.detail ? (
          <p className="kit-connection__detail">{card.detail}</p>
        ) : null}
        {card.connectedBy ? (
          <p className="kit-connection__detail">
            Connected by {card.connectedBy}
            {card.onBehalfOf ? ` for ${card.onBehalfOf}` : ""}.
          </p>
        ) : null}
        {action.type === "none" && card.status !== "connected" ? (
          <p className="kit-connection__detail">{action.text}</p>
        ) : null}
        {card.links.length > 0 || card.docs ? (
          <p className="kit-connection__links">
            {card.links.map((link) =>
              link.href.startsWith("/") ? (
                <a href={adminHref(adminRoute, link.href)} key={link.href}>
                  {link.label}
                </a>
              ) : (
                <a
                  href={link.href}
                  key={link.href}
                  rel="noreferrer"
                  target="_blank"
                >
                  {link.label}
                </a>
              ),
            )}
            {card.docs ? (
              <a href={card.docs} rel="noreferrer" target="_blank">
                Docs
              </a>
            ) : null}
          </p>
        ) : null}
        {action.type === "env" && howOpen ? (
          <div className="kit-connection__how">
            <p>
              Set{" "}
              {action.vars.length === 1
                ? "this environment variable"
                : "these environment variables"}
              :
            </p>
            <ul>
              {action.vars.map((name) => (
                <li key={name}>
                  <code>{name}</code>
                </li>
              ))}
            </ul>
            {onVercel || action.where === "vercel" ? (
              <p>
                On Vercel: Project → Settings → Environment Variables
                {vercelSettingsUrl ? (
                  <>
                    {" "}
                    (
                    <a
                      href={vercelSettingsUrl}
                      rel="noreferrer"
                      target="_blank"
                    >
                      open it
                    </a>
                    )
                  </>
                ) : null}
                . Redeploy after saving.
              </p>
            ) : null}
            {!onVercel ? (
              <p>
                Locally: add {action.vars.length === 1 ? "it" : "them"} to{" "}
                <code>.env</code> at the repository root and restart the dev
                server.
              </p>
            ) : null}
          </div>
        ) : null}
      </div>
      <div className="kit-connection__actions">
        {actionButton(action)}
        {card.testEmail && card.status === "connected" ? (
          <Button
            buttonStyle="secondary"
            disabled={busy}
            margin={false}
            onClick={() => card.testEmail && sendTestEmail(card.testEmail)}
            size="small"
          >
            Send Test Email
          </Button>
        ) : null}
        {card.category !== "available" ? (
          <Button
            buttonStyle="subtle"
            disabled={busy}
            margin={false}
            onClick={checkAgain}
            size="small"
          >
            {busy ? "Checking…" : "Check Again"}
          </Button>
        ) : null}
      </div>
    </li>
  );
}
