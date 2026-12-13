"use client";

import * as React from "react";
import { usePathname } from "next/navigation";
import { MessageSquare } from "lucide-react";

import { useSession } from "@acme/api";
import { useWorkspaceView } from "@acme/app";
import { ModSlot } from "@acme/mod-kit/react";

import type { NavMainItem } from "~/components/nav-main";
import type { SwitcherWorkspace } from "~/components/workspaces/workspace-switcher";
import type { NavMenuItem } from "~/lib/mod/nav-types";
import { useBranding } from "~/components/branding-provider";
import { resolveNavIcon } from "~/components/nav-icons";
import { NavMain } from "~/components/nav-main";
import { NavUser } from "~/components/nav-user";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "~/components/ui/sidebar";
import { WorkspaceSwitcher } from "~/components/workspaces/workspace-switcher";
import { activeNavHref } from "~/lib/mod/nav-tree";

/**
 * Last sidebar row, directly above the user menu. Hidden until the feedback
 * module renders its trigger (Quick Feedback is on). Staff see it as the last
 * row of the Staff group; members see the same row with no Staff label.
 */
function QuickFeedbackRow() {
  return (
    <SidebarMenuItem className="hidden has-[[data-quick-feedback]]:list-item">
      <ModSlot
        name="app.sidebar"
        renderTrigger={({
          open,
          onOpen,
          label,
        }: {
          open: boolean;
          onOpen: () => void;
          label: string;
        }) => (
          <SidebarMenuButton
            tooltip={label}
            aria-haspopup="dialog"
            aria-expanded={open}
            data-quick-feedback=""
            onClick={onOpen}
          >
            <MessageSquare />
            <span>{label}</span>
          </SidebarMenuButton>
        )}
      />
    </SidebarMenuItem>
  );
}

/**
 * Teams/Both mode, and staff in any mode: the workspace switcher replaces
 * the brand header (docs/WORKSPACES.md → The workspace switcher).
 */
export interface SidebarWorkspaces {
  workspaces: SwitcherWorkspace[];
  activeId: string | null;
  email: string;
  workspaceLabel: string;
  pendingInvites?: { invitationId: string; orgName: string }[];
  /** Staff: find, create and view client workspaces. */
  isStaff?: boolean;
  /** Logo of the workspace staff are viewing. */
  staffViewLogoUrl?: string | null;
}

export function AppSidebar({
  navItems,
  workspaces,
  groupLabel = "Staff",
  ...props
}: React.ComponentProps<typeof Sidebar> & {
  navItems: NavMenuItem[];
  /** The bottom group's label: "Staff", or "Partner" for partners. */
  groupLabel?: string;
  /** Omitted in consumer mode for non-staff, which renders exactly as before. */
  workspaces?: SidebarWorkspaces;
}) {
  const { user } = useSession();
  const view = useWorkspaceView();
  // "{Workspace} settings" (user menu) when a workspace is current: staff's
  // picked one, or the member's active one.
  const settingsLabel =
    workspaces && (workspaces.isStaff ? view.orgId : workspaces.activeId)
      ? workspaces.workspaceLabel
      : undefined;
  const branding = useBranding();
  const pathname = usePathname();
  // The menu is CMS-driven (nav-items collection, staff-edited in /admin) and
  // resolved server-side by the (app) layout; icon names map through the
  // core + generated icon registry with a default fallback.
  const toNavMain = (item: NavMenuItem): NavMainItem => ({
    key: item.key,
    title: item.label,
    url: item.href,
    icon: resolveNavIcon(item.icon),
    items: item.items?.map((sub) => ({
      key: sub.key,
      title: sub.label,
      url: sub.href,
    })),
  });
  // Staff and partner entries sit in their own group at the bottom, just
  // above the user menu; everything else keeps its CMS order at the top.
  const navMain = navItems.filter((i) => !i.staffOnly).map(toNavMain);
  const navStaff = navItems.filter((i) => i.staffOnly).map(toNavMain);
  // One active entry across both groups, submenu items included, so a staff
  // page under a member page's path (/a/client-portal/staff) marks only itself.
  const activeUrl = activeNavHref(
    [...navMain, ...navStaff].flatMap((i) => [
      i.url,
      ...(i.items ?? []).map((s) => s.url),
    ]),
    pathname,
  );
  const sidebarUser = {
    name:
      (user?.user_metadata?.display_name as string | undefined) ??
      user?.email ??
      "User",
    email: user?.email ?? "",
    avatar: (user?.user_metadata?.avatar_url as string | undefined) ?? "",
  };

  return (
    <Sidebar collapsible="offcanvas" {...props}>
      <SidebarHeader>
        {workspaces ? (
          <WorkspaceSwitcher {...workspaces} />
        ) : (
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton
                asChild
                className="data-[slot=sidebar-menu-button]:p-1.5!"
              >
                <a href="/a">
                  {(branding.logoLightUrl ?? branding.logoDarkUrl) ? (
                    <>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={
                          branding.logoLightUrl ?? branding.logoDarkUrl ?? ""
                        }
                        alt={branding.appName}
                        className="h-5 w-auto object-contain dark:hidden"
                      />
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={
                          branding.logoDarkUrl ?? branding.logoLightUrl ?? ""
                        }
                        alt={branding.appName}
                        className="hidden h-5 w-auto object-contain dark:block"
                      />
                    </>
                  ) : (
                    <>
                      {/* Brand mark from the favicon set (auto light/dark). */}
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src="/favicon.svg"
                        alt=""
                        aria-hidden
                        className="size-5"
                      />
                      <span className="text-base font-semibold">
                        {branding.appName}
                      </span>
                    </>
                  )}
                </a>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        )}
      </SidebarHeader>
      <SidebarContent>
        <NavMain items={navMain} activeUrl={activeUrl} />
        {navStaff.length > 0 ? (
          <NavMain
            items={navStaff}
            activeUrl={activeUrl}
            label={groupLabel}
            className="mt-auto"
            end={<QuickFeedbackRow />}
          />
        ) : (
          <NavMain
            items={[]}
            activeUrl={activeUrl}
            className="mt-auto hidden has-[[data-quick-feedback]]:flex"
            end={<QuickFeedbackRow />}
          />
        )}
      </SidebarContent>
      <SidebarFooter>
        <NavUser user={sidebarUser} workspaceLabel={settingsLabel} />
      </SidebarFooter>
    </Sidebar>
  );
}
