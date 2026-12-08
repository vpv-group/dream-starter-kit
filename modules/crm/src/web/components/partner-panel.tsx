"use client";

import { useState } from "react";
import Link from "next/link";
import { Handshake, Trash2, UserPlus } from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@acme/ui/badge";
import { Button } from "@acme/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from "@acme/ui/card";
import { Input } from "@acme/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@acme/ui/select";

import { messageOf } from "../../hooks/use-crm";
import {
  useAssignPartner,
  useInviteToPartner,
  useMakePartner,
  usePartnerAssignments,
  usePartnerCompanies,
  usePartnersInfo,
  usePartnerTeam,
  useRecordAssignments,
  useUnassignPartner,
  useUnmakePartner,
} from "../../hooks/use-partners";

/**
 * Account and contact pages (staff who manage partners, Partners on):
 *
 * - on an Account that is a partner company: its people (invite the Partner
 *   owner) and the records assigned to it;
 * - on any other Account or Contact: which partner companies may work on
 *   it, with Add / Remove, and (accounts) "Make this a partner company".
 *
 * Hidden for everyone else and while Partners are off (CRM settings).
 */
export function PartnerPanel({
  object,
  id,
  name,
}: {
  object: "account" | "contact";
  id: string;
  name: string;
}) {
  const info = usePartnersInfo();
  const show = Boolean(info.data?.enabled && info.data.canManage);
  const companies = usePartnerCompanies(show);
  if (!show) return null;
  const company =
    object === "account"
      ? (companies.data ?? []).find((c) => c.account_id === id)
      : undefined;
  return company ? (
    <PartnerCompanyCard
      org={company.id}
      accountId={id}
      members={company.members}
    />
  ) : (
    <PartnerAccessCard object={object} id={id} name={name} />
  );
}

function PartnerCompanyCard({
  org,
  accountId,
  members,
}: {
  org: string;
  accountId: string;
  members: number;
}) {
  const team = usePartnerTeam(org);
  const assigned = usePartnerAssignments(org);
  const invite = useInviteToPartner();
  const unmake = useUnmakePartner();
  const [email, setEmail] = useState("");
  const owner = (team.data ?? []).find((m) => m.role === "owner");
  return (
    <Card variant="framed">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Handshake className="size-4" />
          Partner company
        </CardTitle>
        <CardAction>
          <Badge variant="secondary">
            {members} {members === 1 ? "person" : "people"}
          </Badge>
        </CardAction>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <div className="space-y-2">
          <p className="text-muted-foreground text-xs font-medium uppercase">
            People
          </p>
          {(team.data ?? []).length === 0 ? (
            <p className="text-muted-foreground">
              Nobody yet. Invite the partner&apos;s owner: they can then invite
              their own managers from the app.
            </p>
          ) : (
            <ul className="space-y-1">
              {(team.data ?? []).map((m) => (
                <li key={m.user_id} className="flex justify-between gap-2">
                  <span className="truncate">
                    {m.display_name ?? m.email ?? "Someone"}
                  </span>
                  <span className="text-muted-foreground">
                    {m.role === "owner" ? "Partner owner" : "Partner manager"}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {!owner ? (
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                const to = email.trim();
                if (!to) return;
                invite.mutate(
                  { org, emails: [to], role: "owner" },
                  {
                    onSuccess: () => {
                      toast.success(`Invited ${to} as the partner's owner.`);
                      setEmail("");
                    },
                    onError: (err) => toast.error(messageOf(err)),
                  },
                );
              }}
            >
              <Input
                type="email"
                placeholder="owner@partner.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                aria-label="Partner owner's email"
              />
              <Button type="submit" size="sm" disabled={invite.isPending}>
                <UserPlus className="size-4" />
                Invite owner
              </Button>
            </form>
          ) : null}
        </div>
        <div className="space-y-2">
          <p className="text-muted-foreground text-xs font-medium uppercase">
            Assigned to this partner
          </p>
          {(assigned.data ?? []).length === 0 ? (
            <p className="text-muted-foreground">
              Nothing yet. Open an account or contact and add this partner under
              Partner access.
            </p>
          ) : (
            <ul className="space-y-1">
              {(assigned.data ?? []).map((a) => (
                <li key={a.id}>
                  <Link
                    className="hover:underline"
                    href={
                      a.account_id
                        ? `/a/crm/accounts/${a.account_id}`
                        : `/a/crm/contacts/${a.contact_id}`
                    }
                  >
                    {a.name}
                  </Link>
                  <span className="text-muted-foreground">
                    {" "}
                    · {a.account_id ? "Account" : "Contact"}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
        <Button
          variant="ghost"
          size="sm"
          className="text-muted-foreground"
          disabled={unmake.isPending}
          onClick={() =>
            unmake.mutate(accountId, {
              onSuccess: () =>
                toast.success(
                  "No longer a partner company. Its people are members again; assignments are kept.",
                ),
              onError: (err) => toast.error(messageOf(err)),
            })
          }
        >
          Stop being a partner
        </Button>
      </CardContent>
    </Card>
  );
}

function PartnerAccessCard({
  object,
  id,
  name,
}: {
  object: "account" | "contact";
  id: string;
  name: string;
}) {
  const companies = usePartnerCompanies();
  const assigned = useRecordAssignments(object, id);
  const assign = useAssignPartner();
  const unassign = useUnassignPartner();
  const make = useMakePartner();
  const [pick, setPick] = useState<string>("");
  const byId = new Map((companies.data ?? []).map((c) => [c.id, c]));
  const assignedOrgs = new Set(
    (assigned.data ?? []).map((a) => a.partner_org_id),
  );
  const available = (companies.data ?? []).filter(
    (c) => !assignedOrgs.has(c.id),
  );
  const target = object === "account" ? { accountId: id } : { contactId: id };
  return (
    <Card variant="framed">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Handshake className="size-4" />
          Partner access
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        {(assigned.data ?? []).length === 0 ? (
          <p className="text-muted-foreground">
            No partner works on {name}.{" "}
            {object === "account"
              ? "Partners you add see this account, its contacts, deals, cases, tasks and notes."
              : "Partners you add see this contact and what's linked to it."}
          </p>
        ) : (
          <ul className="space-y-1">
            {(assigned.data ?? []).map((a) => (
              <li
                key={a.id}
                className="flex items-center justify-between gap-2"
              >
                <span className="truncate">
                  {byId.get(a.partner_org_id)?.name ?? "Partner"}
                </span>
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-7"
                  aria-label="Remove partner access"
                  onClick={() =>
                    unassign.mutate(
                      { org: a.partner_org_id, ...target },
                      { onError: (err) => toast.error(messageOf(err)) },
                    )
                  }
                >
                  <Trash2 className="size-3.5" />
                </Button>
              </li>
            ))}
          </ul>
        )}
        {available.length > 0 ? (
          <div className="flex gap-2">
            <Select value={pick} onValueChange={setPick}>
              <SelectTrigger className="flex-1" size="sm">
                <SelectValue placeholder="Add a partner…" />
              </SelectTrigger>
              <SelectContent>
                {available.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              size="sm"
              disabled={!pick || assign.isPending}
              onClick={() =>
                assign.mutate(
                  { org: pick, ...target },
                  {
                    onSuccess: () => setPick(""),
                    onError: (err) => toast.error(messageOf(err)),
                  },
                )
              }
            >
              Add
            </Button>
          </div>
        ) : (companies.data ?? []).length === 0 ? (
          <p className="text-muted-foreground text-xs">
            No partner companies yet. Open a partner&apos;s account and make it
            a partner company.
          </p>
        ) : null}
        {object === "account" && (assigned.data ?? []).length === 0 ? (
          <Button
            variant="outline"
            size="sm"
            disabled={make.isPending}
            onClick={() =>
              make.mutate(
                { accountId: id },
                {
                  onSuccess: () =>
                    toast.success(
                      `${name} is now a partner company. Invite its owner.`,
                    ),
                  onError: (err) => toast.error(messageOf(err)),
                },
              )
            }
          >
            Make {name} a partner company
          </Button>
        ) : null}
      </CardContent>
    </Card>
  );
}
