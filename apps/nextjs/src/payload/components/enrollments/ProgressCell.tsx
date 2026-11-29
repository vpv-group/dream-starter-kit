import type { DefaultCellComponentProps } from "payload";

import { enrollmentProgress } from "~/lib/admin/enrollment-progress";

/** Enrollments list → Progress: lessons finished. */
export function ProgressCell({ rowData }: DefaultCellComponentProps) {
  return (
    <span>
      {enrollmentProgress((rowData as { progress?: unknown }).progress)}
    </span>
  );
}
