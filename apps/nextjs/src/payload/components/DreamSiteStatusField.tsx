import type { UIFieldServerProps } from "payload";

import type { ConnectionsSummary } from "~/lib/admin/connections/types";
import {
  getConnectionCards,
  latestConnectionCards,
} from "~/lib/admin/connections/run";
import { summarize } from "~/lib/admin/connections/types";
import {
  hasRegistryDetails,
  registryDetailsOf,
  sitePanelView,
} from "~/lib/dream/site-panel";
import { DreamSiteStatus } from "./DreamSiteRegister";

/** Longest the panel waits for a fresh connections run (none cached yet). */
const CONNECTIONS_WAIT_MS = 4_000;

async function connectionsSummary(
  req: UIFieldServerProps["req"],
): Promise<ConnectionsSummary | null> {
  try {
    const cached = latestConnectionCards(req);
    const cards =
      cached ??
      (await Promise.race([
        getConnectionCards(req),
        new Promise<null>((resolve) =>
          setTimeout(() => resolve(null), CONNECTIONS_WAIT_MS),
        ),
      ]));
    return cards ? summarize(cards) : null;
  } catch {
    return null;
  }
}

/**
 * System → Site License, side panel (server part): reads what the registry
 * said about the site from the global's data and, only when it said
 * anything, the connections summary (the last run Home's alerts keep, else
 * a run now, bounded). The card itself is the client `DreamSiteStatus`.
 */
export async function DreamSiteStatusField({ data, req }: UIFieldServerProps) {
  const details = registryDetailsOf(data);
  const connections = hasRegistryDetails(details)
    ? await connectionsSummary(req)
    : null;
  const adminRoute = req.payload.config.routes.admin.replace(/\/$/, "");
  const view = sitePanelView(details, connections, `${adminRoute}/connections`);
  return <DreamSiteStatus details={view} />;
}
