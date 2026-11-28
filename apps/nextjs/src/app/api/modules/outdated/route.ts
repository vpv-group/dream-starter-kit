import { requireAdmin } from "~/lib/mod/admin-ops";
import { loadOutdated } from "~/lib/mod/outdated";
import { updateOps } from "~/lib/mod/outdated-core";

/**
 * The "Updates available" banner at the top of /admin
 * (payload/components/updates/UpdatesAlert.tsx): is the kit or any installed
 * module behind its newest release, is an update PR already open for it, and
 * which module-ops dispatches "Update all" should send (lib/mod/outdated.ts
 * loads it, outdated-core.ts decides). The buttons POST /api/modules/ops,
 * like the Modules screen. Staff-gated; every outside call fails soft to
 * "unknown".
 */
export async function GET() {
  const gate = await requireAdmin();
  if (!gate.ok) return gate.res;

  const state = await loadOutdated();
  return Response.json({
    ...state,
    ops: state.githubConnected ? updateOps(state) : [],
  });
}
