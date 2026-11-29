import type {
  CollectionBeforeChangeHook,
  CollectionBeforeValidateHook,
} from "payload";
import { APIError } from "payload";

/** Admins and editors moderate; their own comments never wait for approval. */
const isModerator = (roles?: readonly string[] | null) =>
  Boolean(roles?.some((r) => r === "admin" || r === "editor"));

/** Account statuses that may not post (Users → Account Status). */
export const BLOCKED_MEMBER_STATUSES = ["suspended", "banned"] as const;

export function isBlockedMember(user: unknown): boolean {
  const status = (user as { memberStatus?: unknown } | null | undefined)
    ?.memberStatus;
  return (
    typeof status === "string" &&
    (BLOCKED_MEMBER_STATUSES as readonly string[]).includes(status)
  );
}

/**
 * A suspended or banned member can't create posts or comments. Applies to
 * every path that runs as that member (the Local API with their user, and
 * the CMS API once members can use it). Staff are never blocked here.
 */
export const refuseBlockedMembers: CollectionBeforeValidateHook = ({
  data,
  operation,
  req,
}) => {
  if (operation !== "create" || !req.user) return data;
  const roles = (req.user as { roles?: string[] | null }).roles;
  if (isModerator(roles)) return data;
  if (isBlockedMember(req.user)) {
    throw new APIError("Your account can't post right now.", 403);
  }
  return data;
};

/**
 * Settings → Site Settings → Community → **Comments Need Approval**: when on,
 * a member's new comment starts Pending and appears once staff approve it.
 * Off (the default), comments are Approved as before.
 */
export const startPendingWhenRequired: CollectionBeforeChangeHook = async ({
  data,
  operation,
  req,
}) => {
  if (operation !== "create" || !req.user) return data;
  const roles = (req.user as { roles?: string[] | null }).roles;
  if (isModerator(roles)) return data;
  const settings = (await req.payload
    .findGlobal({ slug: "site-settings", depth: 0, req })
    .catch(() => null)) as {
    community?: { commentsNeedApproval?: boolean | null } | null;
  } | null;
  if (settings?.community?.commentsNeedApproval !== true) return data;
  return { ...data, status: "pending" };
};
