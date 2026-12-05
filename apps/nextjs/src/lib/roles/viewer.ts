import { cache } from "react";

import type { Viewer } from "@acme/mod-kit/permissions";
import { loadViewer } from "@acme/mod-kit/permissions";

import type { createClient as CreateClient } from "~/lib/supabase/server";

type SessionClient = Awaited<ReturnType<typeof CreateClient>>;

/** The page's viewer, once per request (React cache). */
const cachedViewer = cache(async (): Promise<Viewer | null> => {
  const { createClient } = await import("~/lib/supabase/server");
  return loadViewer(await createClient());
});

/**
 * The signed-in person (Roles & Permissions, docs/ROLES.md). With a client
 * (a route's `ctx.supabase`), as that session; without one, the page's
 * cookie session, cached per request.
 */
export async function getViewer(
  supabase?: SessionClient | null,
): Promise<Viewer | null> {
  if (supabase) return loadViewer(supabase);
  return cachedViewer();
}
