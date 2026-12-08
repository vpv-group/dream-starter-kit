"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowRight, Check, Download, FileText, Upload, X } from "lucide-react";

import { cn } from "@acme/ui";
import { Badge } from "@acme/ui/badge";
import { Button } from "@acme/ui/button";
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@acme/ui/card";
import { Label } from "@acme/ui/label";
import { Progress } from "@acme/ui/progress";
import { RadioGroup, RadioGroupItem } from "@acme/ui/radio-group";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@acme/ui/select";
import { StatusDot } from "@acme/ui/status-dot";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@acme/ui/table";
import { toast } from "@acme/ui/toast";

import type { CsvFormat } from "../../data/csv";
import type { ImportPlan, MapTarget, MatchBy } from "../../data/import";
import type { CommitResult } from "../../hooks/use-import";
import type { CrmObjectKey } from "../../registry";
import { csvCell, downloadText, parseCsv } from "../../data/csv";
import { autoMap, OWNER_EMAIL_TARGET } from "../../data/import";
import {
  messageOf,
  useCrmDb,
  useMembers,
  useObjectFields,
  usePicklists,
  useUserId,
  useWorkspaceStatus,
} from "../../hooks/use-crm";
import { commitPlan, prepareImportPlan } from "../../hooks/use-import";
import {
  CRM_OBJECTS,
  IMPORTABLE_OBJECTS,
  isCrmObjectKey,
  listHref,
} from "../../registry";
import { EmptyState, PageHeader } from "../components/primitives";

const IMPORTABLE = IMPORTABLE_OBJECTS;
const MAX_BYTES = 10 * 1024 * 1024;
const MAX_ROWS = 50_000;
const NONE = "__none__";

const FORMATS: {
  id: CsvFormat;
  label: string;
  help: string;
  sample: string;
}[] = [
  {
    id: "salesforce",
    label: "Salesforce",
    help: "Headers are Salesforce API names, as Data Export writes them.",
    sample: "Id, Name, BillingCity…",
  },
  {
    id: "hubspot",
    label: "HubSpot",
    help: "Headers are HubSpot property names from an export.",
    sample: "Record ID, name, domain, city…",
  },
  {
    id: "dream",
    label: "Dream",
    help: "Our template, with field labels as headers.",
    sample: "Account Name, Type, Phone…",
  },
];

type Step = 1 | 2 | 3 | 4;

export function CrmImportView() {
  const params = useSearchParams();
  const initial = params.get("object") ?? "";
  const status = useWorkspaceStatus();
  const [object, setObject] = useState<CrmObjectKey>(
    isCrmObjectKey(initial) && IMPORTABLE.includes(initial)
      ? initial
      : "account",
  );
  const [format, setFormat] = useState<CsvFormat>("salesforce");
  const [matchBy, setMatchBy] = useState<MatchBy>("external_id_then_key");
  const [file, setFile] = useState<{
    name: string;
    size: number;
    headers: string[];
    rows: string[][];
  } | null>(null);
  const [mapping, setMapping] = useState<Record<string, MapTarget>>({});
  const [step, setStep] = useState<Step>(1);
  const [plan, setPlan] = useState<ImportPlan | null>(null);
  const [planning, setPlanning] = useState(false);
  const [progress, setProgress] = useState<{
    done: number;
    total: number;
  } | null>(null);
  const [result, setResult] = useState<CommitResult | null>(null);
  const fields = useObjectFields(object);
  const picklists = usePicklists();
  const members = useMembers();
  const userId = useUserId();
  const db = useCrmDb();
  const inputRef = useRef<HTMLInputElement>(null);
  const def = CRM_OBJECTS[object];

  if (status.data && status.data.role !== "admin") {
    return (
      <EmptyState
        icon={Upload}
        title="Only CRM admins can import"
        description="Ask an admin to import this file, or to change your role."
      />
    );
  }

  const readFile = async (f: File) => {
    if (f.size > MAX_BYTES)
      return toast.error(
        "That file is over 10 MB. Split it and import the parts.",
      );
    const parsed = parseCsv(await f.text());
    const [headers = [], ...rows] = parsed;
    if (headers.length === 0)
      return toast.error("That file has no header row.");
    if (rows.length > MAX_ROWS)
      return toast.error(
        `That file has ${rows.length.toLocaleString()} rows; the limit is ${MAX_ROWS.toLocaleString()}.`,
      );
    setFile({ name: f.name, size: f.size, headers, rows });
    setMapping(autoMap(headers, fields, format));
  };

  const buildPlan = async () => {
    const scope = status.data?.workspace;
    if (!file || !userId || !scope) return;
    setPlanning(true);
    try {
      setPlan(
        await prepareImportPlan(db, {
          object,
          scope,
          headers: file.headers,
          rows: file.rows,
          mapping,
          fields,
          picklistValues: (pf) => picklists.get(object, pf).map((v) => v.value),
          members: members.data ?? [],
          matchBy,
          defaultOwnerId: userId,
        }),
      );
      setStep(3);
    } catch (err) {
      toast.error(messageOf(err));
    } finally {
      setPlanning(false);
    }
  };

  const runImport = async () => {
    if (!plan || !status.data?.workspace) return;
    setStep(4);
    setProgress({ done: 0, total: plan.create.length + plan.update.length });
    try {
      const r = await commitPlan(
        db,
        object,
        status.data.workspace,
        plan,
        (done, total) => setProgress({ done, total }),
      );
      setResult(r);
    } catch (err) {
      toast.error(messageOf(err));
      setStep(3);
    }
  };

  const matched = file ? Object.values(mapping).filter(Boolean).length : 0;

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      <PageHeader
        icon={Upload}
        title={`Import ${def.plural.toLowerCase()}`}
        description="Nothing is saved until the last step."
      />
      <Card variant="framed">
        <CardHeader className="border-b">
          <Stepper step={step} />
        </CardHeader>
        <CardContent className="space-y-6">
          {step === 1 ? (
            <>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label>
                    <span className="text-destructive mr-0.5">*</span>Import
                    into
                  </Label>
                  <Select
                    value={object}
                    onValueChange={(v) => {
                      setObject(v as CrmObjectKey);
                      setFile(null);
                    }}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {IMPORTABLE.map((o) => (
                        <SelectItem key={o} value={o}>
                          {CRM_OBJECTS[o].plural}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>Match existing records by</Label>
                  <Select
                    value={matchBy}
                    onValueChange={(v) => setMatchBy(v as MatchBy)}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="external_id_then_key">
                        Salesforce/HubSpot Id, then{" "}
                        {object === "contact" || object === "lead"
                          ? "email"
                          : def.fields.find((f) => f.column === def.titleField)
                              ?.label}
                      </SelectItem>
                      <SelectItem value="external_id">
                        Salesforce/HubSpot Id only
                      </SelectItem>
                      <SelectItem value="none">
                        Don&apos;t match — always create
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="space-y-1.5">
                <Label>
                  <span className="text-destructive mr-0.5">*</span>File format
                </Label>
                <RadioGroup
                  value={format}
                  onValueChange={(v) => {
                    setFormat(v as CsvFormat);
                    if (file)
                      setMapping(autoMap(file.headers, fields, v as CsvFormat));
                  }}
                  className="grid gap-3 sm:grid-cols-3"
                >
                  {FORMATS.map((f) => (
                    <label
                      key={f.id}
                      className={cn(
                        "space-y-1 rounded-lg border p-3",
                        format === f.id &&
                          "border-primary ring-primary/30 ring-2",
                      )}
                    >
                      <span className="flex items-center gap-2 text-sm font-medium">
                        <RadioGroupItem value={f.id} />
                        {f.label}
                      </span>
                      <span className="text-muted-foreground block text-xs">
                        {f.help}
                      </span>
                      <span className="text-muted-foreground block font-mono text-xs">
                        {f.sample}
                      </span>
                      {f.id === "dream" ? (
                        <button
                          type="button"
                          className="text-link text-xs hover:underline"
                          onClick={() =>
                            downloadText(
                              `${def.slug}-template.csv`,
                              `${fields
                                .filter((x) => !x.readOnly)
                                .map((x) => csvCell(x.label))
                                .join(",")}\r\n`,
                            )
                          }
                        >
                          Download template
                        </button>
                      ) : null}
                    </label>
                  ))}
                </RadioGroup>
              </div>
              <div className="space-y-1.5">
                <Label>
                  <span className="text-destructive mr-0.5">*</span>File
                </Label>
                <button
                  type="button"
                  className="hover:bg-muted/40 flex w-full flex-col items-center gap-2 rounded-lg border border-dashed p-8 text-center"
                  onClick={() => inputRef.current?.click()}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    const f = e.dataTransfer.files[0];
                    if (f) void readFile(f);
                  }}
                >
                  <Upload className="size-5" />
                  <span className="text-sm font-medium">
                    Drop a CSV here or choose a file
                  </span>
                  <span className="text-muted-foreground text-xs">
                    UTF-8, up to 10 MB or 50,000 rows
                  </span>
                </button>
                <input
                  ref={inputRef}
                  type="file"
                  accept=".csv,text/csv"
                  className="sr-only"
                  aria-label="CSV file"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void readFile(f);
                    e.target.value = "";
                  }}
                />
                {file ? (
                  <div className="flex items-center gap-3 rounded-lg border p-3">
                    <FileText className="text-muted-foreground size-5" />
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-mono text-sm">
                        {file.name}
                      </div>
                      <div className="text-muted-foreground text-xs">
                        {file.rows.length.toLocaleString()} rows ·{" "}
                        {file.headers.length} columns ·{" "}
                        {Math.ceil(file.size / 1024)} KB
                      </div>
                    </div>
                    <Badge variant="success" className="rounded-full">
                      <Check className="size-3" />
                      Read
                    </Badge>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-7"
                      aria-label="Remove file"
                      onClick={() => setFile(null)}
                    >
                      <X />
                    </Button>
                  </div>
                ) : null}
              </div>
            </>
          ) : null}

          {step === 2 && file ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <span>
                  {matched} of {file.headers.length} columns matched to{" "}
                  {def.label} fields.
                </span>
                <span className="text-muted-foreground flex items-center gap-4 text-xs">
                  <span className="flex items-center gap-1.5">
                    <StatusDot tone="success" /> Matched
                  </span>
                  <span className="flex items-center gap-1.5">
                    <StatusDot tone="warning" /> Needs you
                  </span>
                </span>
              </div>
              <div className="overflow-x-auto rounded-lg border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="pl-4">File column</TableHead>
                      <TableHead>Sample value</TableHead>
                      <TableHead className="w-6" />
                      <TableHead>{def.label} field</TableHead>
                      <TableHead className="pr-4" />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {file.headers.map((h, i) => {
                      const target = mapping[h] ?? null;
                      const sample =
                        file.rows.find((r) => (r[i] ?? "").trim())?.[i] ?? "";
                      return (
                        <TableRow key={h}>
                          <TableCell className="pl-4 font-mono text-sm">
                            {h}
                          </TableCell>
                          <TableCell className="text-muted-foreground max-w-48 truncate">
                            {sample}
                          </TableCell>
                          <TableCell>
                            <ArrowRight className="text-muted-foreground size-4" />
                          </TableCell>
                          <TableCell>
                            <Select
                              value={target ?? NONE}
                              onValueChange={(v) =>
                                setMapping({
                                  ...mapping,
                                  [h]: v === NONE ? null : v,
                                })
                              }
                            >
                              <SelectTrigger
                                size="sm"
                                className={cn(
                                  "w-60",
                                  !target && "ring-warning/40 ring-2",
                                )}
                              >
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value={NONE}>
                                  Don&apos;t import
                                </SelectItem>
                                <SelectItem value="sf_id">
                                  Salesforce Id
                                </SelectItem>
                                <SelectItem value="hs_object_id">
                                  HubSpot Record ID
                                </SelectItem>
                                <SelectItem value={OWNER_EMAIL_TARGET}>
                                  Owner (by email)
                                </SelectItem>
                                {fields
                                  .filter((f) => !f.readOnly)
                                  .map((f) => (
                                    <SelectItem key={f.column} value={f.column}>
                                      {f.label}
                                      {f.required ? " *" : ""}
                                      {f.custom ? " (custom)" : ""}
                                    </SelectItem>
                                  ))}
                              </SelectContent>
                            </Select>
                          </TableCell>
                          <TableCell className="pr-4 text-xs">
                            <span className="inline-flex items-center gap-1.5">
                              <StatusDot
                                tone={target ? "success" : "warning"}
                              />
                              {target ? "Matched" : "Choose a field"}
                            </span>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            </>
          ) : null}

          {step === 3 && plan ? <Review plan={plan} object={object} /> : null}

          {step === 4 ? (
            <div className="space-y-4 py-6">
              {result ? (
                <EmptyState
                  icon={Check}
                  title="Import finished"
                  description={`${result.created} created, ${result.updated} updated, ${plan?.skipped.length ?? 0} skipped${result.failed.length ? `, ${result.failed.length} failed` : ""}.`}
                >
                  <Button asChild>
                    <Link href={listHref(object)}>
                      View {def.plural.toLowerCase()}
                    </Link>
                  </Button>
                  {result.failed.length ? (
                    <Button
                      variant="outline"
                      onClick={() =>
                        downloadText(
                          "import-failed.csv",
                          rowsCsv(result.failed),
                        )
                      }
                    >
                      <Download />
                      Download failed rows
                    </Button>
                  ) : null}
                </EmptyState>
              ) : (
                <>
                  <p className="text-sm">
                    Importing… {progress?.done ?? 0} of {progress?.total ?? 0}
                  </p>
                  <Progress
                    value={
                      progress?.total
                        ? (progress.done / progress.total) * 100
                        : 0
                    }
                  />
                  <p className="text-muted-foreground text-xs">
                    Keep this page open until it finishes.
                  </p>
                </>
              )}
            </div>
          ) : null}
        </CardContent>
        {step < 4 ? (
          <CardFooter className="justify-between border-t">
            {step > 1 ? (
              <Button
                variant="outline"
                onClick={() => setStep((step - 1) as Step)}
              >
                Back
              </Button>
            ) : (
              <span className="text-muted-foreground text-xs">
                Nothing is saved until the last step.
              </span>
            )}
            <div className="flex gap-2">
              <Button variant="outline" asChild>
                <Link href={listHref(object)}>Cancel</Link>
              </Button>
              {step === 1 ? (
                <Button disabled={!file} onClick={() => setStep(2)}>
                  Next: Map columns
                </Button>
              ) : step === 2 ? (
                <Button
                  disabled={planning || matched === 0}
                  onClick={() => void buildPlan()}
                >
                  {planning ? "Checking…" : "Next: Review"}
                </Button>
              ) : (
                <Button
                  disabled={
                    !plan || plan.create.length + plan.update.length === 0
                  }
                  onClick={() => void runImport()}
                >
                  Import{" "}
                  {(plan
                    ? plan.create.length + plan.update.length
                    : 0
                  ).toLocaleString()}{" "}
                  records
                </Button>
              )}
            </div>
          </CardFooter>
        ) : null}
      </Card>
    </div>
  );
}

function rowsCsv(
  rows: { row: number; title: string; reason: string }[],
): string {
  return `Row,Record,Reason\r\n${rows.map((r) => [r.row, r.title, r.reason].map(csvCell).join(",")).join("\r\n")}\r\n`;
}

function Stepper({ step }: { step: Step }) {
  const steps = ["Choose file", "Map columns", "Review and import"];
  return (
    <ol className="flex flex-wrap items-center gap-3 text-sm">
      {steps.map((label, i) => {
        const n = i + 1;
        const state = step > n ? "done" : step === n ? "current" : "todo";
        return (
          <li key={label} className="flex items-center gap-2">
            <span
              className={cn(
                "grid size-6 place-items-center rounded-md text-xs font-medium",
                state === "done" && "bg-success-subtle text-success",
                state === "current" && "bg-primary text-primary-foreground",
                state === "todo" && "bg-muted text-muted-foreground",
              )}
            >
              {n}
            </span>
            <span
              className={cn(
                state === "current" ? "font-medium" : "text-muted-foreground",
              )}
            >
              {label}
            </span>
            {n < steps.length ? (
              <span className="bg-border hidden h-px w-8 sm:block" />
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}

function Review({ plan, object }: { plan: ImportPlan; object: CrmObjectKey }) {
  const def = CRM_OBJECTS[object];
  const preview = useMemo(
    () =>
      [...plan.update, ...plan.create]
        .sort((a, b) => a.row - b.row)
        .slice(0, 5),
    [plan],
  );
  const total = plan.create.length + plan.update.length + plan.skipped.length;
  return (
    <div className="space-y-5">
      <p className="text-sm">
        We checked all {total.toLocaleString()} rows. Nothing has been saved
        yet.
      </p>
      <div className="grid gap-3 sm:grid-cols-3">
        {(
          [
            ["To create", plan.create.length, "success"],
            ["To update", plan.update.length, "info"],
            ["Skipped", plan.skipped.length, "warning"],
          ] as const
        ).map(([label, n, tone]) => (
          <Card key={label} variant="framed" size="sm">
            <CardHeader>
              <CardTitle className="flex items-center justify-between">
                {label}
                <StatusDot tone={tone} />
              </CardTitle>
            </CardHeader>
            <CardContent className="text-3xl font-semibold tabular-nums">
              {n.toLocaleString()}
            </CardContent>
          </Card>
        ))}
      </div>
      {plan.skipped.length > 0 ? (
        <Card variant="framed" size="sm">
          <CardHeader>
            <CardTitle>
              Why {plan.skipped.length}{" "}
              {plan.skipped.length === 1 ? "row is" : "rows are"} skipped
            </CardTitle>
            <Button
              size="sm"
              variant="outline"
              className="justify-self-end"
              onClick={() =>
                downloadText("import-skipped.csv", rowsCsv(plan.skipped))
              }
            >
              <Download />
              Download skipped rows
            </Button>
          </CardHeader>
          <CardContent className="max-h-56 overflow-y-auto p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-4">Row</TableHead>
                  <TableHead>
                    {def.fields.find((f) => f.column === def.titleField)?.label}
                  </TableHead>
                  <TableHead className="pr-4">Reason</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {plan.skipped.slice(0, 200).map((s) => (
                  <TableRow key={s.row}>
                    <TableCell className="pl-4 tabular-nums">{s.row}</TableCell>
                    <TableCell>{s.title}</TableCell>
                    <TableCell className="pr-4 whitespace-normal">
                      {s.reason}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      ) : null}
      {preview.length ? (
        <Card variant="framed" size="sm">
          <CardHeader>
            <CardTitle>Preview</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableBody>
                {preview.map((p) => (
                  <TableRow key={p.row}>
                    <TableCell className="w-24 pl-4">
                      <Badge
                        variant={p.action === "update" ? "info" : "success"}
                        className="rounded-full"
                      >
                        {p.action === "update" ? "Update" : "Create"}
                      </Badge>
                    </TableCell>
                    <TableCell className="font-medium">{p.title}</TableCell>
                    <TableCell className="text-muted-foreground pr-4 text-right text-xs">
                      row {p.row}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
