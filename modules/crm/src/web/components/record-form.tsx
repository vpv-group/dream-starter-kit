"use client";

import { useMemo, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { Controller, useForm } from "react-hook-form";

import { Button } from "@acme/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@acme/ui/dialog";
import { Label } from "@acme/ui/label";
import { Skeleton } from "@acme/ui/skeleton";
import { Switch } from "@acme/ui/switch";
import { toast } from "@acme/ui/toast";

import type { CrmRow } from "../../hooks/use-crm";
import type { CrmObjectKey, FieldDef } from "../../registry";
import { str } from "../../data/format";
import {
  messageOf,
  useFieldDefinitions,
  useObjectFields,
  usePicklists,
  useSaveRecord,
  useUserId,
} from "../../hooks/use-crm";
import {
  CRM_OBJECTS,
  editableFields,
  quickCreateFields,
  sectionsFor,
} from "../../registry";
import { buildRecordSchema, splitCustom } from "../../validators/record";
import { FieldInput, fieldValue } from "./fields";
import { SectionBar } from "./primitives";

const WIDE: FieldDef["type"][] = ["long_text"];

export interface RecordFormProps {
  object: CrmObjectKey;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Edit this record; create when omitted. */
  record?: CrmRow | null;
  /** Prefilled values for a new record (e.g. account_id from a parent). */
  defaults?: Record<string, unknown>;
  onSaved?: (row: CrmRow) => void;
  /** Start with every field visible. */
  showAllInitially?: boolean;
}

export function RecordFormDialog(props: RecordFormProps) {
  const { object, open, onOpenChange, record } = props;
  const def = CRM_OBJECTS[object];
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[90vh] flex-col gap-0 p-0 sm:max-w-2xl">
        <DialogHeader className="border-b px-6 pt-5 pb-3">
          <DialogTitle className="text-center">
            {record
              ? `Edit ${str(record[def.titleField] ?? def.label)}`
              : `New ${def.label}`}
          </DialogTitle>
          <DialogDescription className="sr-only">
            {record
              ? `Edit this ${def.label.toLowerCase()}`
              : `Create a ${def.label.toLowerCase()}`}
          </DialogDescription>
        </DialogHeader>
        {open ? <RecordFormGate {...props} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function RecordFormGate(props: RecordFormProps) {
  const picklists = usePicklists();
  const defs = useFieldDefinitions();
  if (!picklists.isSuccess || !defs.isSuccess) {
    return (
      <div className="space-y-3 p-6">
        <Skeleton className="h-8" />
        <Skeleton className="h-8" />
        <Skeleton className="h-8" />
      </div>
    );
  }
  return <RecordFormBody {...props} />;
}

function RecordFormBody({
  object,
  record,
  defaults,
  onSaved,
  onOpenChange,
  showAllInitially,
}: RecordFormProps) {
  const allFields = useObjectFields(object);
  const picklists = usePicklists();
  const userId = useUserId();
  const save = useSaveRecord(object);
  const [showAll, setShowAll] = useState(!!record || !!showAllInitially);
  const editable = useMemo(() => editableFields(allFields), [allFields]);
  const schema = useMemo(() => buildRecordSchema(editable), [editable]);

  // Initial values are computed once per open (the body remounts each time),
  // after picklists and custom fields have loaded.
  const [initial] = useState(() => {
    const v: Record<string, unknown> = {};
    for (const fd of editable) {
      if (record)
        v[fd.column] =
          fieldValue(record, fd) ?? (fd.type === "checkbox" ? false : null);
      else if (fd.type === "checkbox") v[fd.column] = false;
      else if (fd.type === "user" && fd.column === "owner_id")
        v[fd.column] = userId;
      else if (fd.picklistField) {
        v[fd.column] =
          picklists.get(object, fd.picklistField).find((p) => p.is_default)
            ?.value ?? null;
      } else v[fd.column] = null;
    }
    if (!record && object === "opportunity") {
      const firstStage = picklists.get("opportunity", "stage_name")[0]?.value;
      v.stage_name = v.stage_name ?? firstStage ?? null;
    }
    return { ...v, ...(record ? {} : defaults) };
  });

  const form = useForm<Record<string, unknown>>({
    resolver: zodResolver(schema as never) as never,
    defaultValues: initial,
  });

  const visible = showAll ? editable : quickCreateFields(editable);
  const sections = sectionsFor(object, visible).filter((s) =>
    visible.some((f) => f.section === s),
  );
  const errors = form.formState.errors;

  const submit = (andNew: boolean) =>
    form.handleSubmit(async (values) => {
      const { columns, custom } = splitCustom(values, editable);
      try {
        const row = await save.mutateAsync({
          id: record?.id,
          values: columns,
          custom,
          previousCustom:
            (record?.custom_fields as Record<string, unknown> | undefined) ??
            {},
        });
        toast.success(
          `${CRM_OBJECTS[object].label} "${str(row[CRM_OBJECTS[object].titleField], "")}" was saved.`,
        );
        onSaved?.(row);
        if (andNew) form.reset({ ...initial });
        else onOpenChange(false);
      } catch (err) {
        toast.error(messageOf(err));
      }
    });

  return (
    <form
      className="flex min-h-0 flex-1 flex-col"
      onSubmit={(e) => {
        void submit(false)(e);
      }}
      noValidate
    >
      <div className="flex items-center justify-between border-b px-6 py-2">
        <label className="flex items-center gap-2 text-sm">
          <Switch
            checked={showAll}
            onCheckedChange={setShowAll}
            aria-label="Show all fields"
          />
          Show all fields
        </label>
        <span className="text-muted-foreground text-xs">
          <span className="text-destructive">*</span> = Required information
        </span>
      </div>
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-6 py-4">
        {sections.map((section) => (
          <div key={section} className="space-y-4">
            <SectionBar>{section}</SectionBar>
            <div className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
              {visible
                .filter((fd) => fd.section === section)
                .map((fd) => {
                  const err = errors[fd.column]?.message;
                  const id = `crm-${object}-${fd.column}`;
                  return (
                    <div
                      key={fd.column}
                      className={
                        WIDE.includes(fd.type)
                          ? "space-y-1.5 sm:col-span-2"
                          : "space-y-1.5"
                      }
                    >
                      <Label htmlFor={id}>
                        {fd.required ? (
                          <span className="text-destructive mr-0.5">*</span>
                        ) : null}
                        {fd.label}
                      </Label>
                      <Controller
                        control={form.control}
                        name={fd.column}
                        render={({ field }) => (
                          <FieldInput
                            id={id}
                            object={object}
                            fd={fd}
                            value={field.value}
                            onChange={field.onChange}
                            invalid={!!err}
                            pipelineId={
                              record?.pipeline_id as string | null | undefined
                            }
                          />
                        )}
                      />
                      {fd.helpText ? (
                        <p className="text-muted-foreground text-xs">
                          {fd.helpText}
                        </p>
                      ) : null}
                      {err ? (
                        <p className="text-destructive text-xs">{str(err)}</p>
                      ) : null}
                    </div>
                  );
                })}
            </div>
          </div>
        ))}
        {Object.keys(errors).length > 0 ? (
          <p role="alert" className="text-destructive text-sm">
            Review the errors on this page.
          </p>
        ) : null}
      </div>
      <DialogFooter className="border-t px-6 py-3">
        <Button
          type="button"
          variant="outline"
          onClick={() => onOpenChange(false)}
        >
          Cancel
        </Button>
        {!record ? (
          <Button
            type="button"
            variant="outline"
            disabled={save.isPending}
            onClick={() => void submit(true)()}
          >
            Save &amp; New
          </Button>
        ) : null}
        <Button type="submit" disabled={save.isPending}>
          {save.isPending ? "Saving…" : "Save"}
        </Button>
      </DialogFooter>
    </form>
  );
}
