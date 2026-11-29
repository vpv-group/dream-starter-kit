"use client";

import { Pill, useFormFields } from "@payloadcms/ui";

import "./status.css";

type PillStyle = "success" | "warning" | "error" | "light-gray";

export interface StatusOption {
  value: string;
  label: string;
  style: PillStyle;
}

/**
 * A record's status as a pill in the document controls, for collections
 * without drafts (W12, W17, W19): Payload shows a draft's status there, and
 * this does the same for Account Status, a report's status and a push's.
 * Follows the form, so it changes as soon as the status does.
 */
export function DocumentStatusPill({
  field,
  options,
}: {
  field: string;
  options: StatusOption[];
}) {
  const value = useFormFields(([fields]) => fields[field]?.value);
  const option = options.find((o) => o.value === value);
  if (!option) return null;
  return (
    <span className="kit-status-pill">
      <Pill pillStyle={option.style} size="small">
        {option.label}
      </Pill>
    </span>
  );
}
