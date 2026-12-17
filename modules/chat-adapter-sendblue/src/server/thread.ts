/**
 * Whether a Sendblue thread is a group chat. The Chat SDK's `thread.isDM`
 * can't answer it: the SDK asks the adapter's `isDM(threadId)`, which the
 * Sendblue adapter doesn't have, so it is always false. The thread id can:
 * the adapter encodes a group id into it only for a group iMessage.
 *
 * An id that can't be read counts as a group, so AI Chat never offers tools
 * (1:1 only) in a thread it can't place.
 */
export function isGroupThread(
  adapter: { decodeThreadId: (threadId: string) => { groupId?: string } },
  threadId: string,
): boolean {
  try {
    return Boolean(adapter.decodeThreadId(threadId).groupId);
  } catch {
    return true;
  }
}
