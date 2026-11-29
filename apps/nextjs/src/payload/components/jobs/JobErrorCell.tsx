import type { DefaultCellComponentProps } from "payload";

import { jobErrorSummary } from "~/lib/admin/jobs";

/** Background Jobs list → Error: why a failed job stopped, on one line. */
export function JobErrorCell({ rowData }: DefaultCellComponentProps) {
  const text = jobErrorSummary((rowData as { error?: unknown }).error);
  return text ? <span title={text}>{text}</span> : <span>—</span>;
}
