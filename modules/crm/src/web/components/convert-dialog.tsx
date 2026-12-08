"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { cn } from "@acme/ui";
import { Button } from "@acme/ui/button";
import { Checkbox } from "@acme/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@acme/ui/dialog";
import { Input } from "@acme/ui/input";
import { Label } from "@acme/ui/label";
import { RadioGroup, RadioGroupItem } from "@acme/ui/radio-group";
import { toast } from "@acme/ui/toast";

import type { CrmRow } from "../../hooks/use-crm";
import type { FieldDef } from "../../registry";
import { str } from "../../data/format";
import {
  messageOf,
  useConvertLead,
  useLookupSearch,
  usePicklists,
  useRelatedList,
  useUserId,
} from "../../hooks/use-crm";
import { recordHref } from "../../registry";
import { FieldInput } from "./fields";
import { SectionBar } from "./primitives";

const ACCOUNT_LOOKUP: FieldDef = {
  column: "account",
  sfApiName: "AccountId",
  label: "Account",
  type: "lookup",
  lookup: "account",
  section: "",
};
const CONTACT_LOOKUP: FieldDef = {
  column: "contact",
  sfApiName: "ContactId",
  label: "Contact",
  type: "lookup",
  lookup: "contact",
  section: "",
};
const OWNER: FieldDef = {
  column: "owner_id",
  sfApiName: "OwnerId",
  label: "Record Owner",
  type: "user",
  section: "",
};
const STATUS: FieldDef = {
  column: "status",
  sfApiName: "Status",
  label: "Converted Status",
  type: "picklist",
  picklistField: "status",
  required: true,
  section: "",
};

export function ConvertLeadDialog({
  lead,
  open,
  onOpenChange,
}: {
  lead: CrmRow;
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const router = useRouter();
  const userId = useUserId();
  const picklists = usePicklists();
  const convert = useConvertLead();
  const company = str(lead.company, "");
  const matches = useLookupSearch("account", company, open && !!company);
  const tasks = useRelatedList("task", "lead_id", lead.id, { limit: 1 });
  const notes = useRelatedList("note", "lead_id", lead.id, { limit: 1 });

  const [accountModeState, setAccountMode] = useState<
    "new" | "existing" | null
  >(null);
  const [accountName, setAccountName] = useState(company);
  const [accountIdState, setAccountId] = useState<unknown>(null);
  const [contactMode, setContactMode] = useState<"new" | "existing">("new");
  const [contactId, setContactId] = useState<unknown>(null);
  const [oppName, setOppName] = useState(company);
  const [noOpp, setNoOpp] = useState(false);
  const [owner, setOwner] = useState<unknown>(lead.owner_id ?? userId);
  const converted = picklists
    .get("lead", "status")
    .filter((v) => v.is_converted);
  const [statusState, setStatus] = useState<unknown>(null);
  const status = statusState ?? converted[0]?.value ?? null;
  // A same-name account is the default choice until the user picks.
  const exact = (matches.data ?? []).find(
    (a) => str(a.name).toLowerCase() === company.toLowerCase(),
  );
  const accountMode = accountModeState ?? (exact ? "existing" : "new");
  const accountId = accountIdState ?? exact?.id ?? null;

  const moving = [
    tasks.data?.count
      ? `${tasks.data.count} ${tasks.data.count === 1 ? "task" : "tasks"}`
      : null,
    notes.data?.count
      ? `${notes.data.count} ${notes.data.count === 1 ? "note" : "notes"}`
      : null,
  ].filter(Boolean);

  const submit = () =>
    convert.mutate(
      {
        lead: lead.id,
        accountId:
          accountMode === "existing" ? (accountId as string | null) : null,
        accountName: accountMode === "new" ? accountName : undefined,
        contactId:
          contactMode === "existing" ? (contactId as string | null) : null,
        createOpportunity: !noOpp,
        opportunityName: oppName,
        owner: owner as string | null,
        status: status as string | null,
      },
      {
        onSuccess: (res) => {
          toast.success(`${str(lead.name)} was converted.`);
          onOpenChange(false);
          router.push(
            recordHref(
              res.opportunity_id ? "opportunity" : "contact",
              res.opportunity_id ?? res.contact_id,
            ),
          );
        },
        onError: (e) => toast.error(messageOf(e)),
      },
    );

  const disabled =
    convert.isPending ||
    (accountMode === "existing" && !accountId) ||
    (accountMode === "new" && !accountName.trim()) ||
    (contactMode === "existing" && !contactId) ||
    (!noOpp && !oppName.trim());

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[90vh] flex-col gap-0 p-0 sm:max-w-2xl">
        <DialogHeader className="border-b px-6 pt-5 pb-3 text-center sm:text-center">
          <DialogTitle>Convert Lead</DialogTitle>
          <DialogDescription>
            {str(lead.name)} · {company}
          </DialogDescription>
        </DialogHeader>
        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-6 py-4">
          <SectionBar>Account</SectionBar>
          <ChoicePair
            mode={accountMode}
            setMode={setAccountMode}
            name="crm-convert-account"
            create={
              <Input
                aria-label="New account name"
                value={accountName}
                onChange={(e) => setAccountName(e.target.value)}
              />
            }
            existing={
              <>
                <FieldInput
                  object="contact"
                  fd={ACCOUNT_LOOKUP}
                  value={accountId}
                  onChange={setAccountId}
                />
                <p className="text-muted-foreground mt-2 text-xs">
                  {exact
                    ? "1 matching account found by name."
                    : "No account with this name yet."}
                </p>
              </>
            }
          />
          <SectionBar>Contact</SectionBar>
          <ChoicePair
            mode={contactMode}
            setMode={setContactMode}
            name="crm-convert-contact"
            create={
              <Input aria-label="New contact" value={str(lead.name)} readOnly />
            }
            existing={
              <FieldInput
                object="contact"
                fd={CONTACT_LOOKUP}
                value={contactId}
                onChange={setContactId}
              />
            }
          />
          <SectionBar>Opportunity</SectionBar>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="crm-convert-opp">Opportunity Name</Label>
              <Input
                id="crm-convert-opp"
                value={oppName}
                disabled={noOpp}
                onChange={(e) => setOppName(e.target.value)}
              />
            </div>
            <label className="flex items-center gap-2 text-sm">
              <Checkbox
                checked={noOpp}
                onCheckedChange={(v) => setNoOpp(v === true)}
              />
              Don&apos;t create an opportunity upon conversion
            </label>
          </div>
          <div className="grid gap-4 border-t pt-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>
                <span className="text-destructive mr-0.5">*</span>Record Owner
              </Label>
              <FieldInput
                object="lead"
                fd={OWNER}
                value={owner}
                onChange={setOwner}
              />
            </div>
            <div className="space-y-1.5">
              <Label>
                <span className="text-destructive mr-0.5">*</span>Converted
                Status
              </Label>
              <FieldInput
                object="lead"
                fd={{
                  ...STATUS,
                  picklistField: undefined,
                  options: converted.map((c) => c.value),
                }}
                value={status}
                onChange={setStatus}
              />
            </div>
          </div>
          <p className="text-muted-foreground text-xs">
            {moving.length
              ? `${moving.join(" and ")} move to the contact. `
              : ""}
            The lead closes as {str(status, "Qualified")}.
          </p>
        </div>
        <DialogFooter className="border-t px-6 py-3">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={disabled}>
            {convert.isPending ? "Converting…" : "Convert"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ChoicePair({
  mode,
  setMode,
  name,
  create,
  existing,
}: {
  mode: "new" | "existing";
  setMode: (m: "new" | "existing") => void;
  name: string;
  create: React.ReactNode;
  existing: React.ReactNode;
}) {
  return (
    <RadioGroup
      value={mode}
      onValueChange={(v) => setMode(v as "new" | "existing")}
      className="grid gap-3 sm:grid-cols-2"
      name={name}
    >
      {(["new", "existing"] as const).map((m) => (
        <div
          key={m}
          className={cn(
            "space-y-3 rounded-lg border p-3",
            mode === m && "ring-primary/40 border-primary ring-2",
          )}
          onClick={() => setMode(m)}
        >
          <label className="flex items-center gap-2 text-sm font-medium">
            <RadioGroupItem value={m} />
            {m === "new" ? "Create New" : "Choose Existing"}
          </label>
          <div className={cn(mode !== m && "pointer-events-none opacity-50")}>
            {m === "new" ? create : existing}
          </div>
        </div>
      ))}
    </RadioGroup>
  );
}
