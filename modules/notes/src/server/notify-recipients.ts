/**
 * Pure helpers for who gets in-app notifications on Notes events.
 */

/** Recipients for `notes.comment.created` (excluding the commenter). */
export function commentCreatedRecipients(
  workspaceMemberUserIds: readonly string[],
  commenterUserId: string,
): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const id of workspaceMemberUserIds) {
    if (id === commenterUserId || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

/** Recipients for `notes.shared` (workspace members except the person who shared). */
export function noteSharedRecipients(
  workspaceMemberUserIds: readonly string[],
  sharedByUserId: string,
): string[] {
  return commentCreatedRecipients(workspaceMemberUserIds, sharedByUserId);
}
