"use client";

import type * as React from "react";
import { Eye, Lock } from "lucide-react";

import { useCurrentWorkspace } from "@acme/app";
import { Alert, AlertDescription, AlertTitle } from "@acme/ui/alert";
import { Card, CardContent } from "@acme/ui/card";
import { Skeleton } from "@acme/ui/skeleton";

import { PortalClientViewProvider, usePortalMe } from "../../hooks/use-portal";
import { EmptyState, ErrorAlert } from "./primitives";

export const ADMIN_SETTINGS_HREF = "/admin/module-settings/client-portal";

/**
 * The client portal frame and its access states. `children` render for a
 * client the portal admits.
 *
 * Staff follow the sidebar switcher. With a workspace picked they see the
 * page as its clients do, read-only (view.ts, 013). With "All workspaces"
 * they work as staff: `staff` renders instead.
 */
export function PortalShell({
  children,
  staff,
}: {
  children: React.ReactNode;
  staff: React.ReactNode;
}) {
  const ws = useCurrentWorkspace();
  // A member preview (kit's switcher) already scopes the session; members'
  // own workspace id is ignored by the database.
  const view = ws.previewAsMember || !ws.orgId ? null : ws.orgId;
  return (
    <PortalClientViewProvider view={view}>
      <ShellBody staff={staff}>{children}</ShellBody>
    </PortalClientViewProvider>
  );
}

function ShellBody({
  children,
  staff,
}: {
  children: React.ReactNode;
  staff: React.ReactNode;
}) {
  const ws = useCurrentWorkspace();
  const me = usePortalMe();
  const staffView = me.data?.staff_view ?? null;
  return (
    <div className="@container/main mx-auto flex w-full max-w-6xl flex-col gap-5 px-4 py-4 lg:px-6">
      {me.isPending ? (
        <ShellSkeleton />
      ) : me.isError ? (
        <ErrorAlert
          title="We couldn't load the client portal."
          error={me.error}
          onRetry={() => void me.refetch()}
        />
      ) : me.data.is_staff && !me.data.client ? (
        staff
      ) : me.data.preview && !me.data.client ? (
        <>
          {staffView ? <StaffViewBanner workspace={ws.name} /> : null}
          <Card variant="framed" className="mx-auto w-full max-w-xl">
            <CardContent>
              <EmptyState
                icon={Lock}
                title="This workspace's members can't open the client portal"
                description="It isn't linked to a CRM Account its clients may use. Link it from the Account in the CRM, or open the portal to that Account."
              />
            </CardContent>
          </Card>
        </>
      ) : !me.data.client ? (
        <Card variant="framed" className="mx-auto w-full max-w-xl">
          <CardContent>
            <EmptyState
              icon={Lock}
              title="You don't have access to the client portal yet"
              description="Ask your contact at the company to invite you. If you were just invited, sign out and back in."
            />
          </CardContent>
        </Card>
      ) : (
        <>
          {staffView ? <StaffViewBanner workspace={ws.name} /> : null}
          {children}
        </>
      )}
    </div>
  );
}

/** Staff viewing one workspace: whose view this is, and how to work on it. */
function StaffViewBanner({ workspace }: { workspace: string | null }) {
  return (
    <Alert>
      <Eye />
      <AlertTitle>
        {`You're seeing what clients at ${workspace ?? "this workspace"} see`}
      </AlertTitle>
      <AlertDescription>
        <p>
          Read-only, with no internal notes or draft quotes. Pick All workspaces
          in the sidebar to reply, add notes and edit quotes.
        </p>
      </AlertDescription>
    </Alert>
  );
}

function ShellSkeleton() {
  return (
    <div className="space-y-6">
      <Skeleton className="h-9 w-72" />
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-28 rounded-xl" />
        ))}
      </div>
      <Skeleton className="h-72 rounded-xl" />
    </div>
  );
}
