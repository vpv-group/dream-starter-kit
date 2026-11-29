import type { Payload, TypedUser } from "payload";

/**
 * Moderation actions behind the /admin buttons (docs/design/admin-navigation/
 * PLAN.md §11.11): Resolve, Dismiss, Remove Content and Suspend User on a
 * report; Approve and Hide on comments (one or many).
 *
 * Every write runs through Payload's Local API AS THE STAFF MEMBER
 * (`overrideAccess: false`), so the collections' own access rules decide,
 * exactly as if they had edited the field by hand.
 */
export const REPORT_ACTIONS = [
  "resolve",
  "dismiss",
  "remove-content",
  "suspend-user",
] as const;
export const COMMENT_ACTIONS = ["approve", "hide"] as const;

export type ReportAction = (typeof REPORT_ACTIONS)[number];
export type CommentAction = (typeof COMMENT_ACTIONS)[number];

/** What a report can be about (the `target` field's collections). */
export const REPORT_TARGETS = ["community-posts", "comments"] as const;
type ReportTarget = (typeof REPORT_TARGETS)[number];

/** Comment `status` values. "spam" is labelled **Hidden** in /admin. */
export const COMMENT_STATUS: Record<CommentAction, "approved" | "spam"> = {
  approve: "approved",
  hide: "spam",
};

export class ModerationError extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}

interface Ctx {
  payload: Payload;
  user: TypedUser;
}

const idOf = (value: unknown): string | number | null => {
  if (typeof value === "string" || typeof value === "number") return value;
  if (value && typeof value === "object" && "id" in value) {
    const id = value.id;
    if (typeof id === "string" || typeof id === "number") return id;
  }
  return null;
};

/** The report's target as `{ collection, id }`, or null if it is gone. */
export function reportTarget(report: {
  target?: unknown;
}): { collection: ReportTarget; id: string | number } | null {
  const target = report.target as
    { relationTo?: unknown; value?: unknown } | null | undefined;
  const collection = target?.relationTo;
  const id = idOf(target?.value);
  if (
    typeof collection !== "string" ||
    !(REPORT_TARGETS as readonly string[]).includes(collection) ||
    id == null
  ) {
    return null;
  }
  return { collection: collection as ReportTarget, id };
}

/** What the report's row becomes once an action is taken. */
export function reportOutcome(
  action: ReportAction,
  by: string | number,
  now = new Date(),
): Record<string, unknown> {
  const resolved = { resolvedBy: by, resolvedAt: now.toISOString() };
  switch (action) {
    case "resolve":
      return { status: "actioned", ...resolved };
    case "dismiss":
      return { status: "dismissed", resolution: "none", ...resolved };
    case "remove-content":
      return { status: "actioned", resolution: "deleted", ...resolved };
    case "suspend-user":
      return { status: "actioned", resolution: "suspended", ...resolved };
  }
}

export async function moderateReport(
  { payload, user }: Ctx,
  id: string | number,
  action: ReportAction,
): Promise<{ message: string }> {
  const report = await payload
    .findByID({
      collection: "reports",
      id,
      depth: 0,
      user,
      overrideAccess: false,
    })
    .catch(() => null);
  if (!report) throw new ModerationError("Report not found.", 404);

  let message: string;
  if (action === "remove-content" || action === "suspend-user") {
    const target = reportTarget(report);
    if (!target) {
      throw new ModerationError("The reported content no longer exists.", 409);
    }
    const label = target.collection === "comments" ? "comment" : "post";

    if (action === "remove-content") {
      // Both target collections have Payload's Trash: a removal can be
      // undone from the Trash view.
      await payload.update({
        collection: target.collection,
        id: target.id,
        data: { deletedAt: new Date().toISOString() },
        user,
        overrideAccess: false,
      });
      message = `The ${label} was moved to the Trash.`;
    } else {
      const doc = (await payload.findByID({
        collection: target.collection,
        id: target.id,
        depth: 0,
        trash: true,
        user,
        overrideAccess: false,
      })) as { author?: unknown };
      const authorId = idOf(doc.author);
      if (authorId == null) {
        throw new ModerationError(`This ${label} has no author.`, 409);
      }
      if (String(authorId) === String(user.id)) {
        throw new ModerationError("You can't suspend your own account.", 409);
      }
      await payload.update({
        collection: "users",
        id: authorId,
        data: { memberStatus: "suspended" },
        user,
        overrideAccess: false,
      });
      message = `The ${label}'s author was suspended.`;
    }
  } else {
    message = action === "resolve" ? "Report resolved." : "Report dismissed.";
  }

  await payload.update({
    collection: "reports",
    id,
    data: reportOutcome(action, user.id),
    user,
    overrideAccess: false,
  });
  return { message };
}

export async function moderateComments(
  { payload, user }: Ctx,
  ids: (string | number)[],
  action: CommentAction,
): Promise<{ message: string; count: number }> {
  const result = await payload.update({
    collection: "comments",
    where: { id: { in: ids } },
    data: { status: COMMENT_STATUS[action] },
    user,
    overrideAccess: false,
  });
  const count = result.docs.length;
  if (count === 0 && ids.length > 0) {
    throw new ModerationError(
      result.errors[0]?.message ?? "No comments were changed.",
      403,
    );
  }
  const subject = count === 1 ? "Comment" : `${count} comments`;
  const message = `${subject} ${action === "approve" ? "approved" : "hidden"}.`;
  return { message, count };
}
