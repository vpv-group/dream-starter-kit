"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsUpDown,
  Columns3,
  Database,
  Download,
  Eye,
  KanbanSquare,
  MoreHorizontal,
  Pencil,
  Plus,
  Search,
  Table2,
  Trash2,
  Upload,
  UserRound,
  UserRoundCheck,
  X,
} from "lucide-react";

import { cn } from "@acme/ui";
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
import { Card, CardContent, CardFooter, CardHeader } from "@acme/ui/card";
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
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@acme/ui/dropdown-menu";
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@acme/ui/table";
import { toast } from "@acme/ui/toast";
import { ToggleGroup, ToggleGroupItem } from "@acme/ui/toggle-group";

import type { ListFilter, ListState } from "../../data/list-query";
import type { CrmRow } from "../../hooks/use-crm";
import type { CrmObjectKey, FieldDef } from "../../registry";
import { downloadText, toCsv } from "../../data/csv";
import { formatCurrency, str } from "../../data/format";
import {
  LIST_VIEWS,
  listStateToParams,
  PAGE_SIZES,
  parseListState,
} from "../../data/list-query";
import {
  messageOf,
  useBulkUpdate,
  useDeleteRecords,
  useLoadSampleData,
  useObjectFields,
  usePicklists,
  useRecordList,
  useSetOwner,
  useWorkspace,
  useWorkspaceStatus,
} from "../../hooks/use-crm";
import { BULK_FIELDS, CRM_OBJECTS, recordHref } from "../../registry";
import { FieldInput, FieldValue, fieldValue } from "../components/fields";
import {
  EmptyState,
  ErrorAlert,
  OBJECT_ICONS,
  PageHeader,
} from "../components/primitives";
import { RecordFormDialog } from "../components/record-form";
import { hasBoard, RecordBoard } from "./board";
import { RecordPeek } from "./peek";

/** Status-like picklists render as tone badges in tables; others as text. */
const BADGE_FIELDS = new Set([
  "type",
  "status",
  "stage_name",
  "priority",
  "rating",
]);

// Column choices persist per browser (localStorage), read as an external store.
const COLUMNS_EVENT = "crm-columns";
function subscribeColumns(cb: () => void) {
  window.addEventListener("storage", cb);
  window.addEventListener(COLUMNS_EVENT, cb);
  return () => {
    window.removeEventListener("storage", cb);
    window.removeEventListener(COLUMNS_EVENT, cb);
  };
}
function readColumns(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}
function writeColumns(key: string, cols: string[] | null) {
  try {
    if (cols) window.localStorage.setItem(key, JSON.stringify(cols));
    else window.localStorage.removeItem(key);
  } catch {
    /* storage unavailable */
  }
  window.dispatchEvent(new Event(COLUMNS_EVENT));
}

function useColumns(object: CrmObjectKey, fields: FieldDef[]) {
  const key = `crm.columns.${object}`;
  // Owner goes last, as in Salesforce list views.
  const defaults = useMemo(() => {
    const cols = fields.filter((f) => f.listColumn).map((f) => f.column);
    return [
      ...cols.filter((c) => c !== "owner_id"),
      ...cols.filter((c) => c === "owner_id"),
    ];
  }, [fields]);
  const saved = useSyncExternalStore(
    subscribeColumns,
    () => readColumns(key),
    () => null,
  );
  const cols = saved ? (JSON.parse(saved) as string[]) : null;
  const setCols = (next: string[] | null) => writeColumns(key, next);
  const visible = (cols ?? defaults).filter((c) =>
    fields.some((f) => f.column === c),
  );
  const toggle = (column: string) => {
    const next = visible.includes(column)
      ? visible.filter((c) => c !== column)
      : [...visible, column];
    setCols(next);
  };
  return { visible, toggle, reset: () => setCols(null) };
}

export function CrmListView({ object }: { object: CrmObjectKey }) {
  const def = CRM_OBJECTS[object];
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const state = useMemo(
    () => parseListState(object, new URLSearchParams(params.toString())),
    [object, params],
  );
  const layout =
    hasBoard(object) && params.get("layout") === "board" ? "board" : "table";
  const fields = useObjectFields(object);
  const workspace = useWorkspace();
  const status = useWorkspaceStatus();
  const currency = workspace.data?.currency_iso_code ?? "USD";
  const list = useRecordList(object, state);
  const columns = useColumns(object, fields);
  // Selection resets whenever the list query (URL) changes.
  const paramsKey = params.toString();
  const [selection, setSelection] = useState<{ key: string; ids: Set<string> }>(
    { key: paramsKey, ids: new Set() },
  );
  const selected =
    selection.key === paramsKey ? selection.ids : new Set<string>();
  const setSelected = (ids: Set<string>) =>
    setSelection({ key: paramsKey, ids });
  const [creating, setCreating] = useState(params.get("new") === "1");
  const [editing, setEditing] = useState<CrmRow | null>(null);
  const [peekId, setPeekId] = useState<string | null>(null);
  const [q, setQ] = useState(state.q);
  const canWrite = status.data?.role !== "read_only";
  // Partners add contacts, deals and activities under their accounts, never
  // new accounts or leads (the database refuses those too).
  const canCreate =
    canWrite &&
    !(
      status.data?.role === "partner" &&
      (object === "account" || object === "lead")
    );

  const setState = (
    patch: Partial<ListState>,
    extra?: Record<string, string | null>,
  ) => {
    const next = listStateToParams(object, { ...state, ...patch });
    if (layout === "board") next.set("layout", "board");
    for (const [k, v] of Object.entries(extra ?? {})) {
      if (v === null) next.delete(k);
      else next.set(k, v);
    }
    router.replace(`${pathname}${next.size ? `?${next.toString()}` : ""}`, {
      scroll: false,
    });
  };

  // Debounced search → URL.
  useEffect(() => {
    if (q === state.q) return;
    const t = setTimeout(() => setState({ q, page: 1 }), 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  const rows = list.data?.rows ?? [];
  const count = list.data?.count ?? 0;
  const pages = Math.max(1, Math.ceil(count / state.pageSize));
  const view = LIST_VIEWS[object].find((v) => v.id === state.view);
  const visibleFields = columns.visible
    .map((c) => fields.find((f) => f.column === c))
    .filter((f): f is FieldDef => !!f);
  const nameCol = def.titleField;
  const allOnPage = rows.length > 0 && rows.every((r) => selected.has(r.id));
  const noData =
    !list.isLoading && count === 0 && !state.q && state.filters.length === 0;
  const Icon = OBJECT_ICONS[object];

  const exportRows = (subset?: CrmRow[]) => {
    const data = subset ?? rows;
    downloadText(
      `${def.slug}-${new Date().toISOString().slice(0, 10)}.csv`,
      toCsv(data, fields, "salesforce"),
    );
  };

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        icon={Icon}
        eyebrow={def.plural}
        titleSlot={
          <DropdownMenu>
            <DropdownMenuTrigger className="flex items-center gap-1.5 text-left text-xl font-semibold tracking-tight">
              {view?.label}
              <ChevronDown className="text-muted-foreground size-4" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-60">
              <DropdownMenuLabel>List views</DropdownMenuLabel>
              <DropdownMenuRadioGroup
                value={state.view}
                onValueChange={(v) =>
                  setState({ view: v, page: 1, sort: undefined })
                }
              >
                {LIST_VIEWS[object].map((v) => (
                  <DropdownMenuRadioItem key={v.id} value={v.id}>
                    {v.label}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        }
        actions={
          <>
            {hasBoard(object) ? (
              <ToggleGroup
                type="single"
                variant="outline"
                size="sm"
                value={layout}
                onValueChange={(v) =>
                  v && setState({}, { layout: v === "board" ? "board" : null })
                }
                aria-label="Layout"
              >
                <ToggleGroupItem value="table" aria-label="Table">
                  <Table2 />
                  <span className="hidden sm:inline">Table</span>
                </ToggleGroupItem>
                <ToggleGroupItem value="board" aria-label="Board">
                  <KanbanSquare />
                  <span className="hidden sm:inline">Board</span>
                </ToggleGroupItem>
              </ToggleGroup>
            ) : null}
            {status.data?.role === "admin" ? (
              <Button variant="outline" size="sm" asChild>
                <Link href={`/a/crm/import?object=${object}`}>
                  <Upload />
                  Import
                </Link>
              </Button>
            ) : null}
            <Button
              variant="outline"
              size="sm"
              onClick={() => exportRows()}
              disabled={rows.length === 0}
            >
              <Download />
              Export
            </Button>
            {canCreate ? (
              <Button size="sm" onClick={() => setCreating(true)}>
                <Plus />
                New
              </Button>
            ) : null}
          </>
        }
      />

      {list.isError ? (
        <ErrorAlert
          title={`We couldn't load ${def.plural.toLowerCase()}.`}
          error={list.error}
          onRetry={() => void list.refetch()}
        />
      ) : null}

      {noData && !view?.recent ? (
        <Card variant="framed">
          <CardContent>
            <ListEmpty
              object={object}
              onNew={() => setCreating(true)}
              canWrite={canWrite}
              isAdmin={status.data?.role === "admin"}
            />
          </CardContent>
        </Card>
      ) : layout === "board" && hasBoard(object) ? (
        <RecordBoard object={object} state={state} q={q} setQ={setQ} />
      ) : (
        <Card variant="framed">
          <CardHeader className="border-b">
            {selected.size > 0 ? (
              <SelectionBar
                object={object}
                ids={[...selected]}
                onDone={() => setSelected(new Set())}
                onExport={() =>
                  exportRows(rows.filter((r) => selected.has(r.id)))
                }
                canWrite={canWrite}
              />
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="text-muted-foreground absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2" />
                  <Input
                    value={q}
                    onChange={(e) => setQ(e.target.value)}
                    placeholder="Search this list…"
                    aria-label="Search this list"
                    className="h-8 w-44 pl-8 lg:w-60"
                  />
                </div>
                <FilterChips
                  object={object}
                  filters={state.filters}
                  fields={fields}
                  onChange={(f) => setState({ filters: f, page: 1 })}
                />
                <div className="ml-auto">
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="outline" size="sm">
                        <Columns3 />
                        <span className="@max-md/card:sr-only">Columns</span>
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent
                      align="end"
                      className="max-h-80 w-56 overflow-y-auto"
                    >
                      <DropdownMenuLabel>Visible columns</DropdownMenuLabel>
                      {fields
                        .filter(
                          (f) => f.column !== nameCol && f.type !== "long_text",
                        )
                        .map((f) => (
                          <DropdownMenuCheckboxItem
                            key={f.column}
                            checked={columns.visible.includes(f.column)}
                            onCheckedChange={() => columns.toggle(f.column)}
                            onSelect={(e) => e.preventDefault()}
                          >
                            {f.label}
                          </DropdownMenuCheckboxItem>
                        ))}
                      <DropdownMenuSeparator />
                      <DropdownMenuItem onSelect={columns.reset}>
                        Reset to default
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </div>
            )}
          </CardHeader>
          <CardContent className="overflow-x-auto p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-10 pl-4">
                    <Checkbox
                      aria-label="Select all rows on this page"
                      checked={
                        allOnPage
                          ? true
                          : selected.size > 0
                            ? "indeterminate"
                            : false
                      }
                      onCheckedChange={(v) =>
                        setSelected(
                          v === true
                            ? new Set(rows.map((r) => r.id))
                            : new Set(),
                        )
                      }
                    />
                  </TableHead>
                  {visibleFields.map((f) => (
                    <TableHead
                      key={f.column}
                      className={cn(f.type === "currency" && "text-right")}
                    >
                      <SortButton
                        label={f.label}
                        active={
                          state.sort?.column === f.column
                            ? state.sort.asc
                              ? "asc"
                              : "desc"
                            : null
                        }
                        onClick={() =>
                          setState({
                            sort: {
                              column: f.column,
                              asc:
                                state.sort?.column === f.column
                                  ? !state.sort.asc
                                  : true,
                            },
                            page: 1,
                          })
                        }
                        disabled={!!f.custom}
                      />
                    </TableHead>
                  ))}
                  <TableHead className="w-12 pr-4">
                    <span className="sr-only">Actions</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {list.isLoading
                  ? Array.from(
                      { length: Math.min(state.pageSize, 8) },
                      (_, i) => (
                        <TableRow key={i}>
                          <TableCell
                            colSpan={visibleFields.length + 2}
                            className="px-4"
                          >
                            <Skeleton className="h-6" />
                          </TableCell>
                        </TableRow>
                      ),
                    )
                  : null}
                {rows.map((row) => (
                  <TableRow
                    key={row.id}
                    data-state={selected.has(row.id) ? "selected" : undefined}
                    className={cn(peekId === row.id && "bg-primary-subtle")}
                  >
                    <TableCell className="pl-4">
                      <Checkbox
                        aria-label={`Select ${str(row[nameCol], "")}`}
                        checked={selected.has(row.id)}
                        onCheckedChange={(v) => {
                          const next = new Set(selected);
                          if (v === true) next.add(row.id);
                          else next.delete(row.id);
                          setSelected(next);
                        }}
                      />
                    </TableCell>
                    {visibleFields.map((f) => (
                      <TableCell
                        key={f.column}
                        className={cn(
                          "max-w-72 truncate",
                          f.type === "currency" && "text-right",
                        )}
                      >
                        {f.column === nameCol ? (
                          <span className="inline-flex items-center gap-2">
                            <Link
                              href={recordHref(object, row.id)}
                              className="font-medium hover:underline"
                            >
                              {str(row[nameCol], "Untitled")}
                            </Link>
                            {row.linked_org_id || row.linked_user_id ? (
                              <Badge
                                variant="info"
                                className="h-5 rounded-full"
                              >
                                <UserRoundCheck className="size-3" />
                                Signed up
                              </Badge>
                            ) : null}
                            {row.is_converted ? (
                              <Badge
                                variant="success"
                                className="h-5 rounded-full"
                              >
                                Converted
                              </Badge>
                            ) : null}
                          </span>
                        ) : (
                          <FieldValue
                            object={object}
                            fd={f}
                            value={fieldValue(row, f)}
                            currency={currency}
                            variant={
                              BADGE_FIELDS.has(f.column) ? "badge" : "text"
                            }
                          />
                        )}
                      </TableCell>
                    ))}
                    <TableCell className="pr-4 text-right">
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="size-7"
                            aria-label={`Actions for ${str(row[nameCol], "")}`}
                          >
                            <MoreHorizontal />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onSelect={() => setPeekId(row.id)}>
                            <Eye />
                            Peek
                          </DropdownMenuItem>
                          {canWrite ? (
                            <DropdownMenuItem onSelect={() => setEditing(row)}>
                              <Pencil />
                              Edit
                            </DropdownMenuItem>
                          ) : null}
                          {canWrite ? (
                            <DeleteMenuItem object={object} row={row} />
                          ) : null}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                ))}
                {!list.isLoading && rows.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={visibleFields.length + 2}
                      className="text-muted-foreground h-24 text-center"
                    >
                      {view?.recent && !state.q && state.filters.length === 0
                        ? `${def.plural} you open appear here.`
                        : `No ${def.plural.toLowerCase()} match these filters.`}
                    </TableCell>
                  </TableRow>
                ) : null}
              </TableBody>
            </Table>
          </CardContent>
          <CardFooter className="flex-col gap-3 border-t sm:flex-row sm:justify-between">
            <div className="text-muted-foreground flex items-center gap-2 text-sm">
              Rows per page
              <Select
                value={str(state.pageSize)}
                onValueChange={(v) =>
                  setState({ pageSize: Number(v), page: 1 })
                }
              >
                <SelectTrigger
                  size="sm"
                  className="w-18"
                  aria-label="Rows per page"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PAGE_SIZES.map((n) => (
                    <SelectItem key={n} value={str(n)}>
                      {n}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <span>
                · {count.toLocaleString()}{" "}
                {count === 1
                  ? def.label.toLowerCase()
                  : def.plural.toLowerCase()}
              </span>
              {object === "opportunity" ? (
                <span>
                  · Σ{" "}
                  {formatCurrency(
                    rows.reduce((s, r) => s + Number(r.amount ?? 0), 0),
                    currency,
                  )}{" "}
                  on this page
                </span>
              ) : null}
            </div>
            <div className="flex items-center gap-2 text-sm">
              Page {Math.min(state.page, pages)} of {pages}
              <Button
                variant="outline"
                size="icon"
                className="size-8"
                aria-label="Previous page"
                disabled={state.page <= 1}
                onClick={() => setState({ page: state.page - 1 })}
              >
                <ChevronLeft />
              </Button>
              <Button
                variant="outline"
                size="icon"
                className="size-8"
                aria-label="Next page"
                disabled={state.page >= pages}
                onClick={() => setState({ page: state.page + 1 })}
              >
                <ChevronRight />
              </Button>
            </div>
          </CardFooter>
        </Card>
      )}

      <RecordFormDialog
        object={object}
        open={creating}
        onOpenChange={(o) => {
          setCreating(o);
          if (!o && params.get("new")) setState({}, { new: null });
        }}
        onSaved={(row) => router.push(recordHref(object, row.id))}
      />
      {editing ? (
        <RecordFormDialog
          object={object}
          record={editing}
          open
          onOpenChange={(o) => !o && setEditing(null)}
        />
      ) : null}
      <RecordPeek
        object={object}
        id={peekId}
        onClose={() => setPeekId(null)}
        ids={rows.map((r) => r.id)}
        onNavigate={setPeekId}
        viewLabel={view?.label ?? ""}
      />
    </div>
  );
}

function SortButton({
  label,
  active,
  onClick,
  disabled,
}: {
  label: string;
  active: "asc" | "desc" | null;
  onClick: () => void;
  disabled?: boolean;
}) {
  if (disabled) return <span>{label}</span>;
  const Icon =
    active === "asc" ? ArrowUp : active === "desc" ? ArrowDown : ChevronsUpDown;
  return (
    <button
      type="button"
      onClick={onClick}
      className="hover:text-foreground -mx-1 inline-flex items-center gap-1 rounded px-1"
      aria-sort={
        active === "asc"
          ? "ascending"
          : active === "desc"
            ? "descending"
            : undefined
      }
    >
      {label}
      <Icon className={cn("size-3.5", !active && "opacity-40")} />
    </button>
  );
}

function FilterChips({
  object,
  filters,
  fields,
  onChange,
}: {
  object: CrmObjectKey;
  filters: ListFilter[];
  fields: FieldDef[];
  onChange: (filters: ListFilter[]) => void;
}) {
  const [adding, setAdding] = useState(false);
  const picklists = usePicklists();
  const labelFor = (f: ListFilter) => {
    const fd = fields.find((x) => x.column === f.column);
    const values = Array.isArray(f.value)
      ? f.value
      : f.value !== undefined
        ? [f.value]
        : [];
    const shown = values.map((v) =>
      fd?.picklistField
        ? (picklists.find(object, fd.picklistField, v)?.label ?? v)
        : v,
    );
    const op = {
      eq: "",
      neq: "≠ ",
      in: "",
      ilike: "contains ",
      gt: "> ",
      gte: "≥ ",
      lt: "< ",
      lte: "≤ ",
      is_null: "is empty",
      not_null: "is set",
    }[f.op];
    return {
      field: fd?.label ?? f.column,
      value: `${op}${shown.join(", ")}`.trim(),
    };
  };
  return (
    <>
      <Button variant="outline" size="sm" onClick={() => setAdding(true)}>
        Filters
        {filters.length > 0 ? (
          <Badge variant="secondary" className="h-5 rounded-full px-1.5">
            {filters.length}
          </Badge>
        ) : null}
      </Button>
      {filters.map((f, i) => {
        const l = labelFor(f);
        return (
          <span
            key={`${f.column}-${i}`}
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-dashed px-2.5 text-sm"
          >
            <span className="text-muted-foreground">{l.field}</span>
            <span className="font-medium">{l.value}</span>
            <button
              type="button"
              aria-label={`Remove ${l.field} filter`}
              className="hover:bg-muted rounded p-0.5"
              onClick={() => onChange(filters.filter((_, j) => j !== i))}
            >
              <X className="size-3.5" />
            </button>
          </span>
        );
      })}
      {filters.length > 0 ? (
        <Button variant="ghost" size="sm" onClick={() => onChange([])}>
          Clear
        </Button>
      ) : null}
      <AddFilterDialog
        object={object}
        open={adding}
        onOpenChange={setAdding}
        fields={fields}
        onAdd={(f) => onChange([...filters, f])}
      />
    </>
  );
}

function AddFilterDialog({
  object,
  open,
  onOpenChange,
  fields,
  onAdd,
}: {
  object: CrmObjectKey;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  fields: FieldDef[];
  onAdd: (f: ListFilter) => void;
}) {
  const filterable = fields.filter((f) => !f.custom && f.type !== "long_text");
  const [column, setColumn] = useState(filterable[0]?.column ?? "");
  const [op, setOp] = useState<ListFilter["op"]>("eq");
  const [value, setValue] = useState<unknown>(null);
  const fd = filterable.find((f) => f.column === column);
  const ops: { value: ListFilter["op"]; label: string }[] =
    fd?.type === "text" ||
    fd?.type === "email" ||
    fd?.type === "url" ||
    fd?.type === "phone"
      ? [
          { value: "ilike", label: "contains" },
          { value: "eq", label: "equals" },
          { value: "is_null", label: "is empty" },
          { value: "not_null", label: "is set" },
        ]
      : fd?.type === "number" ||
          fd?.type === "currency" ||
          fd?.type === "percent" ||
          fd?.type === "date" ||
          fd?.type === "datetime"
        ? [
            { value: "eq", label: "equals" },
            { value: "gte", label: "on or after / ≥" },
            { value: "lte", label: "on or before / ≤" },
            { value: "is_null", label: "is empty" },
          ]
        : [
            { value: "eq", label: "equals" },
            { value: "neq", label: "not equal to" },
            { value: "is_null", label: "is empty" },
            { value: "not_null", label: "is set" },
          ];
  const needsValue = op !== "is_null" && op !== "not_null";
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Add a filter</DialogTitle>
          <DialogDescription>
            Narrow this list by a field value.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          <div className="space-y-1.5">
            <Label>Field</Label>
            <Select
              value={column}
              onValueChange={(v) => {
                setColumn(v);
                setValue(null);
                setOp("eq");
              }}
            >
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {filterable.map((f) => (
                  <SelectItem key={f.column} value={f.column}>
                    {f.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Operator</Label>
            <Select
              value={op}
              onValueChange={(v) => setOp(v as ListFilter["op"])}
            >
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ops.map((o) => (
                  <SelectItem key={o.value} value={o.value}>
                    {o.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {needsValue && fd ? (
            <div className="space-y-1.5">
              <Label>Value</Label>
              <FieldInput
                object={object}
                fd={{ ...fd, required: false }}
                value={value}
                onChange={setValue}
              />
            </div>
          ) : null}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            disabled={needsValue && (value === null || value === "")}
            onClick={() => {
              const v =
                typeof value === "boolean"
                  ? str(value)
                  : (value as string | null);
              onAdd({
                column,
                op,
                value: needsValue
                  ? op === "ilike"
                    ? `%${v}%`
                    : (v ?? undefined)
                  : undefined,
              });
              onOpenChange(false);
              setValue(null);
            }}
          >
            Apply
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function SelectionBar({
  object,
  ids,
  onDone,
  onExport,
  canWrite,
}: {
  object: CrmObjectKey;
  ids: string[];
  onDone: () => void;
  onExport: () => void;
  canWrite: boolean;
}) {
  const [dialog, setDialog] = useState<"owner" | "edit" | "delete" | null>(
    null,
  );
  const def = CRM_OBJECTS[object];
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Checkbox checked aria-label="Clear selection" onCheckedChange={onDone} />
      <span className="mr-2 text-sm font-medium">{ids.length} selected</span>
      <Button variant="outline" size="sm" onClick={onExport}>
        <Download />
        Export
      </Button>
      {canWrite ? (
        <>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setDialog("owner")}
          >
            <UserRound />
            Change Owner
          </Button>
          {BULK_FIELDS[object] ? (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setDialog("edit")}
            >
              <Pencil />
              Edit
            </Button>
          ) : null}
          <Button
            variant="outline"
            size="sm"
            className="text-destructive"
            onClick={() => setDialog("delete")}
          >
            <Trash2 />
            Delete
          </Button>
        </>
      ) : null}
      <Button variant="ghost" size="sm" className="ml-auto" onClick={onDone}>
        Cancel
      </Button>
      {dialog === "owner" ? (
        <ChangeOwnerDialog
          object={object}
          ids={ids}
          onClose={() => setDialog(null)}
          onDone={onDone}
        />
      ) : null}
      {dialog === "edit" ? (
        <BulkEditDialog
          object={object}
          ids={ids}
          onClose={() => setDialog(null)}
          onDone={onDone}
        />
      ) : null}
      <BulkDeleteDialog
        open={dialog === "delete"}
        object={object}
        ids={ids}
        label={`${ids.length} ${ids.length === 1 ? def.label.toLowerCase() : def.plural.toLowerCase()}`}
        onClose={() => setDialog(null)}
        onDone={onDone}
      />
    </div>
  );
}

function ChangeOwnerDialog({
  object,
  ids,
  onClose,
  onDone,
}: {
  object: CrmObjectKey;
  ids: string[];
  onClose: () => void;
  onDone: () => void;
}) {
  const setOwner = useSetOwner(object);
  const [owner, setOwnerId] = useState<unknown>(null);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Change owner</DialogTitle>
          <DialogDescription>
            Assign {ids.length} {ids.length === 1 ? "record" : "records"} to a
            CRM member. They&apos;ll get a notification.
          </DialogDescription>
        </DialogHeader>
        <FieldInput
          object={object}
          fd={{
            column: "owner_id",
            sfApiName: "OwnerId",
            label: "Owner",
            type: "user",
            section: "",
          }}
          value={owner}
          onChange={setOwnerId}
        />
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={!owner || setOwner.isPending}
            onClick={() =>
              setOwner.mutate(
                { ids, owner: str(owner) },
                {
                  onSuccess: (n) => {
                    toast.success(`Changed the owner of ${str(n)} records.`);
                    onClose();
                    onDone();
                  },
                  onError: (e) => toast.error(messageOf(e)),
                },
              )
            }
          >
            Change Owner
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function BulkEditDialog({
  object,
  ids,
  onClose,
  onDone,
}: {
  object: CrmObjectKey;
  ids: string[];
  onClose: () => void;
  onDone: () => void;
}) {
  const fields = useObjectFields(object);
  const bulk = useBulkUpdate(object);
  const allowed = fields.filter((f) => BULK_FIELDS[object]?.includes(f.column));
  const [column, setColumn] = useState(allowed[0]?.column ?? "");
  const [value, setValue] = useState<unknown>(null);
  const fd = allowed.find((f) => f.column === column);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Edit {ids.length} records</DialogTitle>
          <DialogDescription>
            Set one field to the same value on every selected record.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          <div className="space-y-1.5">
            <Label>Field</Label>
            <Select
              value={column}
              onValueChange={(v) => {
                setColumn(v);
                setValue(null);
              }}
            >
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {allowed.map((f) => (
                  <SelectItem key={f.column} value={f.column}>
                    {f.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {fd ? (
            <div className="space-y-1.5">
              <Label>New value</Label>
              <FieldInput
                object={object}
                fd={{ ...fd, required: true }}
                value={value}
                onChange={setValue}
              />
            </div>
          ) : null}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={!value || bulk.isPending}
            onClick={() =>
              bulk.mutate(
                { ids, field: column, value: str(value) },
                {
                  onSuccess: (n) => {
                    toast.success(`Updated ${str(n)} records.`);
                    onClose();
                    onDone();
                  },
                  onError: (e) => toast.error(messageOf(e)),
                },
              )
            }
          >
            Apply
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function BulkDeleteDialog({
  open,
  object,
  ids,
  label,
  onClose,
  onDone,
}: {
  open: boolean;
  object: CrmObjectKey;
  ids: string[];
  label: string;
  onClose: () => void;
  onDone: () => void;
}) {
  const del = useDeleteRecords(object);
  return (
    <AlertDialog open={open} onOpenChange={(o) => !o && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete {label}?</AlertDialogTitle>
          <AlertDialogDescription>
            They move to the Recycle Bin, where an admin can restore them for 30
            days.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction
            className="bg-destructive hover:bg-destructive/90 text-white"
            onClick={() =>
              del.mutate(ids, {
                onSuccess: () => {
                  toast.success(`Deleted ${label}.`);
                  onDone();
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
  );
}

function DeleteMenuItem({
  object,
  row,
}: {
  object: CrmObjectKey;
  row: CrmRow;
}) {
  const [open, setOpen] = useState(false);
  const title = str(row[CRM_OBJECTS[object].titleField], "");
  return (
    <>
      <DropdownMenuItem
        className="text-destructive"
        onSelect={(e) => {
          e.preventDefault();
          setOpen(true);
        }}
      >
        <Trash2 />
        Delete
      </DropdownMenuItem>
      <BulkDeleteDialog
        open={open}
        object={object}
        ids={[row.id]}
        label={`"${title}"`}
        onClose={() => setOpen(false)}
        onDone={() => setOpen(false)}
      />
    </>
  );
}

const EMPTY_COPY: Record<CrmObjectKey, string> = {
  lead: "Add one by hand, import a CSV from Salesforce or HubSpot, or try the CRM with sample data.",
  account:
    "Accounts appear here when organizations sign up to your product, or add and import them yourself.",
  contact:
    "People who sign up to your product appear here automatically. You can also add and import contacts.",
  opportunity:
    "Track deals through your pipeline. Convert a lead or add an opportunity to an account.",
  case: "Support cases from your customers: logged here, sent in from the client portal, or by email.",
  task: "Tasks you create or are assigned to you appear here.",
  event: "Meetings you log or sync from Google Calendar appear here.",
  note: "Notes you add to records appear here.",
};

function ListEmpty({
  object,
  onNew,
  canWrite,
  isAdmin,
}: {
  object: CrmObjectKey;
  onNew: () => void;
  canWrite: boolean;
  isAdmin: boolean;
}) {
  const def = CRM_OBJECTS[object];
  const load = useLoadSampleData();
  return (
    <EmptyState
      icon={OBJECT_ICONS[object]}
      title={`No ${def.plural.toLowerCase()} yet`}
      description={EMPTY_COPY[object]}
    >
      {canWrite ? (
        <Button onClick={onNew}>
          <Plus />
          New {def.label}
        </Button>
      ) : null}
      {isAdmin ? (
        <>
          <Button variant="outline" asChild>
            <Link href={`/a/crm/import?object=${object}`}>
              <Upload />
              Import
            </Link>
          </Button>
          <Button
            variant="ghost"
            disabled={load.isPending}
            onClick={() =>
              load.mutate(undefined, {
                onSuccess: () => toast.success("Sample data loaded."),
                onError: (e) => toast.error(messageOf(e)),
              })
            }
          >
            <Database />
            Load sample data
          </Button>
        </>
      ) : null}
    </EmptyState>
  );
}
