import { redirect } from "next/navigation";

import { needsWorkspaceGate, nextSignupStep } from "@acme/app";

import type { SidebarWorkspaces } from "~/components/app-sidebar";
import type { GettingStarted } from "~/components/workspaces/home-getting-started";
import { AppBannerSlot } from "~/components/app-shell-slots";
import { AppSidebar } from "~/components/app-sidebar";
import { BrandingProvider } from "~/components/branding-provider";
import { GlassTabBar } from "~/components/glass-tab-bar";
import { AppModWidgetsProvider } from "~/components/mod-widgets-provider";
import { ReloadOnBfcacheRestore } from "~/components/reload-on-bfcache-restore";
import { SiteHeader } from "~/components/site-header";
import { SidebarInset, SidebarProvider } from "~/components/ui/sidebar";
import { HomeGettingStarted } from "~/components/workspaces/home-getting-started";
import { MemberPreviewBanner } from "~/components/workspaces/member-preview-banner";
import { WorkspaceViewClientProvider } from "~/components/workspaces/workspace-view-provider";
import { disabledModuleSlugs } from "~/lib/mod/enabled";
import { getNavGroupLabel, getWebNavItems } from "~/lib/mod/nav";
import { flattenNav } from "~/lib/mod/nav-tree";
import { getWebTabMenu } from "~/lib/mod/web-tab-menu";
import { deniedWidgetSlugs } from "~/lib/mod/widgets";
import { getAuthSettings, getBranding } from "~/lib/payload";
import { createClient } from "~/lib/supabase/server";
import { buildChecklist } from "~/lib/workspaces/checklist";
import { getWorkspaceContext, getWorkspaceView } from "~/lib/workspaces/server";

/**
 * Server-side guard for the authenticated area (belt-and-suspenders with
 * middleware). Anything under (app) requires a session.
 *
 * Also provides the shared shadcn `dashboard-01` shell — sidebar + header — so
 * every signed-in page (dashboard, chat, reminders, notifications, profile)
 * renders inside one consistent chrome. Pages return only their content.
 */
export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/sign-in");

  const [
    branding,
    navItems,
    tabMenu,
    disabledSlugs,
    profile,
    deniedSlugs,
    navGroupLabel,
  ] = await Promise.all([
    getBranding(),
    // CMS-driven menu (nav-items collection) — staff edits in /admin show up
    // without a redeploy; degrades to the generated defaults if the CMS is down.
    getWebNavItems(),
    // Phone/tablet bottom tab bar: the SAME menu as the native app's tab bar
    // (/admin → Navigation → "iOS and Android App"), filtered per user.
    getWebTabMenu(),
    disabledModuleSlugs(),
    // Staff/admin flag gates the header's CMS settings shortcut (RLS read-own).
    supabase
      .from("profiles")
      .select(
        "is_staff, is_anonymous, first_name, last_name, signup_completed_at, phone_verified_at, phone_skipped_at",
      )
      .eq("id", user.id)
      .single(),
    // Dashboard widgets of modules whose access check denies this person.
    deniedWidgetSlugs(),
    // The sidebar's bottom group: "Staff", or "Partner" for partners.
    getNavGroupLabel(),
  ]);
  // Sign-up not finished (closed halfway, or a sign-in that skipped
  // /welcome): resume at the step they left.
  const settings = await getAuthSettings();
  if (nextSignupStep(profile.data, settings)) redirect("/welcome");
  const isStaff = profile.data?.is_staff ?? false;
  // The header title and the tab bar's active state match the current path
  // against every link, submenu entries included.
  const flatNav = flattenNav(navItems);

  // Teams/Both (docs/WORKSPACES.md): workspace switcher, getting-started
  // checklist on /a, and — in Teams mode — no app without a workspace.
  // Consumer mode skips all of it and renders exactly as before, except that
  // staff always get the switcher (to find, create and view client
  // workspaces).
  let sidebarWorkspaces: SidebarWorkspaces | undefined;
  let gettingStarted: GettingStarted | null = null;
  const workspaceMode = settings.accountModel !== "consumer";

  // Workspace scope (docs/WORKSPACES.md → The current workspace): staff pick
  // any workspace in the sidebar switcher; members see their active one.
  // Modules read it with useCurrentWorkspace() — UI scoping only, RLS decides.
  const view =
    isStaff || workspaceMode
      ? await getWorkspaceView(isStaff)
      : {
          orgId: null,
          name: null,
          slug: null,
          logoUrl: null,
          isStaffView: false,
          previewAsMember: false,
        };

  if ((workspaceMode || isStaff) && !user.is_anonymous) {
    const ctx = await getWorkspaceContext();
    if (ctx) {
      if (
        workspaceMode &&
        needsWorkspaceGate({
          accountModel: settings.accountModel,
          isStaff,
          isAnonymous: false,
          membershipCount: ctx.workspaces.length,
        })
      ) {
        // /welcome decides (docs/WORKSPACES.md → Routing): it accepts
        // invites, joins a workspace that auto-joins their company domain or
        // makes one when the founder chose that, and otherwise sends them to
        // "You've been invited" / Name your workspace. It also covers
        // sessions that started elsewhere (another site sharing the cookie).
        redirect("/welcome");
      }
      sidebarWorkspaces = {
        workspaces: ctx.workspaces.map((w) => ({
          id: w.id,
          name: w.name,
          logoUrl: w.logoUrl,
          role: w.role,
        })),
        activeId: ctx.active?.id ?? null,
        email: ctx.profile.email,
        workspaceLabel: settings.workspaceLabel,
        pendingInvites: ctx.pendingInvites,
        isStaff,
        staffViewLogoUrl: view.logoUrl,
      };
      if (ctx.active && workspaceMode) {
        gettingStarted = {
          workspaceName: ctx.active.name,
          items: buildChecklist(settings, ctx.active),
        };
      }
    }
  }

  return (
    <BrandingProvider value={branding}>
      {/* After logout, Back must not restore this entitled shell from bfcache
          without a server re-check (shared-machine leak). */}
      <ReloadOnBfcacheRestore />
      {/* The current workspace (staff view or the member's active one)
          wraps the whole shell: the sidebar switcher sets it, modules read
          it (useCurrentWorkspace). */}
      <WorkspaceViewClientProvider
        value={{
          orgId: view.orgId,
          name: view.name,
          isStaffView: view.isStaffView,
          previewAsMember: view.previewAsMember,
        }}
      >
        <SidebarProvider
          style={
            {
              "--sidebar-width": "calc(var(--spacing) * 72)",
              "--header-height": "calc(var(--spacing) * 12)",
            } as React.CSSProperties
          }
        >
          {/* Providers wrap the sidebar and header so module slots
              (app.sidebar, app.header, app.banner) see the same
              enabled-module set as the page. */}
          <AppModWidgetsProvider
            disabledSlugs={disabledSlugs}
            deniedSlugs={deniedSlugs}
            viewerIsStaff={isStaff && !view.previewAsMember}
          >
            <AppSidebar
              variant="inset"
              navItems={navItems}
              workspaces={sidebarWorkspaces}
              groupLabel={navGroupLabel}
            />
            {/* --app-bottom-inset: room the bottom tab bar takes below `lg`
              (62px bar + its bottom offset + a 12px gap); 0 on desktop.
              Full-height screens (chat) subtract it. */}
            <SidebarInset className="[--app-bottom-inset:calc(62px_+_max(20px,env(safe-area-inset-bottom))_+_12px)] lg:[--app-bottom-inset:0px]">
              <MemberPreviewBanner />
              {/* A module's status banner (the `app.banner` slot); nothing
                  when no module fills it. */}
              <AppBannerSlot />
              <SiteHeader isStaff={isStaff} navItems={flatNav} />
              {gettingStarted ? (
                <HomeGettingStarted data={gettingStarted} />
              ) : null}
              {children}
              <div aria-hidden className="h-(--app-bottom-inset) shrink-0" />
            </SidebarInset>
            <GlassTabBar
              tabs={tabMenu.tabs}
              all={tabMenu.all}
              routes={flatNav}
            />
          </AppModWidgetsProvider>
        </SidebarProvider>
      </WorkspaceViewClientProvider>
    </BrandingProvider>
  );
}
