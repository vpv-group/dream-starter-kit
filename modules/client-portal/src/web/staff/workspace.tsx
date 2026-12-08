"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Building2, Plus, Trash2 } from "lucide-react";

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
import { Input } from "@acme/ui/input";
import { Label } from "@acme/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@acme/ui/select";
import { Skeleton } from "@acme/ui/skeleton";
import { toast } from "@acme/ui/toast";

import { messageOf, usePortalApi } from "../../hooks/use-portal";
import { EmptyState, ErrorAlert, PageHeader } from "../components/primitives";

type Role = "owner" | "admin" | "member";
interface InviteRow {
  email: string;
  role: Role;
}
interface Result {
  orgId: string;
  results: { email: string; role: string; result: string }[];
}

const RESULT_LABEL: Record<string, string> = {
  sent: "Invite emailed",
  existing_account: "Invited (they already have an account)",
  already_member: "Already a member",
  invalid: "Not a valid email",
};

/**
 * Staff: create a client's workspace from its CRM Account (the CRM record
 * link "Create client workspace"). The workspace adopts the Account, has no
 * owner until someone accepts an Owner invite, and staff don't join it.
 * Roles can be changed later on its Members page.
 */
export function StaffClientWorkspace() {
  const params = useSearchParams();
  const accountId = params.get("account") ?? "";
  const db = useSupabase() as unknown as SupabaseClient;
  const call = usePortalApi();
  const router = useRouter();
  const setView = useSetWorkspaceView();
  const account = useQuery({
    queryKey: ["client-portal", "staff", "account", accountId],
    enabled: !!accountId,
    queryFn: async () => {
      const { data, error } = await db
        .from("mod_crm_accounts")
        .select("id, name, linked_org_id")
        .eq("id", accountId)
        .maybeSingle<{
          id: string;
          name: string;
          linked_org_id: string | null;
        }>();
      if (error) throw error;
      return data;
    },
  });
  const [name, setName] = useState<string | null>(null);
  const [rows, setRows] = useState<InviteRow[]>([{ email: "", role: "owner" }]);
  const create = useMutation({
    mutationFn: () =>
      call<Result>("/staff/client-workspace", {
        method: "POST",
        json: {
          accountId,
          name: name ?? account.data?.name,
          invites: rows.filter((r) => r.email.trim()),
        },
      }),
  });

  async function openMembers(orgId: string) {
    await setView(orgId);
    router.push("/workspace");
  }

  if (!accountId)
    return (
      <EmptyState
        icon={Building2}
        title="Open this from a CRM account"
        description="On an account in the CRM, choose More → Create client workspace."
      />
    );
  if (account.isLoading) return <Skeleton className="h-72 rounded-xl" />;
  if (account.isError || !account.data)
    return (
      <ErrorAlert
        title="We couldn't load that account."
        error={account.error ?? new Error("Not found")}
        onRetry={account.isError ? () => void account.refetch() : undefined}
      />
    );

  const acc = account.data;
  const done = create.data;
  return (
    <div className="flex w-full max-w-3xl flex-col gap-5">
      <PageHeader
        title="Client workspace"
        description={`For ${acc.name}. Its people share one workspace: the portal, their projects and this CRM account stay in step.`}
      />
      {acc.linked_org_id && !done ? (
        <Card variant="framed">
          <CardHeader>
            <CardTitle>{acc.name} already has a workspace</CardTitle>
            <CardDescription>
              Invite people and set their roles on its Members page.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button onClick={() => void openMembers(acc.linked_org_id ?? "")}>
              Open Members
            </Button>
          </CardContent>
        </Card>
      ) : done ? (
        <Card variant="framed">
          <CardHeader>
            <CardTitle>Workspace ready</CardTitle>
            <CardDescription>
              The first person to accept an Owner invite owns it. Change roles
              any time on its Members page.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            {done.results.length ? (
              <ul className="flex flex-col gap-1 text-sm">
                {done.results.map((r) => (
                  <li key={r.email} className="flex justify-between gap-3">
                    <span>
                      {r.email}{" "}
                      <span className="text-muted-foreground">({r.role})</span>
                    </span>
                    <span className="text-muted-foreground">
                      {RESULT_LABEL[r.result] ?? r.result}
                    </span>
                  </li>
                ))}
              </ul>
            ) : null}
            <Button
              className="w-fit"
              onClick={() => void openMembers(done.orgId)}
            >
              Open Members
            </Button>
          </CardContent>
        </Card>
      ) : (
        <Card variant="framed">
          <CardHeader>
            <CardTitle>Create the workspace</CardTitle>
            <CardDescription>
              You won&apos;t be a member. Invite its people now or later.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form
              className="flex flex-col gap-4"
              onSubmit={(e) => {
                e.preventDefault();
                create.mutate(undefined, {
                  onSuccess: () => toast.success("Workspace created"),
                  onError: (err) => toast.error(messageOf(err)),
                });
              }}
            >
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="ws-name">Name</Label>
                <Input
                  id="ws-name"
                  maxLength={64}
                  value={name ?? acc.name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>
              <div className="flex flex-col gap-2">
                <Label>Invite people</Label>
                {rows.map((r, i) => (
                  <div key={i} className="flex gap-2">
                    <Input
                      type="email"
                      placeholder="name@client.com"
                      aria-label={`Email ${i + 1}`}
                      value={r.email}
                      onChange={(e) =>
                        setRows(
                          rows.map((x, j) =>
                            j === i ? { ...x, email: e.target.value } : x,
                          ),
                        )
                      }
                    />
                    <Select
                      value={r.role}
                      onValueChange={(v) =>
                        setRows(
                          rows.map((x, j) =>
                            j === i ? { ...x, role: v as Role } : x,
                          ),
                        )
                      }
                    >
                      <SelectTrigger
                        className="w-32"
                        aria-label={`Role ${i + 1}`}
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="owner">Owner</SelectItem>
                        <SelectItem value="admin">Admin</SelectItem>
                        <SelectItem value="member">Member</SelectItem>
                      </SelectContent>
                    </Select>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Remove ${r.email || `row ${i + 1}`}`}
                      disabled={rows.length === 1}
                      onClick={() => setRows(rows.filter((_, j) => j !== i))}
                    >
                      <Trash2 />
                    </Button>
                  </div>
                ))}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="w-fit"
                  onClick={() =>
                    setRows([...rows, { email: "", role: "member" }])
                  }
                >
                  <Plus /> Add someone
                </Button>
              </div>
              <Button
                type="submit"
                className="w-fit"
                disabled={create.isPending}
              >
                Create workspace
              </Button>
            </form>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
