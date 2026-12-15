import type { GlobalConfig } from "payload";

import { inSection } from "@acme/mod-kit";

import { isAdmin } from "../access";

/**
 * This deployment's free site license on meetdream.com (docs/MODULES.md →
 * Site license). Written only by the server (lib/dream/site.ts, with
 * overrideAccess) — registered automatically after the first CMS seed and
 * reported daily. Admins see the key's prefix only: the full key is used by
 * the server (updates, paid modules) and never shown or sent to the browser
 * (rotate it from meetdream.com). Nobody edits it here.
 * The side panel shows the license's state and, when the registry sends
 * them, the site's kind, where its license comes from and a connections
 * summary (DreamSiteStatusField); **Register** / **Report Now**
 * in the document controls runs /api/cms/dream-site/register on demand.
 */
export const DreamSite: GlobalConfig = {
  slug: "dream-site",
  label: "Site License",
  admin: {
    ...inSection("system", 90),
    description:
      "Your free Dream Starter Kit site license from meetdream.com: kit " +
      "updates and free modules for life. Registered automatically after " +
      "setup on a public domain (never on localhost; set DREAM_TELEMETRY=off " +
      "to opt out). To use paid modules, put " +
      "your meetdream.com plan on this site at meetdream.com/a/modules.",
    components: {
      elements: {
        beforeDocumentControls: [
          "~/payload/components/DreamSiteRegister#DreamSiteRegister",
        ],
      },
    },
  },
  access: { read: isAdmin, update: () => false },
  fields: [
    {
      // Active / Not Registered, key prefix, last report (no data stored).
      name: "status",
      type: "ui",
      admin: {
        position: "sidebar",
        components: {
          Field:
            "~/payload/components/DreamSiteStatusField#DreamSiteStatusField",
        },
      },
    },
    {
      name: "domain",
      type: "text",
      admin: { readOnly: true, description: "Registered domain." },
    },
    {
      // Server-only (read with overrideAccess): never returned by the API or
      // shown in the admin.
      name: "licenseKey",
      type: "text",
      access: { read: () => false },
      admin: { hidden: true },
    },
    {
      name: "licenseKeyPrefix",
      type: "text",
      label: "License Key",
      admin: {
        readOnly: true,
        description:
          "The start of this site's key. The full key never leaves the " +
          "server; rotate it from meetdream.com.",
      },
    },
    {
      name: "registeredAt",
      label: "Registered At",
      type: "date",
      admin: { readOnly: true },
    },
    {
      name: "lastReportedAt",
      label: "Last Reported At",
      type: "date",
      admin: { readOnly: true },
    },
    {
      name: "lastError",
      type: "text",
      admin: { readOnly: true, description: "Last registry error, if any." },
    },
    // What the registry replies about the site (register and check-in),
    // shown in the side panel. All optional: an older registry sends none.
    {
      name: "siteKind",
      type: "text",
      admin: { hidden: true, description: "Production, staging, …" },
    },
    {
      name: "licenseSource",
      type: "text",
      admin: { hidden: true, description: "Where the license comes from." },
    },
    { name: "licenseUntil", type: "date", admin: { hidden: true } },
    {
      name: "productionDomain",
      type: "text",
      admin: {
        hidden: true,
        description: "For a staging site: its production site.",
      },
    },
    // Internal: the challenge nonce served at /.well-known/dream-site.json
    // while registering, and the throttle stamp.
    { name: "nonce", type: "text", admin: { hidden: true } },
    { name: "lastAttemptAt", type: "date", admin: { hidden: true } },
  ],
};
