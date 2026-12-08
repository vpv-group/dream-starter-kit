"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import { useRouter, useSearchParams } from "next/navigation";
import { useMutation, useQuery } from "@tanstack/react-query";
import { FolderKanban } from "lucide-react";

import { useSupabase } from "@acme/api";
import { useSetWorkspaceView } from "@acme/app";
import { Button } from "@acme/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@acme/ui/card";
import { Skeleton } from "@acme/ui/skeleton";

import { messageOf, usePortalApi } from "../../hooks/use-portal";
import { EmptyState, ErrorAlert, PageHeader } from "../components/primitives";

/**
 * Staff: the project for a CRM Opportunity (the CRM record link "Create
 * project"), in its Account's workspace. Made once: opening it again goes to
 * the same project. Needs Projects ≥ 0.2 and the Account's workspace.
 */
export function StaffOpportunityProject() {
  const params = useSearchParams();
  const opportunityId = params.get("opportunity") ?? "";
  const db = useSupabase() as unknown as SupabaseClient;
  const call = usePortalApi();
  const router = useRouter();
  const setView = useSetWorkspaceView();
  const opp = useQuery({
    queryKey: ["client-portal", "staff", "opportunity", opportunityId],
    enabled: !!opportunityId,
    queryFn: async () => {
      const { data, error } = await db
        .from("mod_crm_opportunities")
        .select("id, name, account_id")
        .eq("id", opportunityId)
        .maybeSingle<{
          id: string;
          name: string;
          account_id: string | null;
        }>();
      if (error) throw error;
      return data;
    },
  });
  const create = useMutation({
    mutationFn: () =>
      call<{ projectId: string; orgId: string }>("/staff/opportunity-project", {
        method: "POST",
        json: { opportunityId },
      }),
    onSuccess: async (r) => {
      await setView(r.orgId);
      router.push(`/a/projects?project=${r.projectId}`);
    },
  });

  if (!opportunityId)
    return (
      <EmptyState
        icon={FolderKanban}
        title="Open this from a CRM opportunity"
        description="On an opportunity in the CRM, choose More → Create project."
      />
    );
  if (opp.isLoading) return <Skeleton className="h-48 rounded-xl" />;
  if (opp.isError || !opp.data)
    return (
      <ErrorAlert
        title="We couldn't load that opportunity."
        error={opp.error ?? new Error("Not found")}
        onRetry={opp.isError ? () => void opp.refetch() : undefined}
      />
    );

  return (
    <div className="flex w-full max-w-3xl flex-col gap-5">
      <PageHeader
        title="Project for a deal"
        description="The client sees it under Projects in their portal. Its tickets and messages can name it too."
      />
      <Card variant="framed">
        <CardHeader>
          <CardTitle>{opp.data.name}</CardTitle>
          <CardDescription>
            Made in the account&apos;s workspace and linked to this opportunity.
            If it exists already, you&apos;ll go to it.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {create.isError ? (
            <p className="text-destructive text-sm">
              {messageOf(create.error)}
            </p>
          ) : null}
          <Button
            className="w-fit"
            disabled={create.isPending}
            onClick={() => create.mutate()}
          >
            Create or open the project
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
