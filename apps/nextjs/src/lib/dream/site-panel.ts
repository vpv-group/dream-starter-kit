import type { SiteRegistryDetails } from "./site-core";
import type { ConnectionsSummary } from "~/lib/admin/connections/types";
import { summaryLine } from "~/lib/admin/connections/types";

/**
 * System → Site License, side panel: what the registry says about this site
 * (its kind, where its license comes from and until when) and a one-line
 * connections summary. Pure and client-safe; the server field component
 * (DreamSiteStatusField) builds it and the panel renders its lines.
 *
 * Every detail is optional. With none of them (an older registry) the view
 * is empty and the panel looks as it did before.
 */

/** Payload `Pill` styles the kind badge uses. */
type KindPillStyle = "success" | "warning" | "light";

export interface SitePanelView {
  /** The kind badge, or null when the kind is missing or unknown. */
  kind: { label: string; pillStyle: KindPillStyle } | null;
  /** Text lines under the badge, in order. */
  lines: string[];
  /** The connections summary, linking to the Connections page. */
  connections: { text: string; href: string } | null;
}

const KINDS: Record<string, { label: string; pillStyle: KindPillStyle }> = {
  production: { label: "Production", pillStyle: "success" },
  staging: { label: "Staging", pillStyle: "warning" },
  development: { label: "Development", pillStyle: "light" },
};

/**
 * Known license sources, as the registry's reply names them
 * (packages/mod-kit/contracts/site-registry.json): `owner` is the owner's
 * own plan (`owner_plan` is an older spelling, kept as an alias), `assigned`
 * is another account's plan put on this site, and `free` is what a reply
 * with no source is stored as (registryDetailsFromReply).
 */
const SOURCES: Record<string, string> = {
  owner: "your plan",
  owner_plan: "your plan",
  assigned: "assigned from another account",
  free: "Free",
};
/** Any other source: a plan someone else provides for this site. */
const OTHER_SOURCE = "a provided plan";

const day = (iso: string) =>
  new Date(iso).toLocaleDateString("en-US", {
    dateStyle: "medium",
    timeZone: "UTC",
  });

/** Whether the registry has sent any detail about this site. */
export function hasRegistryDetails(details: SiteRegistryDetails): boolean {
  return [
    details.siteKind,
    details.licenseSource,
    details.licenseUntil,
    details.productionDomain,
  ].some(Boolean);
}

/** The registry details stored on the `dream-site` global's data. */
export function registryDetailsOf(
  data: Record<string, unknown> | null | undefined,
): SiteRegistryDetails {
  const text = (v: unknown) => (typeof v === "string" && v ? v : null);
  return {
    siteKind: text(data?.siteKind),
    licenseSource: text(data?.licenseSource),
    licenseUntil: text(data?.licenseUntil),
    productionDomain: text(data?.productionDomain),
  };
}

/**
 * The panel's extra lines. The connections summary shows only alongside
 * registry details, so a site whose registry sends none sees no change.
 */
export function sitePanelView(
  details: SiteRegistryDetails,
  connections: ConnectionsSummary | null,
  connectionsHref: string,
): SitePanelView {
  if (!hasRegistryDetails(details)) {
    return { kind: null, lines: [], connections: null };
  }
  const lines: string[] = [];
  const kind = details.siteKind ? (KINDS[details.siteKind] ?? null) : null;
  if (details.siteKind === "staging" && details.productionDomain) {
    lines.push(`Staging site for ${details.productionDomain}`);
  }
  const source = details.licenseSource;
  const until =
    details.licenseUntil &&
    source !== "free" &&
    Number.isFinite(Date.parse(details.licenseUntil))
      ? ` until ${day(details.licenseUntil)}`
      : "";
  if (source) {
    lines.push(`License: ${SOURCES[source] ?? OTHER_SOURCE}${until}`);
  } else if (until) {
    lines.push(`License${until}`);
  }
  return {
    kind,
    lines,
    connections:
      connections && connections.total > 0
        ? { text: summaryLine(connections), href: connectionsHref }
        : null,
  };
}
