/**
 * Enrollments → **Progress** column (W16): how many lessons the member
 * finished. A lesson counts once it has a completion time or reached 100%.
 */
export function enrollmentProgress(progress: unknown): string {
  if (!Array.isArray(progress) || progress.length === 0) return "Not started";
  const done = progress.filter((p: unknown) => {
    const row = p as { completedAt?: unknown; percent?: unknown } | null;
    return Boolean(row?.completedAt) || row?.percent === 100;
  }).length;
  return `${done} ${done === 1 ? "lesson" : "lessons"} done`;
}
