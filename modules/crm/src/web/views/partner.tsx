"use client";

import { useState } from "react";
import Link from "next/link";
import { Handshake, Trash2, UserPlus, Users } from "lucide-react";
import { toast } from "sonner";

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
import { Checkbox } from "@acme/ui/checkbox";
import { Input } from "@acme/ui/input";
import { Skeleton } from "@acme/ui/skeleton";

import type { NamedAssignment } from "../../hooks/use-partners";
import { messageOf } from "../../hooks/use-crm";
import {
  useInviteToPartner,
  useMemberLimits,
  usePartnerAssignments,
  usePartnerCompanies,
  usePartnerInvites,
  usePartnersInfo,
  usePartnerTeam,
  useRemovePartnerMember,
  useRevokePartnerInvite,
  useSetMemberLimits,
} from "../../hooks/use-partners";
import { EmptyState } from "../components/primitives";

/**
 * /a/crm/partner (CRM 1.7, docs/PARTNERS.md).
 *
 * - Partner users: what their company works on (the assigned accounts and
 *   contacts) and, for the Partner owner, Team & access — invite managers,
 *   remove them, and narrow each one to some of the company's records.
 * - Staff who manage partners: every partner company.
 * - Everyone else, or with Partners off: nothing here.
 */
export function CrmPartnerView() {
  const info = usePartnersInfo();
  if (info.isPending) return <Skeleton className="h-96 rounded-xl" />;
  const data = info.data;
  if (!data?.enabled) {
    return (
      <Card variant="framed" className="mx-auto w-full max-w-xl">
        <CardContent>
          <EmptyState
            icon={Handshake}
            title="Partner access is turned off"
            description="Partners are off in the CRM's settings. Ask the site's team to turn them on."
          />
        </CardContent>
      </Card>
    );
  }
  if (data.partnerOrgId) {
    return (
      <PartnerHome
        org={data.partnerOrgId}
        isOwner={data.isOwner}
        preview={data.preview}
      />
    );
  }
  if (data.canManage) return <PartnerCompanies />;
  return (
    <p className="text-muted-foreground py-16 text-center">
      This page is for partners.
    </p>
  );
}

function PartnerCompanies() {
  const companies = usePartnerCompanies();
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Partners</h1>
        <p className="text-muted-foreground text-sm">
          Outside collaborators who work on the accounts and contacts you assign
          them. To add one, open its account and choose Make a partner company.
        </p>
      </div>
      {companies.isPending ? (
        <Skeleton className="h-40 rounded-xl" />
      ) : (companies.data ?? []).length === 0 ? (
        <Card variant="framed">
          <CardContent>
            <EmptyState
              icon={Handshake}
              title="No partner companies yet"
              description="Open a partner's account in the CRM and choose Make a partner company."
            />
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {(companies.data ?? []).map((c) => (
            <Card key={c.id} variant="framed">
              <CardHeader>
                <CardTitle>
                  {c.account_id ? (
                    <Link
                      className="hover:underline"
                      href={`/a/crm/accounts/${c.account_id}`}
                    >
                      {c.name}
                    </Link>
                  ) : (
                    c.name
                  )}
                </CardTitle>
                <CardAction>
                  <Badge variant="secondary">
                    {c.members} {c.members === 1 ? "person" : "people"}
                  </Badge>
                </CardAction>
              </CardHeader>
              <CardContent>
                <AssignedList org={c.id} compact />
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

function PartnerHome({
  org,
  isOwner,
  preview,
}: {
  org: string;
  isOwner: boolean;
  preview: boolean;
}) {
  const companies = usePartnerCompanies();
  const name =
    (companies.data ?? []).find((c) => c.id === org)?.name ?? "Your company";
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{name}</h1>
        <p className="text-muted-foreground text-sm">
          {preview
            ? "What this partner works on."
            : "The accounts and contacts you work on with us. Open one to see its contacts, deals, cases, tasks and notes."}
        </p>
      </div>
      <Card variant="framed">
        <CardHeader>
          <CardTitle>Assigned to you</CardTitle>
        </CardHeader>
        <CardContent>
          <AssignedList org={org} />
        </CardContent>
      </Card>
      {isOwner ? <TeamAndAccess org={org} /> : null}
    </div>
  );
}

function AssignedList({ org, compact }: { org: string; compact?: boolean }) {
  const assigned = usePartnerAssignments(org);
  if (assigned.isPending) return <Skeleton className="h-16" />;
  const list = assigned.data ?? [];
  if (list.length === 0) {
    return (
      <p className="text-muted-foreground text-sm">Nothing is assigned yet.</p>
    );
  }
  return (
    <ul className={compact ? "space-y-1 text-sm" : "divide-y text-sm"}>
      {list.map((a) => (
        <li key={a.id} className={compact ? "" : "py-2"}>
          <Link className="font-medium hover:underline" href={hrefOf(a)}>
            {a.name}
          </Link>
          <span className="text-muted-foreground">
            {" "}
            · {a.account_id ? "Account" : "Contact"}
            {a.subtitle && !compact ? ` · ${a.subtitle}` : ""}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** The assigned record's id (an account or a contact). */
const keyOf = (a: { account_id: string | null; contact_id: string | null }) =>
  a.account_id ?? a.contact_id ?? "";

const hrefOf = (a: NamedAssignment) =>
  a.account_id
    ? `/a/crm/accounts/${a.account_id}`
    : `/a/crm/contacts/${a.contact_id}`;

/** The Partner owner's Team & access (from /a — partners never see /admin). */
function TeamAndAccess({ org }: { org: string }) {
  const team = usePartnerTeam(org);
  const invites = usePartnerInvites(org);
  const assigned = usePartnerAssignments(org);
  const limits = useMemberLimits(org);
  const invite = useInviteToPartner();
  const remove = useRemovePartnerMember();
  const revoke = useRevokePartnerInvite();
  const setLimits = useSetMemberLimits();
  const [emails, setEmails] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState<Set<string>>(new Set());

  const managers = (team.data ?? []).filter((m) => m.role !== "owner");
  const limitsFor = (userId: string) =>
    (limits.data ?? []).filter((l) => l.user_id === userId);
  const startEdit = (userId: string) => {
    const mine = limitsFor(userId);
    setDraft(
      new Set(
        mine.length > 0
          ? mine.map((l) => keyOf(l))
          : (assigned.data ?? []).map((a) => keyOf(a)),
      ),
    );
    setEditing(userId);
  };
  const save = (userId: string) => {
    const all = assigned.data ?? [];
    const everything = all.every((a) => draft.has(keyOf(a)));
    setLimits.mutate(
      {
        org,
        userId,
        // Everything ticked = no narrowing.
        accounts: everything
          ? []
          : all.flatMap((a) =>
              a.account_id && draft.has(a.account_id) ? [a.account_id] : [],
            ),
        contacts: everything
          ? []
          : all.flatMap((a) =>
              a.contact_id && draft.has(a.contact_id) ? [a.contact_id] : [],
            ),
      },
      {
        onSuccess: () => {
          toast.success("Access saved.");
          setEditing(null);
        },
        onError: (err) => toast.error(messageOf(err)),
      },
    );
  };

  return (
    <Card variant="framed">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Users className="size-4" />
          Team &amp; access
        </CardTitle>
        <CardDescription>
          Invite your managers. Each one sees everything assigned to your
          company unless you narrow it.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5 text-sm">
        <form
          className="flex flex-wrap gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const list = emails
              .split(/[\s,;]+/)
              .map((x) => x.trim())
              .filter(Boolean);
            if (list.length === 0) return;
            invite.mutate(
              { org, emails: list, role: "member" },
              {
                onSuccess: () => {
                  toast.success(
                    list.length === 1
                      ? `Invited ${list[0]}.`
                      : `Invited ${list.length} people.`,
                  );
                  setEmails("");
                },
                onError: (err) => toast.error(messageOf(err)),
              },
            );
          }}
        >
          <Input
            className="min-w-60 flex-1"
            placeholder="manager@yourcompany.com, …"
            value={emails}
            onChange={(e) => setEmails(e.target.value)}
            aria-label="Emails to invite"
          />
          <Button type="submit" disabled={invite.isPending}>
            <UserPlus className="size-4" />
            Invite managers
          </Button>
        </form>

        {(invites.data ?? []).filter((i) => i.status === "pending").length >
        0 ? (
          <div className="space-y-1">
            <p className="text-muted-foreground text-xs font-medium uppercase">
              Invited
            </p>
            {(invites.data ?? [])
              .filter((i) => i.status === "pending")
              .map((i) => (
                <div
                  key={i.id}
                  className="flex items-center justify-between gap-2"
                >
                  <span className="truncate">{i.email}</span>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      revoke.mutate(
                        { org, id: i.id },
                        { onError: (err) => toast.error(messageOf(err)) },
                      )
                    }
                  >
                    Revoke
                  </Button>
                </div>
              ))}
          </div>
        ) : null}

        <div className="space-y-2">
          <p className="text-muted-foreground text-xs font-medium uppercase">
            Managers
          </p>
          {managers.length === 0 ? (
            <p className="text-muted-foreground">No managers yet.</p>
          ) : (
            managers.map((m) => {
              const narrowed = limitsFor(m.user_id).length > 0;
              return (
                <div key={m.user_id} className="rounded-lg border p-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate font-medium">
                        {m.display_name ?? m.email ?? "Manager"}
                      </p>
                      <p className="text-muted-foreground text-xs">
                        {narrowed
                          ? `Sees ${limitsFor(m.user_id).length} of your company's records`
                          : "Sees everything assigned to your company"}
                      </p>
                    </div>
                    <div className="flex gap-1">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          editing === m.user_id
                            ? setEditing(null)
                            : startEdit(m.user_id)
                        }
                      >
                        Access
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="size-8"
                        aria-label={`Remove ${m.display_name ?? "manager"}`}
                        onClick={() =>
                          remove.mutate(
                            { org, userId: m.user_id },
                            {
                              onSuccess: () => toast.success("Removed."),
                              onError: (err) => toast.error(messageOf(err)),
                            },
                          )
                        }
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    </div>
                  </div>
                  {editing === m.user_id ? (
                    <div className="mt-3 space-y-2">
                      {(assigned.data ?? []).map((a) => {
                        const key = keyOf(a);
                        return (
                          <label key={a.id} className="flex items-center gap-2">
                            <Checkbox
                              checked={draft.has(key)}
                              onCheckedChange={(on) => {
                                const next = new Set(draft);
                                if (on) next.add(key);
                                else next.delete(key);
                                setDraft(next);
                              }}
                            />
                            <span>
                              {a.name}
                              <span className="text-muted-foreground">
                                {" "}
                                · {a.account_id ? "Account" : "Contact"}
                              </span>
                            </span>
                          </label>
                        );
                      })}
                      <Button
                        size="sm"
                        disabled={setLimits.isPending || draft.size === 0}
                        onClick={() => save(m.user_id)}
                      >
                        Save access
                      </Button>
                    </div>
                  ) : null}
                </div>
              );
            })
          )}
        </div>
      </CardContent>
    </Card>
  );
}
