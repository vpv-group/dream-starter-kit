import { z } from "zod";

import type { FieldDef } from "../registry";

const blankToNull = (v: unknown) =>
  typeof v === "string" && v.trim() === "" ? null : v;

function fieldSchema(fd: FieldDef): z.ZodType {
  let s: z.ZodType;
  switch (fd.type) {
    case "email":
      s = z.string().trim().pipe(z.email("Enter a valid email"));
      break;
    case "url":
      s = z
        .string()
        .trim()
        .regex(/^(https?:\/\/)?[^\s.]+\.[^\s]{2,}$/i, "Enter a valid URL");
      break;
    case "number":
      s = z.coerce.number().int("Enter a whole number");
      break;
    case "currency":
      s = z.coerce.number().min(-1e15).max(1e15);
      break;
    case "percent":
      s = z.coerce.number().min(0, "0–100").max(100, "0–100");
      break;
    case "date":
      s = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Enter a date");
      break;
    case "datetime":
      s = z.string().min(1);
      break;
    case "checkbox":
      return z.boolean().default(false);
    case "multi_picklist":
      s = z.array(z.string());
      break;
    case "lookup":
    case "user":
      s = z.uuid();
      break;
    default:
      s = z.string().trim();
      if (fd.maxLength)
        s = (s as z.ZodString).max(
          fd.maxLength,
          `At most ${fd.maxLength} characters`,
        );
  }
  if (fd.required) {
    const message = `${fd.label} is required`;
    if (s instanceof z.ZodString) s = s.min(1, message);
    return z.preprocess(
      blankToNull,
      z
        .unknown()
        .refine((v) => v !== null && v !== undefined, { message })
        .pipe(s as z.ZodType<unknown, NonNullable<unknown>>),
    );
  }
  return z.preprocess(blankToNull, s.nullable().optional());
}

/**
 * Zod schema for a record form or API payload, from the registry plus
 * custom fields. Read-only fields are excluded; custom fields (`X__c`) are
 * validated too and belong in `custom_fields` when saved (see splitCustom).
 */
export function buildRecordSchema(
  fields: readonly FieldDef[],
  opts: { partial?: boolean } = {},
) {
  const shape: Record<string, z.ZodType> = {};
  for (const fd of fields) {
    if (fd.readOnly) continue;
    shape[fd.column] = fieldSchema(fd);
  }
  const obj = z.object(shape);
  return opts.partial ? obj.partial() : obj;
}

/** Split validated values into table columns and the custom_fields jsonb. */
export function splitCustom(
  values: Record<string, unknown>,
  fields: readonly FieldDef[],
): { columns: Record<string, unknown>; custom: Record<string, unknown> } {
  const customKeys = new Set(
    fields.filter((fd) => fd.custom).map((fd) => fd.column),
  );
  const columns: Record<string, unknown> = {};
  const custom: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(values)) {
    if (v === undefined) continue;
    (customKeys.has(k) ? custom : columns)[k] = v;
  }
  return { columns, custom };
}
