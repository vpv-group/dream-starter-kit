import { requireAdmin, siteRepo } from "~/lib/mod/admin-ops";
import { loadOutdated } from "~/lib/mod/outdated";
import { updateOps } from "~/lib/mod/outdated-core";
import {
  aiKeyStatus,
  autoFinishOn,
  prProgress,
} from "~/lib/mod/update-progress";

/**
 * The Updates widget on Home and the "Updates available" bar at the top of
 * /admin (payload/components/updates/): is the kit or any installed module
 * behind its newest release, which update PRs are open and how far each
 * has got (checks, Claude finishing it, a question for the owner), and which
 * module-ops dispatches "Update all" should send (lib/mod/outdated.ts loads
 * it, outdated-core.ts decides). The buttons POST /api/modules/ops, like the
 * Modules screen. Staff-gated; every outside call fails soft to "unknown".
 */
export async function GET() {
  const gate = await requireAdmin();
  if (!gate.ok) return gate.res;

  const { prs, settings, ...state } = await loadOutdated();
  const key = state.githubConnected ? await aiKeyStatus() : "unknown";
  const autoMerge = settings?.autoMerge ?? true;
  const autoFinish = autoFinishOn(settings?.autoFinish ?? null, key);
  const progress = state.githubConnected
    ? await prProgress(prs, await siteRepo(), { autoMerge, autoFinish })
    : [];
  return Response.json({
    ...state,
    ops: state.githubConnected ? updateOps(state) : [],
    progress,
    autoFinish,
    aiKey: key,
  });
}
