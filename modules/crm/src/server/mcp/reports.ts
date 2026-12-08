/**
 * Reports: the CRM Home dashboard numbers and simple grouped reports.
 */
import { z } from "zod";

import { toolError } from "@acme/mod-kit/mcp";

import type { CrmCtx } from "./shared";
import { filterSchema } from "./records";
import {
  callerDb,
  crmTool,
  loadMembers,
  memberLabel,
  must,
  scopeOf,
  todayUtc,
} from "./shared";

const dateSchema = z.iso.date().describe("YYYY-MM-DD");

/** The current calendar quarter, as CRM Home's "This quarter". */
export function quarterOf(today: string): { from: string; to: string } {
  const y = Number(today.slice(0, 4));
  const q = Math.floor((Number(today.slice(5, 7)) - 1) / 3);
  const from = new Date(Date.UTC(y, q * 3, 1));
  const to = new Date(Date.UTC(y, q * 3 + 3, 0));
  return {
    from: from.toISOString().slice(0, 10),
    to: to.toISOString().slice(0, 10),
  };
}

async function currency(ctx: CrmCtx): Promise<string> {
  const { data } = await callerDb(ctx)
    .from("mod_crm_settings")
    .select("currency_iso_code")
    .eq("scope_id", scopeOf(ctx))
    .maybeSingle();
  return data?.currency_iso_code ?? "USD";
}

const pipelineSummary = crmTool({
  name: "crm_pipeline_summary",
  title: "Pipeline summary",
  description:
    "The CRM Home numbers for a date range (default: this quarter): pipeline " +
    "by stage (deals, amount, expected), revenue won and the quarterly " +
    "target, open deals, new customers and sign-ups (with the previous " +
    "period), leads by source, tasks due and deals closing this week. " +
    "Amounts are in the CRM currency.",
  readOnly: true,
  idempotent: true,
  access: { object: "opportunity", action: "read", account_scoped: false },
  inputSchema: {
    from: dateSchema.optional(),
    to: dateSchema.optional(),
  },
  run: async (args, ctx) => {
    const q = quarterOf(todayUtc());
    const from = args.from ?? q.from;
    const to = args.to ?? q.to;
    if (from > to) toolError("`from` is after `to`.");
    const [data, cur] = await Promise.all([
      must(
        ctx,
        callerDb(ctx).rpc("mod_crm_dashboard", {
          _scope: scopeOf(ctx),
          _from: from,
          _to: to,
        }),
        "read the pipeline",
      ),
      currency(ctx),
    ]);
    return { from, to, currency: cur, ...(data as Record<string, unknown>) };
  },
});

const report = crmTool({
  name: "crm_report",
  title: "Run a report",
  description:
    "Count records, or sum / average a number field, grouped by a picklist " +
    "(e.g. stage_name, status, lead_source), by `owner` or by `month`, with " +
    "filters and a date range. Objects: account, contact, lead, opportunity, " +
    "case, task. The date range and month grouping use `date_field` (default " +
    "close_date for opportunities, else created_at). Amounts are in the CRM currency.",
  readOnly: true,
  idempotent: true,
  access: { object: "any", action: "read", account_scoped: false },
  inputSchema: {
    object: z.enum([
      "account",
      "contact",
      "lead",
      "opportunity",
      "case",
      "task",
    ]),
    measure: z.enum(["count", "sum", "avg"]).default("count"),
    field: z
      .string()
      .max(100)
      .optional()
      .describe(
        "Number field for sum/avg, e.g. amount, expected_revenue, annual_revenue, or a custom number field.",
      ),
    group_by: z
      .string()
      .max(100)
      .optional()
      .describe(
        'A picklist field, "owner" or "month"; leave out for one total.',
      ),
    filters: z
      .array(filterSchema)
      .max(10)
      .optional()
      .describe("AND-ed filters."),
    date_field: z.string().max(60).optional(),
    from: dateSchema.optional(),
    to: dateSchema.optional(),
    limit: z
      .number()
      .int()
      .min(1)
      .max(200)
      .optional()
      .describe("Most groups to return (default 50)."),
  },
  run: async (args, ctx) => {
    if (args.measure !== "count" && !args.field)
      toolError(
        `${args.measure} needs a number \`field\`.`,
        "e.g. amount for opportunities.",
      );
    const filters = (args.filters ?? []).map((f) => {
      if (f.op !== "is_null" && f.op !== "not_null" && f.value === undefined)
        toolError(`Filter on ${f.field} with ${f.op} needs a value.`);
      return {
        field: f.field.replace(/^custom_fields\./, ""),
        op: f.op,
        value: Array.isArray(f.value)
          ? f.value.map(String).join("|")
          : f.value === undefined
            ? null
            : String(f.value),
      };
    });
    const [rows, cur] = await Promise.all([
      must(
        ctx,
        callerDb(ctx).rpc("mod_crm_report", {
          _scope: scopeOf(ctx),
          _object: args.object,
          _measure: args.measure,
          _field: args.field?.replace(/^custom_fields\./, ""),
          _group_by: args.group_by?.replace(/^custom_fields\./, ""),
          _filters: filters,
          _date_field: args.date_field,
          _from: args.from,
          _to: args.to,
          _limit: args.limit ?? 50,
        }),
        "run the report",
      ),
      currency(ctx),
    ]);
    let labels = new Map<string, string>();
    if (args.group_by === "owner") {
      labels = new Map(
        (await loadMembers(ctx)).map((m) => [m.user_id, memberLabel(m)]),
      );
    }
    return {
      object: args.object,
      measure: args.measure,
      field: args.field ?? null,
      group_by: args.group_by ?? null,
      currency: cur,
      rows: rows.map((r) => ({
        group: r.group_key,
        ...(args.group_by === "owner" && r.group_key
          ? { label: labels.get(r.group_key) ?? r.group_key }
          : {}),
        value: Number(r.value),
        records: Number(r.records),
      })),
    };
  },
});

export const reportTools = [pipelineSummary, report];
