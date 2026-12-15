import { execFileSync } from "node:child_process";

import { localAdminDbUrl } from "./stack";

/**
 * Give the local site a license key (or take it away) for the Updates E2E.
 * A localhost deployment never registers with meetdream.com, so the spec
 * writes the key straight into the CMS global's table, the same row the
 * server reads (lib/dream/site.ts), as local Supabase's superuser (the cms
 * schema belongs to the payload_cms role). Local Postgres only: this
 * checkout's, from .env's SUPABASE_DB_URL (helpers/stack.ts).
 */

export function setSiteKey(key: string | null): void {
  const value = key === null ? "null" : `'${key.replace(/'/g, "''")}'`;
  const prefix = key === null ? "null" : `'${key.slice(0, 12)}'`;
  const sql = `
    insert into cms.dream_site (license_key, license_key_prefix)
    select ${value}, ${prefix}
    where not exists (select 1 from cms.dream_site);
    update cms.dream_site set license_key = ${value}, license_key_prefix = ${prefix};`;
  execFileSync(
    "psql",
    [localAdminDbUrl(), "-v", "ON_ERROR_STOP=1", "-q", "-c", sql],
    {
      stdio: "pipe",
    },
  );
}

/** What the registry said about the site, as register/check-in store it. */
export interface SiteDetails {
  siteKind?: string | null;
  licenseSource?: string | null;
  licenseUntil?: string | null;
  productionDomain?: string | null;
}

/**
 * Write the registry's details onto the local site's row (see setSiteKey:
 * localhost never registers, so the spec stores what register and the
 * check-in would). `null` clears them all.
 */
export function setSiteDetails(details: SiteDetails | null): void {
  const lit = (v: string | null | undefined) =>
    v ? `'${v.replace(/'/g, "''")}'` : "null";
  const d = details ?? {};
  const sql = `
    update cms.dream_site set
      site_kind = ${lit(d.siteKind)},
      license_source = ${lit(d.licenseSource)},
      license_until = ${lit(d.licenseUntil)},
      production_domain = ${lit(d.productionDomain)};`;
  execFileSync(
    "psql",
    [localAdminDbUrl(), "-v", "ON_ERROR_STOP=1", "-q", "-c", sql],
    { stdio: "pipe" },
  );
}
