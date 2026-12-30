/**
 * Whether a turn that failed left the member's message unsaved, so the app
 * can give the text back to the composer. The server saves the message
 * before it asks the model: a turn that failed after that shows it in the
 * thread, and giving the text back as well would send it twice. Pure.
 */
export function isUnsent(
  text: string,
  knownIds: ReadonlySet<string>,
  rows: readonly { id: string; role: string; content: string }[],
): boolean {
  return !rows.some(
    (m) => m.role === "user" && m.content === text && !knownIds.has(m.id),
  );
}
