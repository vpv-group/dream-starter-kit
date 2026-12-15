import type { AdminViewServerProps } from "payload";
import { notFound } from "next/navigation";

import { env } from "~/env";
import { getConnectionCards } from "~/lib/admin/connections/run";
import { isAdminUser } from "~/lib/admin/provider-utils";
import { publicDomain, siteEnvironment } from "~/lib/dream/site-core";
import { getSiteUrl } from "~/lib/site-url";
import { ConnectionsClient } from "./ConnectionsClient";
import { SettingsShell } from "./SettingsShell";

/** Query params the connect flows return with (Updates, Supabase, Vercel). */
const CALLBACK_PARAMS = ["github", "supabase", "vercel", "hosting"];

/**
 * /admin/connections (docs/CONNECTIONS.md, PLAN §11.23): every connection
 * the site can have, from the catalog in `lib/admin/connections` — its
 * status, what uses it, who connected it and the one action that fixes it.
 * Statuses never include a secret value. Admins only.
 */
export async function ConnectionsView(view: AdminViewServerProps) {
  const { req } = view.initPageResult;
  if (!isAdminUser(req.user)) notFound();

  const params = view.searchParams ?? {};
  const fresh = CALLBACK_PARAMS.some((p) => params[p] !== undefined);
  const cards = await getConnectionCards(req, { fresh });
  const environment = siteEnvironment({
    siteKind: env.DREAM_SITE_KIND ?? null,
    vercelEnv: env.VERCEL_ENV ?? null,
    domain: publicDomain(getSiteUrl()),
  });

  return (
    <SettingsShell
      crumbs={[
        { label: "All Settings", path: "/settings" },
        { label: "Connections" },
      ]}
      description="Every service this site connects to: whether it's connected, what uses it, and how to fix it."
      title="Connections"
      view={view}
    >
      <ConnectionsClient
        adminRoute={req.payload.config.routes.admin}
        cards={cards}
        environment={environment}
        onVercel={Boolean(env.VERCEL_ENV)}
        vercelSettingsUrl={vercelSettingsUrl()}
      />
    </SettingsShell>
  );
}

/**
 * The project's Environment Variables page on Vercel, when the deployment
 * says which project it is. The repository owner and name usually match the
 * Vercel team and project; when they don't, the dashboard is one click away.
 */
function vercelSettingsUrl(): string | null {
  const owner = env.VERCEL_GIT_REPO_OWNER;
  const project = env.VERCEL_GIT_REPO_SLUG;
  if (!owner || !project) return null;
  return `https://vercel.com/${encodeURIComponent(owner)}/${encodeURIComponent(project)}/settings/environment-variables`;
}
