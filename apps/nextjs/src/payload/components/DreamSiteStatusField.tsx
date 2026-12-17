import type { UIFieldServerProps } from "payload";

import type { ConnectionsSummary } from "~/lib/admin/connections/types";
import { latestConnectionCards } from "~/lib/admin/connections/run";
import { summarize } from "~/lib/admin/connections/types";
import {
  hasRegistryDetails,
  registryDetailsOf,
  sitePanelView,
} from "~/lib/dream/site-panel";
import { DreamSiteStatus } from "./DreamSiteRegister";

/** Longest the panel waits for a connections run (none recent enough yet). */
const CONNECTIONS_WAIT_MS = 4_000;

async function connectionsSummary(
  req: UIFieldServerProps["req"],
): Promise<ConnectionsSummary | null> {
  try {
    const cards = await latestConnectionCards(req, CONNECTIONS_WAIT_MS);
    return cards ? summarize(cards) : null;
  } catch {
    return null;
  }
}

/**
 * System → Site License, side panel (server part): reads what the registry
 * said about the site from the global's data and, only when it said
 * anything, the connections summary (the last run Home's alerts keep, else
 * a run now, waited for at most 4 seconds). The card itself is the client `DreamSiteStatus`.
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
