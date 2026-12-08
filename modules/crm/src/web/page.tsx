"use client";

import type * as React from "react";
import { Suspense, useEffect } from "react";
import { useParams } from "next/navigation";

import { Skeleton } from "@acme/ui/skeleton";

import { CRM_ADMIN_SETTINGS_HREF, useWorkspaceStatus } from "../hooks/use-crm";
import { objectBySlug } from "../registry";
import { CrmShell } from "./components/shell";
import { CrmHome } from "./views/home";
import { CrmImportView } from "./views/import";
import { CrmListView } from "./views/list";
import { CrmPartnerView } from "./views/partner";
import { CrmRecordView } from "./views/record";
import { CrmSettingsView } from "./views/settings";
import { CrmTasksView } from "./views/tasks";

function NotFound() {
  return (
    <p className="text-muted-foreground py-16 text-center">
      This CRM page doesn&apos;t exist.
    </p>
  );
}

/** /a/crm */
export function CrmPage() {
  return (
    <CrmShell>
      <CrmHome />
    </CrmShell>
  );
}

/** /a/crm/[object] */
export function CrmListPage() {
  const { object } = useParams<{ object: string }>();
  const def = objectBySlug(object);
  return (
    <CrmShell>
      {!def ? (
        <NotFound />
      ) : def.key === "task" ? (
        <CrmTasksView />
      ) : (
        // useSearchParams needs a Suspense boundary in the App Router.
        <Suspense fallback={<Skeleton className="h-96 rounded-xl" />}>
          <CrmListView key={def.key} object={def.key} />
        </Suspense>
      )}
    </CrmShell>
  );
}

/** /a/crm/[object]/[id] */
export function CrmRecordPage() {
  const { object, id } = useParams<{ object: string; id: string }>();
  const def = objectBySlug(object);
  return (
    <CrmShell>
      {def ? <CrmRecordView key={id} object={def.key} id={id} /> : <NotFound />}
    </CrmShell>
  );
}

/** /a/crm/settings */
export function CrmSettingsPage() {
  return (
    <CrmShell>
      <CompanySettingsRedirect>
        <CrmSettingsView />
      </CompanySettingsRedirect>
    </CrmShell>
  );
}

/**
 * The company CRM's settings live on the CRM's page in /admin (Modules →
 * Dream CRM); workspace and personal CRMs keep theirs here.
 */
function CompanySettingsRedirect({ children }: { children: React.ReactNode }) {
  const status = useWorkspaceStatus();
  const company = status.data?.company ?? false;
  useEffect(() => {
    if (company) window.location.assign(CRM_ADMIN_SETTINGS_HREF);
  }, [company]);
  if (status.isPending || company) {
    return <Skeleton className="h-96 rounded-xl" />;
  }
  return <>{children}</>;
}

/** /a/crm/import */
export function CrmImportPage() {
  return (
    <CrmShell>
      <Suspense fallback={<Skeleton className="h-96 rounded-xl" />}>
        <CrmImportView />
      </Suspense>
    </CrmShell>
  );
}

/** /a/crm/partner — Partner users' home; staff's partner companies. */
export function CrmPartnerPage() {
  return (
    <CrmShell>
      <CrmPartnerView />
    </CrmShell>
  );
}
