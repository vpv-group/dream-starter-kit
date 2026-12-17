import type { AdminViewServerProps } from "payload";
import { notFound } from "next/navigation";
import { CopyToClipboard, Pill } from "@payloadcms/ui";

import type { Connection } from "~/lib/admin/ai-agents";
import { env } from "~/env";
import {
  listConnections,
  mcpStatus,
  nameOr,
  peoplePerClient,
} from "~/lib/admin/ai-agents";
import { isAdminUser } from "~/lib/admin/provider-utils";
import { timeAgo } from "~/lib/admin/relative-time";
import { getMcpStoreClient, isMcpEnabled } from "~/lib/mcp/config";
import { getSiteUrl } from "~/lib/site-url";
import { modMcp } from "~/mod/registry.server.generated";
import { SettingsShell } from "../settings/SettingsShell";
import { RevokeConnection } from "./RevokeConnection";

import "./ai-agents.css";

const STATUS = {
  enabled: { label: "Enabled", pill: "success" },
  disabled: { label: "Disabled", pill: "warning" },
  unavailable: { label: "Unavailable", pill: "error" },
} as const;

/**
 * /admin/ai-agents — Channels → AI Agents (PLAN §11.25): whether the site's
 * MCP server is on, its address to paste into an MCP client, and the
 * clients staff have connected (read only or read and change), each with
 * Revoke (for that person, or for everyone who connected the client). Admins
 * only. The server is on by default (its signing secret is
 * `MCP_JWT_SECRET` or one provisioned in Vault); `MCP_ENABLED=off` turns it
 * off, and it shows Unavailable when that secret can't be read
 * (docs/MCP.md).
 */
export async function AiAgentsView(view: AdminViewServerProps) {
  const { req } = view.initPageResult;
  if (!isAdminUser(req.user)) notFound();
  // Switched on but without a readable signing secret, /mcp answers 404.
  const status = mcpStatus(env, await isMcpEnabled().catch(() => false));

  const url = new URL("/mcp", getSiteUrl()).href;
  // Modules whose tools act as the caller need the project's JWT secret;
  // without it those tools are quietly left out, so say so here.
  const needsJwt = env.SUPABASE_JWT_SECRET
    ? []
    : Object.entries(modMcp)
        .filter(([, ext]) => (ext.tools ?? []).some((t) => t.asCaller))
        .map(([slug]) => slug);
  let connections: Connection[] = [];
  let loadError = false;
  try {
    connections = await listConnections(getMcpStoreClient());
  } catch (e) {
    loadError = true;
    req.payload.logger.error(
      `[ai-agents] ${e instanceof Error ? e.message : String(e)}`,
    );
  }

  // Who signed each client in: their CMS user, by Supabase id.
  const ids = [...new Set(connections.map((c) => c.supabaseUserId))];
  const people = new Map<string, string>();
  if (ids.length > 0) {
    const { docs } = await req.payload.find({
      collection: "users",
      where: { supabaseUserId: { in: ids } },
      depth: 0,
      limit: ids.length,
      pagination: false,
      req,
      overrideAccess: false,
    });
    for (const doc of docs) {
      const name = nameOr(
        (doc as { displayName?: string | null }).displayName,
        nameOr(doc.email, "a former user"),
      );
      if (doc.supabaseUserId) people.set(doc.supabaseUserId, name);
    }
  }
  const now = new Date();
  // A client more than one person connected can be revoked for everyone.
  const perClient = peoplePerClient(connections);

  return (
    <SettingsShell
      crumbs={[{ label: "AI Agents" }]}
      description="Connect Claude, ChatGPT, Cursor or another MCP client to manage content and push notifications in plain language. You approve each client when it connects, read only or read and change; it can never do more than your role allows."
      title="AI Agents"
      titleAside={
        <Pill pillStyle={STATUS[status].pill} size="small">
          {STATUS[status].label}
        </Pill>
      }
      view={view}
    >
      <section className="card kit-ai-agents__url">
        <h2>Server Address</h2>
        <p>Add this as a custom connector or MCP server in your client.</p>
        <div className="kit-ai-agents__copy">
          <code>{url}</code>
          <CopyToClipboard value={url} />
        </div>
        {status === "disabled" ? (
          <p className="kit-ai-agents__note">
            The server is turned off (<code>MCP_ENABLED=off</code>), so clients
            can't connect until it is turned back on.
          </p>
        ) : null}
        {status === "unavailable" ? (
          <p className="kit-ai-agents__note">
            The server can&apos;t start because its signing secret couldn&apos;t
            be read, so clients can&apos;t connect. It tries again on the next
            request; if this stays, check that the database is reachable and its
            migrations have run.
          </p>
        ) : null}
        {needsJwt.length > 0 ? (
          <p className="kit-ai-agents__note">
            Tools from {needsJwt.join(", ")} aren&apos;t offered yet: they act
            as the signed-in person, which needs the project&apos;s JWT secret.
            Set <code>SUPABASE_JWT_SECRET</code> in the server env (Supabase →
            Project Settings → JWT Keys) and redeploy.
          </p>
        ) : null}
      </section>

      <section className="kit-ai-agents__clients">
        <h2>Connected Clients</h2>
        {loadError ? (
          <p className="kit-settings__empty">
            Connected clients couldn't be loaded. Try again in a moment.
          </p>
        ) : connections.length === 0 ? (
          <p className="kit-settings__empty">
            No clients are connected yet. Paste the address above into one to
            start.
          </p>
        ) : (
          <div className="table">
            <table>
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Connected By</th>
                  <th>Access</th>
                  <th>Last Used</th>
                  <th>
                    <span className="kit-ai-agents__sr">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {connections.map((c) => {
                  const who = people.get(c.supabaseUserId) ?? "a former user";
                  return (
                    <tr key={`${c.clientId}:${c.supabaseUserId}`}>
                      <td>{c.clientName}</td>
                      <td>{who}</td>
                      <td>
                        {c.access === "read" ? "Read only" : "Read and change"}
                      </td>
                      <td title={new Date(c.lastUsedAt).toLocaleString()}>
                        {timeAgo(new Date(c.lastUsedAt), now)}
                      </td>
                      <td className="kit-ai-agents__action">
                        <RevokeConnection
                          clientId={c.clientId}
                          clientName={c.clientName}
                          others={(perClient.get(c.clientId) ?? 1) - 1}
                          supabaseUserId={c.supabaseUserId}
                          who={who}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </SettingsShell>
  );
}
