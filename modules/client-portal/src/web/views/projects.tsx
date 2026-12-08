"use client";

import { useCurrentWorkspace } from "@acme/app";
import { ModSlot } from "@acme/mod-kit/react";

import { PORTAL_PATHS } from "../../paths";

/**
 * The Overview card for projects (Projects' `client-portal.overview-projects`
 * slot): open tasks in the client's workspace, linking to the Projects
 * module's own page. Without Projects it renders nothing.
 */
export function PortalProjectsCard() {
  const workspace = useCurrentWorkspace();
  return (
    <ModSlot
      name="client-portal.overview-projects"
      orgId={workspace.orgId}
      href={PORTAL_PATHS.projects}
    />
  );
}
