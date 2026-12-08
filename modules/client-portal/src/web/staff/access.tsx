"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import { useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Building2,
  Mail,
  Search,
  ShieldCheck,
  UserRound,
  UserX,
} from "lucide-react";

import { useSupabase } from "@acme/api";
import { useLookupSearch } from "@acme/mod-crm";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@acme/ui/alert-dialog";
import { Badge } from "@acme/ui/badge";
import { Button } from "@acme/ui/button";
import {
  Card,
  CardAction,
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
import { Switch } from "@acme/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@acme/ui/table";
import { toast } from "@acme/ui/toast";

import { timeAgo } from "../../format";
import {
  messageOf,
  usePortalApi,
  usePortalSettings,
} from "../../hooks/use-portal";
import { PORTAL_PATHS } from "../../paths";
import {
  ConfirmAction,
  EmptyState,
  ErrorAlert,
  PageHeader,
  ToneBadge,
} from "../components/primitives";

interface ContactRow {
  id: string;
  name: string | null;
  email: string | null;
  linked_user_id: string | null;
  account_id: string | null;
}
interface PortalContactRow {
  contact_id: string;
  status: "invited" | "active" | "disabled";
  invited_at: string;
  last_seen_at: string | null;
}

// Staff read CRM tables under the CRM's own RLS; the portal's generated
// types don't cover them, so this client is untyped.
function useDb(): SupabaseClient {
  return useSupabase();
}

async function rows<T>(
  p: PromiseLike<{ data: unknown; error: unknown }>,
): Promise<T> {
  const { data, error } = await p;
  if (error) throw new Error(messageOf(error));
  return data as T;
}

const STATUS_TONE: Record<string, string> = {
  active: "success",
  invited: "info",
  disabled: "neutral",
};

/** Who can use the portal: accounts opened to it and their people. */
export function PortalAccess() {
  const params = useSearchParams();
  const account = params.get("account");
  const contact = params.get("contact");
  const settings = usePortalSettings();
  return (
    <div className="flex w-full max-w-5xl flex-col gap-5">
      <PageHeader
        title="Portal access"
        description={
          settings.data?.access === "everyone"
            ? "Everyone with an account can use the portal. Disable people here to keep them out."
            : settings.data?.access === "off"
              ? "The portal is off for clients. Turn it on in the portal settings."
              : "Clients get in when you open the portal to their account or invite them."
        }
      />
      {contact ? (
        <ContactAccess contactId={contact} />
      ) : account ? (
        <AccountAccess accountId={account} />
      ) : (
        <AccessOverview />
      )}
    </div>
  );
}

function usePortalContacts(contactIds: string[]) {
  const db = useDb();
  return useQuery({
    queryKey: ["client-portal", "access", "contacts", contactIds],
    enabled: contactIds.length > 0,
    queryFn: () =>
      rows<PortalContactRow[]>(
        db
          .from("mod_client_portal_contacts")
          .select("contact_id, status, invited_at, last_seen_at")
          .in("contact_id", contactIds),
      ),
  });
}

function useInvite() {
  const call = usePortalApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: {
      contactId: string;
      status: "invited" | "active" | "disabled";
    }) =>
      call<{ invited: boolean; notified: boolean }>("/staff/access", {
        method: "POST",
        json: input,
      }),
    onSuccess: () =>
      qc.invalidateQueries({ queryKey: ["client-portal", "access"] }),
  });
}

function PeopleTable({
  contacts,
  accountOpen,
}: {
  contacts: ContactRow[];
  /** The account is open to the portal: its signed-up people get in. */
  accountOpen?: boolean;
}) {
  const portal = usePortalContacts(contacts.map((c) => c.id));
  const invite = useInvite();
  const byId = new Map((portal.data ?? []).map((p) => [p.contact_id, p]));
  if (portal.isLoading) return <Skeleton className="h-24" />;
  // Without the portal status, every row would read "Not invited".
  if (portal.isError)
    return (
      <ErrorAlert
        title="We couldn't load who has access."
        error={portal.error}
        onRetry={() => void portal.refetch()}
      />
    );
  if (!contacts.length)
    return (
      <p className="text-muted-foreground text-sm">
        No contacts on this account yet.
      </p>
    );
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Person</TableHead>
          <TableHead>Portal</TableHead>
          <TableHead className="hidden md:table-cell">Last seen</TableHead>
          <TableHead className="text-right" />
        </TableRow>
      </TableHeader>
      <TableBody>
        {contacts.map((c) => {
          const p = byId.get(c.id);
          return (
            <TableRow key={c.id}>
              <TableCell>
                <Link
                  href={`/a/crm/contacts/${c.id}`}
                  className="font-medium hover:underline"
                >
                  {c.name ?? c.email}
                </Link>
                <div className="text-muted-foreground text-xs">
                  {c.email}
                  {!c.linked_user_id ? " · not signed up" : ""}
                </div>
              </TableCell>
              <TableCell>
                {p ? (
                  <ToneBadge tone={STATUS_TONE[p.status]} dot>
                    {p.status === "active"
                      ? "Active"
                      : p.status === "invited"
                        ? "Invited"
                        : "Disabled"}
                  </ToneBadge>
                ) : accountOpen && c.linked_user_id ? (
                  <ToneBadge tone="success">Via account</ToneBadge>
                ) : (
                  <Badge variant="outline">Not invited</Badge>
                )}
              </TableCell>
              <TableCell className="text-muted-foreground hidden text-sm md:table-cell">
                {p?.last_seen_at ? timeAgo(p.last_seen_at) : "—"}
              </TableCell>
              <TableCell className="text-right">
                {p?.status === "disabled" || !p ? (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={invite.isPending || !c.email}
                    onClick={() =>
                      invite.mutate(
                        { contactId: c.id, status: "invited" },
                        {
                          onSuccess: (r) =>
                            toast.success(
                              r.invited
                                ? `Invitation emailed to ${c.email}.`
                                : `${c.name ?? c.email} can now use the portal.`,
                            ),
                          onError: (e) => toast.error(messageOf(e)),
                        },
                      )
                    }
                  >
                    <Mail />
                    {p ? "Re-enable" : "Invite"}
                  </Button>
                ) : (
                  <ConfirmAction
                    trigger={
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={invite.isPending}
                      >
                        <UserX />
                        Disable
                      </Button>
                    }
                    title={`Remove ${c.name ?? c.email}'s portal access?`}
                    description="They can no longer open the portal or see this account's tickets, messages and quotes. You can re-enable them later."
                    confirmLabel="Remove access"
                    destructive
                    onConfirm={() =>
                      invite.mutate(
                        { contactId: c.id, status: "disabled" },
                        {
                          onSuccess: () => toast.success("Access removed."),
                          onError: (e) => toast.error(messageOf(e)),
                        },
                      )
                    }
                  />
                )}
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}

function AccountAccess({ accountId }: { accountId: string }) {
  const [confirmClose, setConfirmClose] = useState(false);
  const db = useDb();
  const qc = useQueryClient();
  const data = useQuery({
    queryKey: ["client-portal", "access", "account", accountId],
    queryFn: async () => {
      const account = await rows<{ id: string; name: string } | null>(
        db
          .from("mod_crm_accounts")
          .select("id, name")
          .eq("id", accountId)
          .maybeSingle(),
      );
      const portal = await rows<{
        enabled: boolean;
        visibility: string | null;
      } | null>(
        db
          .from("mod_client_portal_accounts")
          .select("enabled, visibility")
          .eq("account_id", accountId)
          .maybeSingle(),
      );
      const contacts = await rows<ContactRow[]>(
        db
          .from("mod_crm_contacts")
          .select("id, name, email, linked_user_id, account_id")
          .eq("account_id", accountId)
          .is("deleted_at", null),
      );
      return { account, portal, contacts };
    },
  });
  const save = useMutation({
    mutationFn: (input: { enabled: boolean; visibility: string | null }) =>
      rows(
        db.rpc("mod_client_portal_set_account", {
          _account: accountId,
          _enabled: input.enabled,
          _visibility: input.visibility,
        }),
      ),
    onSuccess: () =>
      qc.invalidateQueries({ queryKey: ["client-portal", "access"] }),
    onError: (e) => toast.error(messageOf(e)),
  });
  if (data.isLoading) return <Skeleton className="h-64 rounded-xl" />;
  if (data.isError || !data.data?.account)
    return (
      <ErrorAlert
        title="We couldn't load this account."
        error={data.error}
        onRetry={() => void data.refetch()}
      />
    );
  const { account, portal, contacts } = data.data;
  const enabled = portal?.enabled ?? false;
  const visibility = portal?.visibility ?? null;
  return (
    <>
      <Card variant="framed">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Building2 className="size-4" />
            <Link
              href={`/a/crm/accounts/${account.id}`}
              className="hover:underline"
            >
              {account.name}
            </Link>
          </CardTitle>
          <CardDescription>
            Everyone at this account can use the portal while it's open to them.
          </CardDescription>
          <CardAction>
            <div className="flex items-center gap-2">
              <Switch
                id="portal-open"
                checked={enabled}
                disabled={save.isPending}
                onCheckedChange={(v) =>
                  v
                    ? save.mutate({ enabled: true, visibility })
                    : setConfirmClose(true)
                }
              />
              <Label htmlFor="portal-open" className="font-normal">
                Portal open
              </Label>
            </div>
            <AlertDialog open={confirmClose} onOpenChange={setConfirmClose}>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>
                    Close the portal to {account.name}?
                  </AlertDialogTitle>
                  <AlertDialogDescription>
                    Everyone at this account loses access to their tickets,
                    messages and quotes until you open it again.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction
                    variant="destructive"
                    onClick={() => save.mutate({ enabled: false, visibility })}
                  >
                    Close portal
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </CardAction>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center gap-3 text-sm">
          <span>People here see</span>
          <Select
            value={visibility ?? "default"}
            // One save at a time: each sends both values from the cache.
            disabled={save.isPending}
            onValueChange={(v) =>
              save.mutate({ enabled, visibility: v === "default" ? null : v })
            }
          >
            <SelectTrigger className="w-full sm:w-64">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="default">The portal default</SelectItem>
              <SelectItem value="account">
                All of the account's tickets
              </SelectItem>
              <SelectItem value="own">Only their own tickets</SelectItem>
            </SelectContent>
          </Select>
        </CardContent>
      </Card>
      <Card variant="framed">
        <CardHeader>
          <CardTitle>People</CardTitle>
        </CardHeader>
        <CardContent>
          <PeopleTable contacts={contacts} accountOpen={enabled} />
        </CardContent>
      </Card>
    </>
  );
}

function ContactAccess({ contactId }: { contactId: string }) {
  const db = useDb();
  const contact = useQuery({
    queryKey: ["client-portal", "access", "contact", contactId],
    queryFn: () =>
      rows<ContactRow | null>(
        db
          .from("mod_crm_contacts")
          .select("id, name, email, linked_user_id, account_id")
          .eq("id", contactId)
          .maybeSingle(),
      ),
  });
  if (contact.isLoading) return <Skeleton className="h-48 rounded-xl" />;
  if (contact.isError || !contact.data)
    return (
      <ErrorAlert
        title="We couldn't load this contact."
        error={contact.error}
        onRetry={() => void contact.refetch()}
      />
    );
  const c = contact.data;
  return (
    <Card variant="framed">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <UserRound className="size-4" />
          {c.name ?? c.email}
        </CardTitle>
        <CardDescription>
          {c.linked_user_id
            ? "Has an account. Enabling them shows them the portal and notifies them."
            : "Hasn't signed up yet. Inviting them emails a sign-up link."}
        </CardDescription>
        {c.account_id ? (
          <CardAction>
            <Button variant="outline" size="sm" asChild>
              <Link href={`${PORTAL_PATHS.access}?account=${c.account_id}`}>
                <Building2 />
                Account access
              </Link>
            </Button>
          </CardAction>
        ) : null}
      </CardHeader>
      <CardContent>
        <PeopleTable contacts={[c]} />
      </CardContent>
    </Card>
  );
}

function AccessOverview() {
  const db = useDb();
  const [q, setQ] = useState("");
  const accounts = useLookupSearch("account", q, q.trim().length > 0);
  const enabled = useQuery({
    queryKey: ["client-portal", "access", "overview"],
    queryFn: async () => {
      const list = await rows<
        { account_id: string; enabled: boolean; enabled_at: string }[]
      >(
        db
          .from("mod_client_portal_accounts")
          .select("account_id, enabled, enabled_at")
          .order("enabled_at"),
      );
      const names = list.length
        ? await rows<{ id: string; name: string }[]>(
            db
              .from("mod_crm_accounts")
              .select("id, name")
              .in(
                "id",
                list.map((a) => a.account_id),
              ),
          )
        : [];
      const byId = new Map(names.map((n) => [n.id, n.name]));
      return list.map((a) => ({
        ...a,
        name: byId.get(a.account_id) ?? "Account",
      }));
    },
  });
  return (
    <>
      <Card variant="framed">
        <CardHeader>
          <CardTitle>Open the portal to an account</CardTitle>
          <CardDescription>
            Find a company in the CRM. You can also use “Portal access” on any
            account or contact.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="relative max-w-sm">
            <Search className="text-muted-foreground absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2" />
            <Input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search accounts…"
              className="pl-8"
              aria-label="Search accounts"
            />
          </div>
          {q.trim() ? (
            <ul className="divide-y rounded-md border">
              {(accounts.data ?? []).map((a) => (
                <li key={a.id}>
                  <Link
                    href={`${PORTAL_PATHS.access}?account=${a.id}`}
                    className="hover:bg-muted/50 flex items-center gap-2 px-3 py-2 text-sm"
                  >
                    <Building2 className="text-muted-foreground size-4" />
                    {typeof a.name === "string" ? a.name : "Account"}
                  </Link>
                </li>
              ))}
              {accounts.data?.length === 0 ? (
                <li className="text-muted-foreground px-3 py-2 text-sm">
                  No accounts match.
                </li>
              ) : null}
            </ul>
          ) : null}
        </CardContent>
      </Card>
      <Card variant="framed">
        <CardHeader>
          <CardTitle>Accounts with the portal</CardTitle>
        </CardHeader>
        <CardContent>
          {enabled.isLoading ? (
            <Skeleton className="h-24" />
          ) : enabled.isError ? (
            <ErrorAlert
              title="We couldn't load the accounts."
              error={enabled.error}
              onRetry={() => void enabled.refetch()}
            />
          ) : !enabled.data?.length ? (
            <EmptyState
              icon={ShieldCheck}
              title="No accounts yet"
              description="Open the portal to an account to let its people in."
            />
          ) : (
            <ul className="divide-y">
              {enabled.data.map((a) => (
                <li key={a.account_id}>
                  <Link
                    href={`${PORTAL_PATHS.access}?account=${a.account_id}`}
                    className="hover:bg-muted/50 -mx-2 flex items-center gap-2 rounded-md px-2 py-2.5 text-sm"
                  >
                    <Building2 className="text-muted-foreground size-4" />
                    <span className="flex-1 font-medium">{a.name}</span>
                    <ToneBadge tone={a.enabled ? "success" : "neutral"} dot>
                      {a.enabled ? "Open" : "Closed"}
                    </ToneBadge>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </>
  );
}
