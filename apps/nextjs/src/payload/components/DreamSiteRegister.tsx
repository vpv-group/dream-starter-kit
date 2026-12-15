"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button, Pill, toast, useAuth, useFormFields } from "@payloadcms/ui";

import type { SitePanelView } from "~/lib/dream/site-panel";

import "./settings/settings.css";

function useLicense() {
  const prefix = useFormFields(([f]) => f.licenseKeyPrefix?.value);
  const domain = useFormFields(([f]) => f.domain?.value);
  const lastReportedAt = useFormFields(([f]) => f.lastReportedAt?.value);
  const lastError = useFormFields(([f]) => f.lastError?.value);
  const text = (v: unknown) => (typeof v === "string" && v ? v : null);
  return {
    prefix: text(prefix),
    domain: text(domain),
    lastReportedAt: text(lastReportedAt),
    lastError: text(lastError),
  };
}

const when = (iso: string) =>
  new Date(iso).toLocaleString("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  });

/**
 * System → Site License, side panel (PLAN §11.22): Active / Not Registered,
 * the key's prefix, the last report and the last error. `details` (built on
 * the server by DreamSiteStatusField) adds what the registry said: the
 * site's kind, its license source and a connections summary. Without it,
 * or when it's empty, the card is unchanged.
 */
export function DreamSiteStatus({ details }: { details?: SitePanelView }) {
  const { prefix, domain, lastReportedAt, lastError } = useLicense();
  const extra = prefix ? details : undefined;
  return (
    <div className="kit-license">
      <div className="kit-license__head">
        <span className="kit-license__label">License</span>
        <Pill pillStyle={prefix ? "success" : "warning"} size="small">
          {prefix ? "Active" : "Not Registered"}
        </Pill>
      </div>
      {prefix ? (
        <>
          <p>
            Key <code>{prefix}…</code>
            {domain ? ` for ${domain}` : ""}
          </p>
          <p>
            {lastReportedAt
              ? `Last report ${when(lastReportedAt)}`
              : "Not reported yet"}
          </p>
          {extra?.kind ? (
            <div className="kit-license__kind" data-testid="site-kind">
              <Pill pillStyle={extra.kind.pillStyle} size="small">
                {extra.kind.label}
              </Pill>
            </div>
          ) : null}
          {extra?.lines.map((line) => (
            <p key={line} data-testid="site-detail">
              {line}
            </p>
          ))}
          {extra?.connections ? (
            <p data-testid="site-connections">
              <Link href={extra.connections.href}>
                {extra.connections.text}
              </Link>
            </p>
          ) : null}
        </>
      ) : (
        <p>Register to get kit updates and free modules.</p>
      )}
      {lastError ? <p className="kit-license__error">{lastError}</p> : null}
    </div>
  );
}

/**
 * Document controls: **Register** while there's no key, then **Report
 * Now**. Both run the same admin-only registration (it reports when the
 * site is already registered); the full key never reaches the browser.
 */
export function DreamSiteRegister() {
  const { user } = useAuth<{ roles?: string[] | null }>();
  const { prefix } = useLicense();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  if (!(user?.roles ?? []).includes("admin")) return null;

  const run = async () => {
    setBusy(true);
    try {
      const res = await fetch("/api/cms/dream-site/register", {
        method: "POST",
        credentials: "include",
      });
      const data = (await res.json().catch(() => ({}))) as {
        status?: string;
        error?: string;
      };
      if (res.ok && data.status === "registered") {
        toast.success("Registered. This site has a license key.");
      } else if (res.ok && data.status === "reported") {
        toast.success("Reported to meetdream.com.");
      } else {
        toast.error(data.error ?? `Failed (HTTP ${res.status}).`);
      }
      router.refresh();
    } catch {
      toast.error("Failed. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Button
      buttonStyle={prefix ? "secondary" : "primary"}
      disabled={busy}
      margin={false}
      onClick={() => void run()}
      size="medium"
    >
      {busy ? "Working…" : prefix ? "Report Now" : "Register"}
    </Button>
  );
}
