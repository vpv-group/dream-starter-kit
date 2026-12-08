"use client";

import type { LucideIcon } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRightLeft,
  Calendar,
  Check,
  ChevronDown,
  ChevronRight,
  CircleDollarSign,
  Clock,
  ExternalLink,
  Globe,
  Info,
  Link2,
  ListTodo,
  MoreHorizontal,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  User,
  UserRoundCheck,
  X,
} from "lucide-react";

import { cn } from "@acme/ui";
import { Alert, AlertDescription } from "@acme/ui/alert";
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
  CardFooter,
  CardHeader,
  CardTitle,
} from "@acme/ui/card";
import { Checkbox } from "@acme/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@acme/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@acme/ui/dropdown-menu";
import { Label } from "@acme/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@acme/ui/select";
import { Skeleton } from "@acme/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@acme/ui/tabs";
import { toast } from "@acme/ui/toast";

import type { CrmRow, PicklistValue } from "../../hooks/use-crm";
import type { CrmObjectKey, FieldDef } from "../../registry";
import type { NoteLinks } from "../components/note-sheet";
import {
  formatCurrency,
  formatDate,
  formatDateTime,
  relativeDay,
  str,
  todayIso,
  websiteHref,
} from "../../data/format";
import { markdownPreview } from "../../data/markdown";
import {
  memberName,
  messageOf,
  recordLinkHref,
  useAddAssociation,
  useAssociations,
  useCompleteTask,
  useCrmDb,
  useDeleteRecords,
  useLookupTitles,
  useMarkViewed,
  useMembers,
  useObjectFields,
  usePicklists,
  useRecord,
  useRecordLinks,
  useRelatedList,
  useRemoveAssociation,
  useSaveRecord,
  useTimeline,
  useWorkspace,
  useWorkspaceStatus,
} from "../../hooks/use-crm";
import {
  ASSOC_OBJECTS,
  CRM_OBJECTS,
  listHref,
  recordHref,
  sectionsFor,
} from "../../registry";
import { CaseFeed } from "../components/case-feed";
import { ConvertLeadDialog } from "../components/convert-dialog";
import { FieldInput, FieldValue, fieldValue } from "../components/fields";
import { NoteSheet } from "../components/note-sheet";
import { PartnerPanel } from "../components/partner-panel";
import {
  EmptyState,
  ErrorAlert,
  IconChip,
  OBJECT_ICONS,
  ToneBadge,
} from "../components/primitives";
import { RecordFormDialog } from "../components/record-form";
import { Timeline } from "../components/timeline";

/** Column on activities pointing at this object. */
export const ACTIVITY_LINK: Partial<
  Record<
    CrmObjectKey,
    "account_id" | "contact_id" | "lead_id" | "opportunity_id"
  >
> = {
  account: "account_id",
  contact: "contact_id",
  lead: "lead_id",
  opportunity: "opportunity_id",
};

const RELATED: Partial<
  Record<
    CrmObjectKey,
    { object: CrmObjectKey; column: string; order?: string }[]
  >
> = {
  account: [
    { object: "contact", column: "account_id", order: "created_at" },
    { object: "opportunity", column: "account_id", order: "close_date" },
    { object: "case", column: "account_id", order: "created_at" },
  ],
  contact: [
    { object: "opportunity", column: "contact_id", order: "close_date" },
    { object: "case", column: "contact_id", order: "created_at" },
  ],
  opportunity: [
    { object: "case", column: "opportunity_id", order: "created_at" },
  ],
};

export function CrmRecordView({
  object,
  id,
}: {
  object: CrmObjectKey;
  id: string;
}) {
  const def = CRM_OBJECTS[object];
  const router = useRouter();
  const record = useRecord(object, id);
  const markViewed = useMarkViewed();
  const status = useWorkspaceStatus();
  const workspace = useWorkspace();
  const currency = workspace.data?.currency_iso_code ?? "USD";
  const canWrite = status.data?.role !== "read_only";
  const [editing, setEditing] = useState(false);
  const [converting, setConverting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [tab, setTab] = useState(object === "case" ? "feed" : "overview");
  const del = useDeleteRecords(object);
  const recordLinks = useRecordLinks(object);

  useEffect(() => {
    if (record.data) markViewed.mutate({ object, id });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [record.data?.id]);

  if (record.isLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-16 w-96" />
        <Skeleton className="h-10" />
        <div className="grid gap-6 lg:grid-cols-3">
          <Skeleton className="h-[480px]" />
          <Skeleton className="h-[480px] lg:col-span-2" />
        </div>
      </div>
    );
  }
  if (record.isError)
    return (
      <ErrorAlert
        title={`We couldn't load this ${def.label.toLowerCase()}.`}
        error={record.error}
        onRetry={() => void record.refetch()}
      />
    );
  const row = record.data;
  if (!row || row.deleted_at) {
    return (
      <EmptyState
        icon={OBJECT_ICONS[object]}
        title={`${def.label} not found`}
        description="It may have been deleted, merged or you may not have access to it."
      >
        <Button variant="outline" asChild>
          <Link href={listHref(object)}>Back to {def.plural}</Link>
        </Button>
      </EmptyState>
    );
  }

  const title = str(row[def.titleField], "Untitled");
  const Icon = OBJECT_ICONS[object];
  const linkCol = ACTIVITY_LINK[object];
  const noteLinks: NoteLinks = linkCol ? { [linkCol]: id } : {};

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-5">
      <div className="flex items-center justify-between gap-2">
        <Button variant="ghost" size="sm" asChild>
          <Link href={listHref(object)}>
            <ArrowLeft />
            {def.plural}
          </Link>
        </Button>
        <div className="flex items-center gap-2">
          {canWrite ? (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setEditing(true)}
            >
              <Pencil />
              Edit
            </Button>
          ) : null}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="outline"
                size="icon"
                className="size-8"
                aria-label="More actions"
              >
                <MoreHorizontal />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem
                onSelect={() => {
                  void navigator.clipboard.writeText(window.location.href);
                  toast.success("Link copied.");
                }}
              >
                <Link2 />
                Copy link
              </DropdownMenuItem>
              {recordLinks.map((l) => {
                const href = recordLinkHref(l, object, id);
                return href ? (
                  <DropdownMenuItem key={l.id} asChild>
                    <Link href={href}>
                      <ExternalLink />
                      {l.label}
                    </Link>
                  </DropdownMenuItem>
                ) : null;
              })}
              {canWrite ? (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    className="text-destructive"
                    onSelect={() => setDeleting(true)}
                  >
                    <Trash2 />
                    Delete
                  </DropdownMenuItem>
                </>
              ) : null}
            </DropdownMenuContent>
          </DropdownMenu>
          {object === "lead" && !row.is_converted && canWrite ? (
            <Button size="sm" onClick={() => setConverting(true)}>
              <ArrowRightLeft />
              Convert
            </Button>
          ) : null}
        </div>
      </div>

      <div className="flex items-start gap-3">
        <IconChip icon={Icon} size="lg" />
        <div className="min-w-0 flex-1">
          <div className="text-muted-foreground text-xs">
            {def.label}
            <Eyebrow object={object} row={row} />
          </div>
          <h1 className="flex flex-wrap items-center gap-2 text-2xl font-semibold tracking-tight">
            <span className="truncate">{title}</span>
            {row.linked_user_id || row.linked_org_id ? (
              <Badge variant="info" className="h-5 rounded-full">
                <UserRoundCheck className="size-3" />
                Signed up
              </Badge>
            ) : null}
            {row.account_deleted ? (
              <Badge variant="outline">Product account deleted</Badge>
            ) : null}
            {row.is_converted ? (
              <Badge variant="success">Converted</Badge>
            ) : null}
            {row.is_sample ? <Badge variant="outline">Sample</Badge> : null}
          </h1>
        </div>
      </div>

      {def.pathField && !row.is_converted ? (
        <RecordPath
          object={object}
          row={row}
          canWrite={canWrite}
          onConvert={() => setConverting(true)}
        />
      ) : null}

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="grid min-w-0 content-start gap-5">
          <DetailsCard
            object={object}
            row={row}
            currency={currency}
            canWrite={canWrite}
          />
          {object === "account" || object === "contact" ? (
            <PartnerPanel object={object} id={id} name={title} />
          ) : null}
        </div>
        <div className="min-w-0 lg:col-span-2">
          <Tabs value={tab} onValueChange={setTab}>
            <TabsList
              variant="line"
              className="mb-4 w-full justify-start overflow-x-auto border-b"
            >
              {object === "case" ? (
                <TabsTrigger value="feed" className="flex-none">
                  Feed
                </TabsTrigger>
              ) : null}
              <TabsTrigger value="overview" className="flex-none">
                Overview
              </TabsTrigger>
              <TabsTrigger value="activity" className="flex-none">
                Activity
              </TabsTrigger>
              {linkCol ? (
                <TabsTrigger value="notes" className="flex-none">
                  Notes
                </TabsTrigger>
              ) : null}
              {linkCol ? (
                <TabsTrigger value="tasks" className="flex-none">
                  Tasks
                </TabsTrigger>
              ) : null}
              {linkCol ? (
                <TabsTrigger value="related" className="flex-none">
                  Related
                </TabsTrigger>
              ) : null}
            </TabsList>
            {object === "case" ? (
              <TabsContent value="feed">
                <CaseFeed caseId={id} canWrite={canWrite} />
              </TabsContent>
            ) : null}
            <TabsContent value="overview" className="space-y-5">
              <Highlights object={object} row={row} currency={currency} />
              {object === "lead" ? <LeadAccountHint row={row} /> : null}
              {linkCol ? (
                <div className="grid gap-5 md:grid-cols-2">
                  <TasksCard
                    object={object}
                    id={id}
                    canWrite={canWrite}
                    compact
                  />
                  <NotesCard
                    id={id}
                    column={linkCol}
                    links={noteLinks}
                    canWrite={canWrite}
                    compact
                  />
                </div>
              ) : null}
              <Card variant="framed">
                <CardHeader>
                  <CardTitle>Activity</CardTitle>
                  <CardAction>
                    <Button
                      variant="link"
                      size="sm"
                      className="h-auto p-0"
                      onClick={() => setTab("activity")}
                    >
                      View all
                    </Button>
                  </CardAction>
                </CardHeader>
                <CardContent className="py-1">
                  <Timeline object={object} id={id} limit={6} dense />
                </CardContent>
              </Card>
            </TabsContent>
            <TabsContent value="activity">
              <Card variant="framed">
                <CardContent>
                  <Timeline object={object} id={id} limit={200} filterable />
                </CardContent>
              </Card>
            </TabsContent>
            {linkCol ? (
              <>
                <TabsContent value="notes">
                  <NotesCard
                    id={id}
                    column={linkCol}
                    links={noteLinks}
                    canWrite={canWrite}
                  />
                </TabsContent>
                <TabsContent value="tasks">
                  <TasksCard object={object} id={id} canWrite={canWrite} />
                </TabsContent>
                <TabsContent value="related" className="space-y-5">
                  {(RELATED[object] ?? []).map((r) => (
                    <RelatedCard
                      key={r.object}
                      parentId={id}
                      child={r.object}
                      column={r.column}
                      order={r.order}
                      currency={currency}
                      canWrite={canWrite}
                    />
                  ))}
                  <AssociationsCard
                    object={object}
                    id={id}
                    canWrite={canWrite}
                  />
                </TabsContent>
              </>
            ) : null}
          </Tabs>
        </div>
      </div>

      {editing ? (
        <RecordFormDialog
          object={object}
          record={row}
          open
          onOpenChange={setEditing}
        />
      ) : null}
      {object === "lead" ? (
        <ConvertLeadDialog
          lead={row}
          open={converting}
          onOpenChange={setConverting}
        />
      ) : null}
      <AlertDialog open={deleting} onOpenChange={setDeleting}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete &quot;{title}&quot;?</AlertDialogTitle>
            <AlertDialogDescription>
              It moves to the Recycle Bin, where an admin can restore it for 30
              days.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive hover:bg-destructive/90 text-white"
              onClick={() =>
                del.mutate([id], {
                  onSuccess: () => {
                    toast.success(`Deleted "${title}".`);
                    router.push(listHref(object));
                  },
                  onError: (e) => toast.error(messageOf(e)),
                })
              }
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function Eyebrow({ object, row }: { object: CrmObjectKey; row: CrmRow }) {
  const accountId =
    object === "opportunity" || object === "contact" || object === "case"
      ? (row.account_id as string | null)
      : null;
  const titles = useLookupTitles("account", [accountId]);
  if (object === "lead") {
    const bits = [row.title, row.company].filter(Boolean).map(String);
    return bits.length ? <> · {bits.join(", ")}</> : null;
  }
  if (object === "account" && row.type) return <> · {str(row.type)}</>;
  const caseNumber =
    object === "case" && row.case_number ? ` · #${str(row.case_number)}` : "";
  if (object === "case" && !accountId)
    return caseNumber ? <>{caseNumber}</> : null;
  if (accountId) {
    return (
      <>
        {caseNumber}
        {" · "}
        <Link
          href={recordHref("account", accountId)}
          className="text-link hover:underline"
        >
          {titles.get(accountId) ?? "…"}
        </Link>
      </>
    );
  }
  return null;
}

// ---------------------------------------------------------------------------
// Path
// ---------------------------------------------------------------------------

function RecordPath({
  object,
  row,
  canWrite,
  onConvert,
}: {
  object: CrmObjectKey;
  row: CrmRow;
  canWrite: boolean;
  onConvert: () => void;
}) {
  const picklists = usePicklists();
  const save = useSaveRecord(object);
  const field = CRM_OBJECTS[object].pathField ?? "";
  const current = str(row[field], "");
  let steps: PicklistValue[] = picklists.get(object, field, {
    pipelineId: row.pipeline_id as string | null,
  });
  if (object === "lead")
    steps = [
      ...steps,
      {
        ...(steps[0] ?? ({} as PicklistValue)),
        value: "__converted",
        label: "Converted",
        tone: "success",
        is_converted: true,
        is_closed: true,
        is_won: true,
      },
    ];
  const closedWon = steps.filter((s) => s.is_closed);
  const openSteps = steps.filter((s) => !s.is_closed);
  const display: (
    PicklistValue | { value: "__closed"; label: string; tone: string }
  )[] =
    object === "opportunity"
      ? [
          ...openSteps,
          closedWon.find((s) => s.value === current) ?? {
            value: "__closed",
            label: "Closed",
            tone: "neutral",
          },
        ]
      : steps;
  const idx = display.findIndex((s) => s.value === current);
  const [selected, setSelected] = useState<string | null>(null);
  const [closing, setClosing] = useState(false);
  const target = selected && selected !== current ? selected : null;
  const next = display[idx + 1];

  const apply = (value: string) =>
    save.mutate(
      { id: row.id, values: { [field]: value } },
      {
        onSuccess: () => {
          toast.success(
            `${CRM_OBJECTS[object].fields.find((f) => f.column === field)?.label ?? "Stage"} changed to ${value}.`,
          );
          setSelected(null);
        },
        onError: (e) => toast.error(messageOf(e)),
      },
    );

  const action = () => {
    const v = target ?? next?.value;
    if (!v) return;
    if (v === "__closed") setClosing(true);
    else if (v === "__converted") onConvert();
    else apply(v);
  };

  const label = target
    ? target === "__closed"
      ? "Select Closed Stage"
      : target === "__converted"
        ? "Convert"
        : `Mark as Current ${object === "lead" || object === "case" ? "Status" : "Stage"}`
    : object === "lead" || object === "case"
      ? "Mark Status as Complete"
      : "Mark Stage as Complete";

  return (
    <div className="flex flex-col gap-3 md:flex-row md:items-center">
      <ol
        className="flex min-w-0 flex-1 overflow-x-auto"
        aria-label={object === "lead" ? "Lead status" : "Stage"}
      >
        {display.map((s, i) => {
          const done = i < idx;
          const isCurrent = i === idx;
          const lost = isCurrent && "is_won" in s && s.is_closed && !s.is_won;
          return (
            <li key={s.value} className="min-w-28 flex-1">
              <button
                type="button"
                disabled={!canWrite}
                onClick={() => setSelected(s.value)}
                aria-current={isCurrent ? "step" : undefined}
                className={cn(
                  "relative flex h-9 w-full items-center justify-center gap-1.5 px-6 text-sm font-medium transition-colors [clip-path:polygon(0_0,calc(100%-12px)_0,100%_50%,calc(100%-12px)_100%,0_100%,12px_50%)] first:[clip-path:polygon(0_0,calc(100%-12px)_0,100%_50%,calc(100%-12px)_100%,0_100%)]",
                  done && "bg-success-subtle text-success",
                  isCurrent && !lost && "bg-primary text-primary-foreground",
                  lost && "bg-destructive-subtle text-destructive",
                  !done &&
                    !isCurrent &&
                    "bg-muted text-muted-foreground hover:bg-muted/70",
                  selected === s.value &&
                    !isCurrent &&
                    "ring-primary ring-2 ring-inset",
                  i === 0 && "rounded-l-md",
                  i === display.length - 1 && "rounded-r-md",
                )}
              >
                {done ? <Check className="size-3.5" /> : null}
                <span className="truncate">{s.label}</span>
              </button>
            </li>
          );
        })}
      </ol>
      {canWrite && (target || next) ? (
        <Button onClick={action} disabled={save.isPending} className="shrink-0">
          <Check />
          {label}
        </Button>
      ) : null}
      {canWrite && object === "lead" && !target && !next ? (
        <Button onClick={onConvert} className="shrink-0">
          <ArrowRightLeft />
          Convert
        </Button>
      ) : null}
      {closing ? (
        <CloseStageDialog
          stages={closedWon}
          onClose={() => setClosing(false)}
          onPick={(v) => {
            setClosing(false);
            apply(v);
          }}
        />
      ) : null}
    </div>
  );
}

function CloseStageDialog({
  stages,
  onClose,
  onPick,
}: {
  stages: PicklistValue[];
  onClose: () => void;
  onPick: (v: string) => void;
}) {
  const [v, setV] = useState(stages[0]?.value ?? "");
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Close this opportunity</DialogTitle>
          <DialogDescription>Pick how it closed.</DialogDescription>
        </DialogHeader>
        <Label>Stage</Label>
        <Select value={v} onValueChange={setV}>
          <SelectTrigger className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {stages.map((s) => (
              <SelectItem key={s.value} value={s.value}>
                {s.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={() => onPick(v)} disabled={!v}>
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Details (inline edit)
// ---------------------------------------------------------------------------

function DetailsCard({
  object,
  row,
  currency,
  canWrite,
}: {
  object: CrmObjectKey;
  row: CrmRow;
  currency: string;
  canWrite: boolean;
}) {
  const fields = useObjectFields(object);
  const [showAll, setShowAll] = useState(false);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const shown = showAll
    ? fields
    : fields.filter(
        (f) =>
          f.quickCreate === true ||
          f.highlight === true ||
          f.required === true ||
          f.column === "owner_id" ||
          f.column === "description",
      );
  const sections = sectionsFor(object, shown).filter((s) =>
    shown.some((f) => f.section === s),
  );
  return (
    <Card variant="framed" className="self-start">
      <CardHeader>
        <CardTitle>Details</CardTitle>
        <CardAction className="text-muted-foreground text-xs">
          {canWrite ? "Click a value to edit" : null}
        </CardAction>
      </CardHeader>
      <CardContent className="space-y-3 p-2">
        {sections.map((section) => {
          const open = !collapsed.has(section);
          return (
            <div key={section}>
              <button
                type="button"
                className="text-muted-foreground hover:text-foreground flex w-full items-center gap-1 px-2 py-1 text-xs font-semibold"
                aria-expanded={open}
                onClick={() => {
                  const next = new Set(collapsed);
                  if (open) next.add(section);
                  else next.delete(section);
                  setCollapsed(next);
                }}
              >
                {open ? (
                  <ChevronDown className="size-3.5" />
                ) : (
                  <ChevronRight className="size-3.5" />
                )}
                {section}
              </button>
              {open ? (
                <dl>
                  {shown
                    .filter((f) => f.section === section)
                    .map((f) => (
                      <DetailRow
                        key={f.column}
                        object={object}
                        row={row}
                        fd={f}
                        currency={currency}
                        canWrite={canWrite && !f.readOnly}
                      />
                    ))}
                </dl>
              ) : null}
            </div>
          );
        })}
        {object !== "task" && object !== "note" && row.sf_id ? (
          <dl>
            <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-2 px-2 py-1.5 text-sm">
              <dt className="text-muted-foreground">Salesforce Id</dt>
              <dd className="font-mono text-xs">{str(row.sf_id)}</dd>
            </div>
          </dl>
        ) : null}
      </CardContent>
      <CardFooter className="justify-between">
        <Button
          variant="link"
          size="sm"
          className="h-auto p-0"
          onClick={() => setShowAll(!showAll)}
        >
          {showAll ? "Show fewer fields" : `Show all ${fields.length} fields`}
        </Button>
        <span className="text-muted-foreground text-xs">
          Updated {formatDate(str(row.updated_at), true)}
        </span>
      </CardFooter>
    </Card>
  );
}

function DetailRow({
  object,
  row,
  fd,
  currency,
  canWrite,
}: {
  object: CrmObjectKey;
  row: CrmRow;
  fd: FieldDef;
  currency: string;
  canWrite: boolean;
}) {
  const save = useSaveRecord(object);
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState<unknown>(null);
  const current = fieldValue(row, fd);
  const start = () => {
    setValue(current ?? null);
    setEditing(true);
  };
  const commit = () => {
    const v = value === "" ? null : value;
    if (fd.required && (v === null || v === undefined)) {
      toast.error(`${fd.label} is required.`);
      return;
    }
    const custom = fd.custom ? { [fd.column]: v } : undefined;
    save.mutate(
      {
        id: row.id,
        values: fd.custom ? {} : { [fd.column]: v },
        custom,
        previousCustom:
          (row.custom_fields as Record<string, unknown> | undefined) ?? {},
      },
      {
        onSuccess: () => setEditing(false),
        onError: (e) => toast.error(messageOf(e)),
      },
    );
  };
  return (
    <div
      className={cn(
        "group grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] items-start gap-2 rounded-md px-2 py-1.5 text-sm",
        editing && "bg-muted/60",
        canWrite && !editing && "hover:bg-muted/40",
      )}
    >
      <dt className="text-muted-foreground pt-0.5">{fd.label}</dt>
      <dd className="min-w-0">
        {editing ? (
          <div
            className="flex flex-col gap-2"
            onKeyDown={(e) => {
              if (e.key === "Escape") setEditing(false);
              if (
                e.key === "Enter" &&
                fd.type !== "long_text" &&
                (e.target as HTMLElement).tagName === "INPUT"
              ) {
                e.preventDefault();
                commit();
              }
            }}
          >
            <FieldInput
              object={object}
              fd={fd}
              value={value}
              onChange={setValue}
              autoFocus
              pipelineId={row.pipeline_id as string | null}
            />
            <div className="flex gap-1">
              <Button
                size="sm"
                className="h-7"
                onClick={commit}
                disabled={save.isPending}
              >
                Save
              </Button>
              <Button
                size="sm"
                variant="ghost"
                className="h-7"
                onClick={() => setEditing(false)}
              >
                Cancel
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex items-start gap-1">
            <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
              {current === null || current === undefined || current === "" ? (
                canWrite ? (
                  <button
                    type="button"
                    className="text-muted-foreground hover:text-foreground"
                    onClick={start}
                  >
                    Set {fd.label}
                  </button>
                ) : (
                  <span className="text-muted-foreground">—</span>
                )
              ) : (
                <FieldValue
                  object={object}
                  fd={fd}
                  value={current}
                  currency={currency}
                />
              )}
            </div>
            {canWrite ? (
              <Button
                variant="ghost"
                size="icon"
                className="size-6 opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
                aria-label={`Edit ${fd.label}`}
                onClick={start}
              >
                <Pencil className="size-3" />
              </Button>
            ) : null}
          </div>
        )}
      </dd>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Highlights
// ---------------------------------------------------------------------------

interface Tile {
  label: string;
  value: React.ReactNode;
  meta?: React.ReactNode;
  icon: LucideIcon;
}

function HighlightTile({ t }: { t: Tile }) {
  return (
    <div className="bg-card ring-foreground/5 rounded-lg p-3 shadow-2xs ring-1">
      <div className="text-muted-foreground flex items-center justify-between text-xs">
        {t.label}
        <t.icon className="size-3.5" />
      </div>
      <div className="mt-1 truncate text-sm font-medium">{t.value}</div>
      {t.meta ? (
        <div className="text-muted-foreground mt-0.5 truncate text-xs">
          {t.meta}
        </div>
      ) : null}
    </div>
  );
}

export function Highlights({
  object,
  row,
  currency,
  compact = false,
}: {
  object: CrmObjectKey;
  row: CrmRow;
  currency: string;
  compact?: boolean;
}) {
  const tiles = useHighlightTiles(object, row, currency);
  return (
    <Card variant="framed" size={compact ? "sm" : "default"}>
      {!compact ? (
        <CardHeader>
          <CardTitle>Highlights</CardTitle>
        </CardHeader>
      ) : null}
      <CardContent
        className={cn(
          "grid gap-2 bg-transparent p-0 shadow-none ring-0",
          compact ? "grid-cols-2" : "sm:grid-cols-2 xl:grid-cols-3",
        )}
      >
        {tiles.map((t) => (
          <HighlightTile key={t.label} t={t} />
        ))}
      </CardContent>
    </Card>
  );
}

function useHighlightTiles(
  object: CrmObjectKey,
  row: CrmRow,
  currency: string,
): Tile[] {
  const today = todayIso();
  const members = useMembers();
  const linkCol = ACTIVITY_LINK[object] ?? "account_id";
  const tasks = useRelatedList("task", linkCol, row.id, {
    limit: 20,
    order: "activity_date",
    asc: true,
  });
  const timeline = useTimeline(object, row.id, 1);
  const opps = useRelatedList(
    "opportunity",
    "account_id",
    object === "account" ? row.id : "",
    { limit: 200 },
  );
  const people = useRelatedList(
    "contact",
    "account_id",
    object === "account" ? row.id : "",
    { limit: 200 },
  );
  const lookups = useLookupTitles("contact", [row.contact_id as string | null]);
  const accountTitles = useLookupTitles("account", [
    row.account_id as string | null,
  ]);
  const nextTask = (tasks.data?.rows ?? []).find((t) => !t.is_closed);
  const last = timeline.data?.[0];
  const owner = (id: unknown) => memberName(members.byId.get(str(id)));
  const common: Tile[] = [
    {
      label: "Next due task",
      icon: ListTodo,
      value: nextTask ? str(nextTask.subject) : "No open tasks",
      meta: nextTask
        ? `${nextTask.activity_date ? relativeDay(str(nextTask.activity_date), today) : "No due date"} · ${owner(nextTask.owner_id)}`
        : null,
    },
    {
      label: "Last activity",
      icon: Clock,
      value: last ? (last.title ?? last.kind) : "None yet",
      meta: last ? relativeDay(last.occurred_at.slice(0, 10), today) : null,
    },
  ];
  switch (object) {
    case "opportunity":
      return [
        ...common,
        {
          label: "Expected Revenue",
          icon: CircleDollarSign,
          value:
            formatCurrency(row.expected_revenue as number, currency, {
              cents: true,
            }) || "—",
          meta: `Amount × ${str(row.probability ?? 0)}%`,
        },
        {
          label: "Close Date",
          icon: Calendar,
          value: relativeDay(str(row.close_date), today),
          meta: formatDate(str(row.close_date)),
        },
        {
          label: "Primary Contact",
          icon: User,
          value: row.contact_id
            ? (lookups.get(str(row.contact_id)) ?? "…")
            : "None",
        },
        {
          label: "Account",
          icon: Globe,
          value: row.account_id
            ? (accountTitles.get(str(row.account_id)) ?? "…")
            : "None",
        },
      ];
    case "lead":
      return [
        ...common,
        {
          label: "Lead Source",
          icon: Sparkles,
          value: str(row.lead_source, "—"),
        },
        {
          label: "Rating",
          icon: Info,
          value: str(row.rating, "Not rated"),
        },
        {
          label: "Company",
          icon: Globe,
          value: str(row.company, "—"),
          meta: row.website ? str(row.website) : null,
        },
        {
          label: "Age",
          icon: Calendar,
          value: relativeDay(str(row.created_at).slice(0, 10), today),
          meta: `Created ${formatDateTime(str(row.created_at))}`,
        },
      ];
    case "account": {
      const all = opps.data?.rows ?? [];
      const open = all.filter((o) => !o.is_closed);
      const won = all.filter((o) => o.is_won);
      const linked = (people.data?.rows ?? []).filter(
        (c) => c.linked_user_id,
      ).length;
      return [
        {
          label: "Open pipeline",
          icon: CircleDollarSign,
          value: formatCurrency(
            open.reduce((s, o) => s + Number(o.amount ?? 0), 0),
            currency,
          ),
          meta: `${open.length} open ${open.length === 1 ? "opportunity" : "opportunities"}`,
        },
        {
          label: "Won to date",
          icon: Check,
          value: formatCurrency(
            won.reduce((s, o) => s + Number(o.amount ?? 0), 0),
            currency,
          ),
          meta: `${won.length} won`,
        },
        ...common,
        {
          label: "Product members",
          icon: UserRoundCheck,
          value: `${linked} ${linked === 1 ? "person" : "people"}`,
          meta: row.billing_plan
            ? `${str(row.billing_plan)} · ${str(row.billing_status, "")}`
            : row.linked_org_id
              ? "Signed-up organization"
              : "Not signed up",
        },
        {
          label: "Website",
          icon: Globe,
          value: row.website ? (
            <a
              href={websiteHref(str(row.website))}
              target="_blank"
              rel="noreferrer noopener"
              className="text-link hover:underline"
            >
              {str(row.website).replace(/^https?:\/\//, "")}
            </a>
          ) : (
            "—"
          ),
          meta:
            [row.billing_city, row.billing_state].filter(Boolean).join(", ") ||
            null,
        },
      ];
    }
    case "contact":
      return [
        ...common,
        {
          label: "Account",
          icon: Globe,
          value: row.account_id
            ? (accountTitles.get(str(row.account_id)) ?? "…")
            : "None",
        },
        {
          label: "Signed up",
          icon: UserRoundCheck,
          value: row.signed_up_at
            ? formatDate(str(row.signed_up_at))
            : "Not a product user",
          meta: row.last_active_at
            ? `Last active ${relativeDay(str(row.last_active_at).slice(0, 10), today).toLowerCase()}`
            : null,
        },
        {
          label: "Plan",
          icon: CircleDollarSign,
          value: row.billing_plan ? str(row.billing_plan) : "No subscription",
          meta: row.billing_mrr
            ? `${formatCurrency(row.billing_mrr as number, currency)}/mo · ${str(row.billing_status)}`
            : null,
        },
        { label: "Owner", icon: User, value: owner(row.owner_id) },
      ];
    default:
      return common;
  }
}

function LeadAccountHint({ row }: { row: CrmRow }) {
  const company = str(row.company, "");
  const db = useCrmDb();
  const [match, setMatch] = useState<{
    id: string;
    name: string;
    linked: boolean;
  } | null>(null);
  useEffect(() => {
    if (!company) return;
    void db
      .from("mod_crm_accounts")
      .select("id, name, linked_org_id")
      .ilike("name", company.replace(/[%_]/g, ""))
      .is("deleted_at", null)
      .limit(1)
      .then(({ data }) => {
        const a = data?.[0];
        setMatch(
          a ? { id: a.id, name: a.name, linked: !!a.linked_org_id } : null,
        );
      });
  }, [company, db]);
  if (!match) return null;
  return (
    <Alert className="border-info/30 bg-info-subtle flex items-center gap-3">
      <Info className="text-info size-4" />
      <AlertDescription className="text-foreground flex-1">
        {match.name} already has an account
        {match.linked ? ", created when they signed up" : ""}. Convert will
        offer to add {str(row.first_name ?? row.name)} to it.
      </AlertDescription>
      <Button size="sm" variant="outline" asChild>
        <Link href={recordHref("account", match.id)}>View account</Link>
      </Button>
    </Alert>
  );
}

// ---------------------------------------------------------------------------
// Tasks, notes, related, associations
// ---------------------------------------------------------------------------

export function TasksCard({
  object,
  id,
  canWrite,
  compact = false,
}: {
  object: CrmObjectKey;
  id: string;
  canWrite: boolean;
  compact?: boolean;
}) {
  const column = ACTIVITY_LINK[object] ?? "account_id";
  const tasks = useRelatedList("task", column, id, {
    limit: compact ? 3 : 50,
    order: "activity_date",
    asc: true,
  });
  const complete = useCompleteTask();
  const members = useMembers();
  const [creating, setCreating] = useState(false);
  const today = todayIso();
  return (
    <Card variant="framed">
      <CardHeader>
        <CardTitle>
          Tasks{" "}
          <span className="text-muted-foreground font-normal">
            {tasks.data?.count ?? ""}
          </span>
        </CardTitle>
        {canWrite ? (
          <CardAction>
            <Button
              variant="ghost"
              size="icon"
              className="size-7"
              aria-label="New task"
              onClick={() => setCreating(true)}
            >
              <Plus />
            </Button>
          </CardAction>
        ) : null}
      </CardHeader>
      <CardContent className="space-y-2 bg-transparent p-0 shadow-none ring-0">
        {(tasks.data?.rows ?? []).map((t) => {
          const overdue =
            !t.is_closed && !!t.activity_date && str(t.activity_date) < today;
          return (
            <div
              key={t.id}
              className={cn(
                "bg-card flex items-start gap-3 rounded-lg border p-3",
                t.is_closed === true && "bg-muted/50",
              )}
            >
              <Checkbox
                className="mt-0.5"
                checked={t.is_closed === true}
                disabled={!canWrite}
                aria-label={`Mark "${str(t.subject)}" done`}
                onCheckedChange={(v) =>
                  complete.mutate({ id: t.id, done: v === true })
                }
              />
              <div className="min-w-0 flex-1">
                <Link
                  href={recordHref("task", t.id)}
                  className={cn(
                    "block truncate text-sm font-medium hover:underline",
                    t.is_closed === true &&
                      "text-muted-foreground line-through",
                  )}
                >
                  {str(t.subject)}
                </Link>
                <div
                  className={cn(
                    "text-xs",
                    overdue ? "text-destructive" : "text-muted-foreground",
                  )}
                >
                  {t.activity_date
                    ? `Due ${relativeDay(str(t.activity_date), today).toLowerCase()}`
                    : "No due date"}
                </div>
              </div>
              <span
                title={memberName(members.byId.get(str(t.owner_id)))}
                className="text-muted-foreground text-xs"
              >
                {memberName(members.byId.get(str(t.owner_id))).split(" ")[0]}
              </span>
            </div>
          );
        })}
        {tasks.data?.rows.length === 0 ? (
          <p className="text-muted-foreground bg-card rounded-lg border p-3 text-sm">
            No tasks.
          </p>
        ) : null}
      </CardContent>
      <RecordFormDialog
        object="task"
        open={creating}
        onOpenChange={setCreating}
        defaults={{ [column]: id }}
      />
    </Card>
  );
}

function NotesCard({
  id,
  column,
  links,
  canWrite,
  compact = false,
}: {
  id: string;
  column: string;
  links: NoteLinks;
  canWrite: boolean;
  compact?: boolean;
}) {
  const notes = useRelatedList("note", column, id, { limit: compact ? 2 : 50 });
  const members = useMembers();
  const [open, setOpen] = useState<CrmRow | "new" | null>(null);
  return (
    <Card variant="framed">
      <CardHeader>
        <CardTitle>
          Notes{" "}
          <span className="text-muted-foreground font-normal">
            {notes.data?.count ?? ""}
          </span>
        </CardTitle>
        {canWrite ? (
          <CardAction>
            <Button
              variant="ghost"
              size="icon"
              className="size-7"
              aria-label="New note"
              onClick={() => setOpen("new")}
            >
              <Plus />
            </Button>
          </CardAction>
        ) : null}
      </CardHeader>
      <CardContent className="space-y-2 bg-transparent p-0 shadow-none ring-0">
        {(notes.data?.rows ?? []).map((n) => (
          <button
            key={n.id}
            type="button"
            onClick={() => setOpen(n)}
            className="bg-card hover:bg-muted/40 block w-full rounded-lg border p-3 text-left"
          >
            <div className="truncate text-sm font-medium">{str(n.title)}</div>
            <div className="text-muted-foreground text-xs">
              {formatDate(str(n.created_at), true)} ·{" "}
              {memberName(members.byId.get(str(n.owner_id)))}
            </div>
            {n.body ? (
              <div className="mt-1 line-clamp-2 text-sm">
                {markdownPreview(str(n.body))}
              </div>
            ) : null}
          </button>
        ))}
        {notes.data?.rows.length === 0 ? (
          <p className="text-muted-foreground bg-card rounded-lg border p-3 text-sm">
            No notes.
          </p>
        ) : null}
      </CardContent>
      <NoteSheet
        open={open !== null}
        onOpenChange={(o) => !o && setOpen(null)}
        note={open === "new" ? null : open}
        links={links}
      />
    </Card>
  );
}

function RelatedCard({
  parentId,
  child,
  column,
  order,
  currency,
  canWrite,
}: {
  parentId: string;
  child: CrmObjectKey;
  column: string;
  order?: string;
  currency: string;
  canWrite: boolean;
}) {
  const def = CRM_OBJECTS[child];
  const fields = useObjectFields(child);
  const list = useRelatedList(child, column, parentId, { limit: 5, order });
  const [creating, setCreating] = useState(false);
  const cols = fields
    .filter(
      (f) => f.listColumn && f.column !== def.titleField && f.column !== column,
    )
    .slice(0, 3);
  return (
    <Card variant="framed">
      <CardHeader>
        <CardTitle>
          {def.plural}{" "}
          <span className="text-muted-foreground font-normal">
            {list.data?.count ?? ""}
          </span>
        </CardTitle>
        {canWrite ? (
          <CardAction>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setCreating(true)}
            >
              <Plus />
              New
            </Button>
          </CardAction>
        ) : null}
      </CardHeader>
      <CardContent className="p-0">
        <ul className="divide-y">
          {(list.data?.rows ?? []).map((r) => (
            <li
              key={r.id}
              className="flex items-center gap-3 px-4 py-2.5 text-sm"
            >
              <Link
                href={recordHref(child, r.id)}
                className="min-w-0 flex-1 truncate font-medium hover:underline"
              >
                {str(r[def.titleField], "")}
              </Link>
              {cols.map((f) => (
                <span
                  key={f.column}
                  className="text-muted-foreground hidden max-w-40 truncate md:inline"
                >
                  <FieldValue
                    object={child}
                    fd={f}
                    value={fieldValue(r, f)}
                    currency={currency}
                    variant="badge"
                  />
                </span>
              ))}
            </li>
          ))}
          {list.data?.rows.length === 0 ? (
            <li className="text-muted-foreground px-4 py-6 text-center text-sm">
              No {def.plural.toLowerCase()}.
            </li>
          ) : null}
        </ul>
      </CardContent>
      {(list.data?.count ?? 0) > 5 ? (
        <CardFooter>
          <Button variant="link" size="sm" className="h-auto p-0" asChild>
            <Link
              href={`${listHref(child)}?view=all&f=${column}.eq.${parentId}`}
            >
              View all
            </Link>
          </Button>
        </CardFooter>
      ) : null}
      <RecordFormDialog
        object={child}
        open={creating}
        onOpenChange={setCreating}
        defaults={{ [column]: parentId }}
      />
    </Card>
  );
}

function AssociationsCard({
  object,
  id,
  canWrite,
}: {
  object: CrmObjectKey;
  id: string;
  canWrite: boolean;
}) {
  const assoc = useAssociations(object, id);
  const remove = useRemoveAssociation();
  const [adding, setAdding] = useState(false);
  const data = assoc.data;
  const grouped = useMemo(() => {
    const m = new Map<CrmObjectKey, NonNullable<typeof data>>();
    for (const a of data ?? [])
      m.set(a.otherObject, [...(m.get(a.otherObject) ?? []), a]);
    return m;
  }, [data]);
  return (
    <Card variant="framed">
      <CardHeader>
        <CardTitle>
          Associations{" "}
          <span className="text-muted-foreground font-normal">
            {assoc.data?.length ?? ""}
          </span>
        </CardTitle>
        {canWrite ? (
          <CardAction>
            <Button variant="outline" size="sm" onClick={() => setAdding(true)}>
              <Plus />
              Associate
            </Button>
          </CardAction>
        ) : null}
      </CardHeader>
      <CardContent className="p-0">
        {[...grouped.entries()].map(([obj, items]) => (
          <AssociationGroup
            key={obj}
            object={obj}
            items={items}
            canWrite={canWrite}
            onRemove={(aid) =>
              remove.mutate(aid, { onError: (e) => toast.error(messageOf(e)) })
            }
          />
        ))}
        {assoc.data?.length === 0 ? (
          <p className="text-muted-foreground px-4 py-6 text-center text-sm">
            Link this record to any account, contact, lead or opportunity, with
            a label such as Decision Maker or Partner.
          </p>
        ) : null}
      </CardContent>
      {adding ? (
        <AssociateDialog
          object={object}
          id={id}
          onClose={() => setAdding(false)}
        />
      ) : null}
    </Card>
  );
}

function AssociationGroup({
  object,
  items,
  canWrite,
  onRemove,
}: {
  object: CrmObjectKey;
  items: { id: string; otherId: string; label: string; source: string }[];
  canWrite: boolean;
  onRemove: (id: string) => void;
}) {
  const titles = useLookupTitles(
    object,
    items.map((i) => i.otherId),
  );
  const Icon = OBJECT_ICONS[object];
  return (
    <div className="border-b last:border-b-0">
      <div className="text-muted-foreground bg-muted/30 px-4 py-1.5 text-xs font-semibold">
        {CRM_OBJECTS[object].plural}
      </div>
      <ul className="divide-y">
        {items.map((a) => (
          <li key={a.id} className="flex items-center gap-3 px-4 py-2 text-sm">
            <Icon className="text-muted-foreground size-4" />
            <Link
              href={recordHref(object, a.otherId)}
              className="min-w-0 flex-1 truncate font-medium hover:underline"
            >
              {titles.get(a.otherId) ?? "…"}
            </Link>
            <ToneBadge tone="neutral">{a.label}</ToneBadge>
            {a.source === "membership" ? (
              <span className="text-muted-foreground text-xs">
                from sign-up
              </span>
            ) : null}
            {canWrite && a.source !== "membership" ? (
              <Button
                variant="ghost"
                size="icon"
                className="size-7"
                aria-label="Remove association"
                onClick={() => onRemove(a.id)}
              >
                <X className="size-3.5" />
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}

function AssociateDialog({
  object,
  id,
  onClose,
}: {
  object: CrmObjectKey;
  id: string;
  onClose: () => void;
}) {
  const add = useAddAssociation();
  const picklists = usePicklists();
  const [target, setTarget] = useState<CrmObjectKey>(
    object === "contact" ? "account" : "contact",
  );
  const [other, setOther] = useState<unknown>(null);
  const [label, setLabel] = useState("Related");
  const labels = [
    ...picklists.get("association", `${object}:${target}`),
    ...picklists.get("association", `${target}:${object}`),
  ]
    .map((p) => p.value)
    .filter((v, i, a) => a.indexOf(v) === i);
  const options = labels.length ? labels : ["Related"];
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Associate a record</DialogTitle>
          <DialogDescription>
            Associations show on both records.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          <div className="space-y-1.5">
            <Label>Record type</Label>
            <Select
              value={target}
              onValueChange={(v) => {
                setTarget(v as CrmObjectKey);
                setOther(null);
                setLabel("Related");
              }}
            >
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ASSOC_OBJECTS.map((o) => (
                  <SelectItem key={o} value={o}>
                    {CRM_OBJECTS[o].label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>{CRM_OBJECTS[target].label}</Label>
            <FieldInput
              object={object}
              fd={{
                column: "other",
                sfApiName: "",
                label: "",
                type: "lookup",
                lookup: target,
                section: "",
              }}
              value={other}
              onChange={setOther}
            />
          </div>
          <div className="space-y-1.5">
            <Label>Label</Label>
            <Select value={label} onValueChange={setLabel}>
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {options.map((o) => (
                  <SelectItem key={o} value={o}>
                    {o}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={!other || add.isPending || other === id}
            onClick={() =>
              add.mutate(
                {
                  from_object: object,
                  from_id: id,
                  to_object: target,
                  to_id: str(other),
                  label,
                },
                {
                  onSuccess: () => {
                    toast.success("Associated.");
                    onClose();
                  },
                  onError: (e) => toast.error(messageOf(e)),
                },
              )
            }
          >
            Associate
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
