/**
 * Activities, notes and cases: tasks to do, calls and meetings logged,
 * notes, the timeline and case comments. Creating and editing tasks in
 * general uses the record tools (object "task").
 */
import { z } from "zod";

import { decodeCursor, pageOf, pageSize, toolError } from "@acme/mod-kit/mcp";

import type { CrmObjectKey } from "../../registry";
import type { CrmCtx, Row } from "./shared";
import { afterCondition, treeAnd } from "../../data/list-query";
import { CRM_OBJECTS } from "../../registry";
import { limitToGrant } from "./authz";
import {
  anyDb,
  callerDb,
  crmTool,
  dbError,
  idSchema,
  loadMembers,
  must,
  mustMaybe,
  objectSchema,
  recordUrl,
  refOf,
  resolveMember,
  scopeOf,
  shapeRecord,
  titlesFor,
  todayUtc,
} from "./shared";

const LINK_OBJECTS = ["account", "contact", "lead", "opportunity"] as const;
type LinkObject = (typeof LINK_OBJECTS)[number];
const linkSchema = z.object({ object: z.enum(LINK_OBJECTS), id: idSchema });

/* -------------------------------------------------------------------------- */
/* Tasks                                                                       */
/* -------------------------------------------------------------------------- */

const TASK_COLUMNS =
  "id, subject, status, priority, activity_date, is_closed, completed_date_time, task_subtype, owner_id, account_id, contact_id, lead_id, opportunity_id, description, visible_to_client, assigned_to_client";

const listTasks = crmTool({
  name: "crm_list_tasks",
  title: "List tasks",
  description:
    "Tasks to do: `my` (yours, the default), `overdue` (yours, due before " +
    "today), `today` (yours, due today) or `all`; open by default. Narrow to " +
    "one record (an account, contact, lead or opportunity) or an owner. " +
    "Dates are UTC. Ordered by due date; page with `after`.",
  readOnly: true,
  idempotent: true,
  access: { object: "task", action: "read", account_scoped: true },
  inputSchema: {
    scope: z.enum(["my", "overdue", "today", "all"]).default("my"),
    status: z
      .enum(["open", "closed", "any"])
      .default("open")
      .describe("Ignored for overdue and today (always open)."),
    record: linkSchema.optional().describe("Only tasks linked to this record."),
    owner: z
      .string()
      .max(320)
      .optional()
      .describe(
        "Only this owner's tasks (\"me\", a user id or an email); overrides the scope's owner.",
      ),
    limit: z.number().int().min(1).max(100).optional(),
    after: z.string().max(2000).optional(),
  },
  run: async (args, ctx) => {
    const scope = scopeOf(ctx);
    const limit = pageSize(args.limit);
    const cursor = args.after ? decodeCursor(args.after) : null;
    const today = todayUtc();
    const parts: string[] = [];
    let ownerId: string | null = args.scope === "all" ? null : ctx.userId;
    if (args.owner)
      ownerId = resolveMember(ctx, await loadMembers(ctx), args.owner).user_id;
    if (ownerId) parts.push(`owner_id.eq.${ownerId}`);
    const status =
      args.scope === "overdue" || args.scope === "today" ? "open" : args.status;
    if (status === "open") parts.push("is_closed.eq.false");
    if (status === "closed") parts.push("is_closed.eq.true");
    if (args.scope === "overdue") parts.push(`activity_date.lt.${today}`);
    if (args.scope === "today") parts.push(`activity_date.eq.${today}`);
    if (args.record)
      parts.push(`${args.record.object}_id.eq.${args.record.id}`);
    if (cursor)
      parts.push(afterCondition("activity_date", true, cursor.v[0], cursor.id));

    let q = anyDb(ctx)
      .from("mod_crm_tasks")
      .select(TASK_COLUMNS)
      .eq("scope_id", scope)
      .is("deleted_at", null);
    if (parts.length) q = q.or(treeAnd(parts));
    q = limitToGrant(q, "task", ctx.grant);
    const rows = (await must(
      ctx,
      q
        .order("activity_date", { ascending: true, nullsFirst: false })
        .order("id")
        .limit(limit + 1),
      "list tasks",
    )) as unknown as Row[];
    const page = pageOf(rows, limit, (r) => ({
      v: [(r.activity_date ?? null) as string | null],
      id: r.id,
    }));
    return {
      today,
      items: page.items.map((r) => ({
        ...shapeRecord(ctx, "task", r),
        overdue:
          !r.is_closed &&
          typeof r.activity_date === "string" &&
          r.activity_date < today,
      })),
      next_cursor: page.next_cursor,
    };
  },
});

const completeTask = crmTool({
  name: "crm_complete_task",
  title: "Complete or reopen a task",
  description:
    "Mark a task completed (`done: true`, the default) or reopen it " +
    "(`done: false`). To change anything else on a task use crm_update_record.",
  idempotent: true,
  access: { object: "task", action: "write", account_scoped: true },
  inputSchema: {
    id: idSchema,
    done: z.boolean().default(true),
  },
  run: async (args, ctx) => {
    const rows = (await must(
      ctx,
      anyDb(ctx)
        .from("mod_crm_tasks")
        .update({ status: args.done ? "Completed" : "Not Started" })
        .eq("id", args.id)
        .is("deleted_at", null)
        .select(TASK_COLUMNS),
      args.done ? "complete the task" : "reopen the task",
    )) as unknown as Row[];
    const row = rows[0];
    if (!row)
      toolError(
        "No open task with that id that you can edit.",
        "Find it with crm_list_tasks; reps may only edit tasks the visibility settings allow.",
      );
    return { done: row.is_closed, task: shapeRecord(ctx, "task", row) };
  },
});

/* -------------------------------------------------------------------------- */
/* Logging calls, meetings, emails and notes                                   */
/* -------------------------------------------------------------------------- */

const EVENT_TYPE: Record<string, string> = {
  call: "Call",
  meeting: "Meeting",
  email: "Email",
};
const DEFAULT_MINUTES: Record<string, number> = {
  call: 15,
  meeting: 30,
  email: 0,
};

/** Link columns (first record of each object) and extra relations. */
function splitLinks(links: { object: LinkObject; id: string }[]) {
  const columns: Record<string, string> = {};
  const extra: { object: LinkObject; id: string }[] = [];
  for (const l of links) {
    const col = `${l.object}_id`;
    if (columns[col] === undefined) columns[col] = l.id;
    else if (columns[col] !== l.id) extra.push(l);
  }
  return { columns, extra };
}

const logActivity = crmTool({
  name: "crm_log_activity",
  title: "Log a call, meeting, email or note",
  description:
    "Record something that happened, linked to one or more records (accounts, " +
    "contacts, leads, opportunities): a call, meeting or email is logged as " +
    "an event at `when` (default now); a note is added with its text. It " +
    "shows on each linked record's timeline. For a to-do, create a task with " +
    "crm_create_record instead.",
  access: { object: "event", action: "create", account_scoped: true },
  inputSchema: {
    kind: z.enum(["call", "meeting", "email", "note"]),
    subject: z
      .string()
      .trim()
      .min(1)
      .max(255)
      .describe("Subject (the note's title for notes)."),
    body: z
      .string()
      .max(32000)
      .optional()
      .describe("Details, minutes or the note's text (Markdown)."),
    when: z.iso
      .datetime({ offset: true })
      .optional()
      .describe("When it happened (ISO 8601); default now."),
    duration_minutes: z
      .number()
      .int()
      .min(0)
      .max(24 * 60)
      .optional(),
    links: z.array(linkSchema).min(1).max(10),
    owner: z
      .string()
      .max(320)
      .optional()
      .describe(
        'Whose activity it is ("me", a user id or an email); default you.',
      ),
  },
  auditRefs: (args, result) => ({
    object: args.kind === "note" ? "note" : "event",
    id: String(
      (result as { record?: { id?: string } } | undefined)?.record?.id ?? "",
    ),
  }),
  run: async (args, ctx) => {
    const scope = scopeOf(ctx);
    const { columns, extra } = splitLinks(args.links);
    const owner = args.owner
      ? resolveMember(ctx, await loadMembers(ctx), args.owner).user_id
      : undefined;
    const object: CrmObjectKey = args.kind === "note" ? "note" : "event";
    let values: Record<string, unknown>;
    if (args.kind === "note") {
      values = { title: args.subject, body: args.body ?? null };
    } else {
      const start = args.when ? new Date(args.when) : new Date();
      const minutes = args.duration_minutes ?? DEFAULT_MINUTES[args.kind] ?? 0;
      values = {
        subject: args.subject,
        description: args.body ?? null,
        type: EVENT_TYPE[args.kind],
        start_date_time: start.toISOString(),
        end_date_time: new Date(
          start.getTime() + minutes * 60_000,
        ).toISOString(),
      };
    }
    const row = (await must(
      ctx,
      anyDb(ctx)
        .from(CRM_OBJECTS[object].table)
        .insert({
          ...values,
          ...columns,
          scope_id: scope,
          ...(owner ? { owner_id: owner } : {}),
        })
        .select("*")
        .single(),
      `log the ${args.kind}`,
    )) as unknown as Row;
    const failedLinks: Record<string, unknown>[] = [];
    for (const l of extra) {
      const { error } = await callerDb(ctx)
        .from("mod_crm_activity_relations")
        .insert({
          scope_id: scope,
          activity_type: object,
          activity_id: row.id,
          record_object: l.object,
          record_id: l.id,
        });
      if (error) failedLinks.push({ ...l, error: error.message });
    }
    return {
      logged: args.kind,
      record: shapeRecord(ctx, object, row),
      linked: args.links.length - failedLinks.length,
      ...(failedLinks.length ? { failed_links: failedLinks } : {}),
    };
  },
});

const updateNote = crmTool({
  name: "crm_update_note",
  title: "Edit a note",
  description:
    "Change a note: `append` or `prepend` text to its body (on a new " +
    "paragraph), `replace` the body, or `rename` it (new title).",
  access: { object: "note", action: "write", account_scoped: true },
  inputSchema: {
    id: idSchema,
    mode: z.enum(["append", "prepend", "replace", "rename"]),
    text: z.string().max(32000),
  },
  run: async (args, ctx) => {
    const db = anyDb(ctx);
    const current = await mustMaybe<{
      id: string;
      title: string;
      body: string | null;
    } | null>(
      ctx,
      db
        .from("mod_crm_notes")
        .select("id, title, body")
        .eq("id", args.id)
        .is("deleted_at", null)
        .maybeSingle(),
      "read the note",
    );
    if (!current)
      toolError(
        "No note with that id that you can see.",
        "Find notes with crm_list_records (object note).",
      );
    const body = current.body ?? "";
    const patch =
      args.mode === "rename"
        ? { title: args.text.trim() || current.title }
        : {
            body:
              args.mode === "replace"
                ? args.text
                : args.mode === "append"
                  ? body
                    ? `${body}\n\n${args.text}`
                    : args.text
                  : body
                    ? `${args.text}\n\n${body}`
                    : args.text,
          };
    const rows = (await must(
      ctx,
      db.from("mod_crm_notes").update(patch).eq("id", args.id).select("*"),
      "edit the note",
    )) as unknown as Row[];
    const row = rows[0];
    if (!row)
      toolError("You can't edit this note.", "Ask its owner or a CRM manager.");
    return { updated: true, record: shapeRecord(ctx, "note", row) };
  },
});

/* -------------------------------------------------------------------------- */
/* Timeline                                                                    */
/* -------------------------------------------------------------------------- */

const TIMELINE_OBJECTS: Record<string, CrmObjectKey> = {
  task: "task",
  event: "event",
  note: "note",
  case_comment: "case",
};

const getTimeline = crmTool({
  name: "crm_get_timeline",
  title: "A record's activity timeline",
  description:
    "What happened on a record, newest first: tasks, events, notes, emails, " +
    "case comments, product events (sign-ups, billing, sign-ins) and field " +
    "changes. An account's timeline includes its contacts'. Page back with " +
    "`before` (the previous page's `next_before`).",
  readOnly: true,
  idempotent: true,
  access: { object: "any", action: "read", account_scoped: true },
  inputSchema: {
    object: objectSchema,
    id: idSchema,
    before: z.iso.datetime({ offset: true }).optional(),
    limit: z.number().int().min(1).max(100).optional().describe("Default 30."),
  },
  run: async (args, ctx) => {
    const limit = args.limit ?? 30;
    const items = await must(
      ctx,
      callerDb(ctx).rpc("mod_crm_timeline", {
        _object: args.object,
        _id: args.id,
        _limit: limit,
        _before: args.before,
      }),
      "read the timeline",
    );
    if (items.length === 0 && !args.before) {
      const seen = await titlesFor(ctx, args.object, [args.id]);
      if (!seen.size)
        toolError(
          `No ${CRM_OBJECTS[args.object].label.toLowerCase()} ${args.id} that you can see.`,
          "Check the object and id with crm_search.",
        );
    }
    return {
      object: args.object,
      id: args.id,
      items: items.map((i) => {
        const object = TIMELINE_OBJECTS[i.kind];
        const target = i.kind === "case_comment" ? args.id : i.id;
        return {
          ...i,
          ...(object && target ? { url: recordUrl(ctx, object, target) } : {}),
        };
      }),
      next_before:
        items.length === limit ? (items.at(-1)?.occurred_at ?? null) : null,
    };
  },
});

/* -------------------------------------------------------------------------- */
/* Case comments                                                               */
/* -------------------------------------------------------------------------- */

const COMMENT_COLUMNS =
  "id, case_id, comment_body, is_published, origin, created_by, created_at, updated_at";

const caseComment = crmTool({
  name: "crm_case_comment",
  title: "Add, edit or delete a case comment",
  description:
    "Work on a case's feed: `add` a comment to a case, `edit` one (text " +
    "and/or `publish`), or `delete` one. `publish: true` shows the comment to " +
    "the customer in the client portal; leave it false for an internal note. " +
    "Only the author, a manager or an admin edits or deletes a comment.",
  destructive: true,
  access: { object: "case", action: "write", account_scoped: true },
  inputSchema: {
    action: z.enum(["add", "edit", "delete"]),
    case_id: idSchema.optional().describe("The case (for add)."),
    comment_id: idSchema
      .optional()
      .describe("The comment (for edit and delete)."),
    body: z.string().trim().min(1).max(32000).optional(),
    publish: z
      .boolean()
      .optional()
      .describe("Visible to the customer in the portal."),
  },
  run: async (args, ctx) => {
    const db = callerDb(ctx);
    if (args.action === "add") {
      if (!args.case_id || !args.body)
        toolError(
          "`add` needs case_id and body.",
          "Find the case with crm_search (e.g. its number).",
        );
      const row = await must(
        ctx,
        db
          .from("mod_crm_case_comments")
          .insert({
            scope_id: scopeOf(ctx),
            case_id: args.case_id,
            comment_body: args.body,
            is_published: args.publish ?? false,
          })
          .select(COMMENT_COLUMNS)
          .single(),
        "add the comment",
      );
      const kase = (await titlesFor(ctx, "case", [row.case_id])).get(
        row.case_id,
      );
      return {
        added: true,
        comment: row,
        case: kase
          ? refOf(ctx, "case", kase)
          : { id: row.case_id, object: "case" },
      };
    }
    if (!args.comment_id)
      toolError(
        `\`${args.action}\` needs comment_id.`,
        "crm_get_records on the case with include related lists its comments.",
      );
    if (args.action === "delete") {
      // A plain update can't soft-delete (the read policy hides deleted
      // comments); mod_crm_delete_case_comment (013) checks the same rules.
      const gone = await mustMaybe(
        ctx,
        db.rpc("mod_crm_delete_case_comment", { _comment: args.comment_id }),
        "delete the comment",
      );
      if (!gone)
        toolError(
          "No comment with that id that you can see.",
          "It may already be deleted; crm_get_records on the case with include related lists its comments.",
        );
      return { deleted: true, comment_id: args.comment_id };
    }
    const patch: { comment_body?: string; is_published?: boolean } = {};
    if (args.body !== undefined) patch.comment_body = args.body;
    if (args.publish !== undefined) patch.is_published = args.publish;
    if (!Object.keys(patch).length) toolError("`edit` needs body or publish.");
    const { count, error } = await db
      .from("mod_crm_case_comments")
      .update(patch, { count: "exact" })
      .eq("id", args.comment_id)
      .is("deleted_at", null);
    if (error) dbError(ctx, error, "edit the comment");
    if (!count)
      toolError(
        "No comment with that id that you can change.",
        "Only the author, a manager or an admin edits a comment.",
      );
    return { updated: true, comment_id: args.comment_id };
  },
});

export const activityTools = [
  listTasks,
  completeTask,
  logActivity,
  updateNote,
  getTimeline,
  caseComment,
];

export type { CrmCtx };
