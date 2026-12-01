import { notFound, redirect } from "next/navigation";

import { WorkspaceSettings } from "~/components/workspaces/workspace-settings";
import { createClient } from "~/lib/supabase/server";
import { getWorkspaceContext, getWorkspaceView } from "~/lib/workspaces/server";

export const metadata = { title: "Workspace settings" };

/**
 * Settings → Members for the active workspace (Teams / Both only).
 *
 * Staff looking at a workspace they don't belong to (the staff workspace
 * view) get the same screen in staff mode, in any account model: invite
 * people with any role and change roles after they join
 * (docs/WORKSPACES.md → Staff-managed workspaces).
 */
export default async function WorkspaceSettingsPage() {
  const ctx = await getWorkspaceContext();
  if (!ctx) redirect("/sign-in");

  const common = {
    workspaceLabel: ctx.settings.workspaceLabel,
    urlPrefix: ctx.settings.workspaceUrlPrefix ?? "",
    allowInviteLinks: ctx.settings.allowInviteLinks,
    inviteExpiryDays: ctx.settings.inviteExpiryDays,
  };

  if (ctx.profile.isStaff) {
    const view = await getWorkspaceView(true);
    const isMember = ctx.workspaces.some((w) => w.id === view.orgId);
    if (view.orgId && !isMember) {
      return (
        <WorkspaceSettings
          {...common}
          orgId={view.orgId}
          workspaceName={view.name ?? ""}
          workspaceSlug={view.slug ?? ""}
          myRole="member"
          asStaff
          joinLink={{ enabled: false, exists: false, allowedDomains: [] }}
        />
      );
    }
  }

  if (!ctx.workspaceMode) notFound();
  const active = ctx.active;
  if (!active) redirect("/onboarding/workspace");

  const supabase = await createClient();
  const { data: org } = await supabase
    .from("organizations")
    .select("join_link_enabled, join_token_hash, allowed_domains, auto_join")
    .eq("id", active.id)
    .single();

  return (
    <WorkspaceSettings
      {...common}
      orgId={active.id}
      workspaceName={active.name}
      workspaceSlug={active.slug}
      myRole={active.role}
      joinLink={{
        enabled: org?.join_link_enabled ?? false,
        exists: Boolean(org?.join_token_hash),
        allowedDomains: org?.allowed_domains ?? [],
        autoJoin: org?.auto_join ?? false,
      }}
    />
  );
}
