"use client";

import { CopyToClipboard, useFormFields } from "@payloadcms/ui";

import "./users.css";

/**
 * A copy button after a read-only id field (Users → Technical → Supabase
 * User ID), so support can paste it without selecting text. Set as the
 * field's `admin.components.afterInput` with `clientProps: { field }`.
 */
export function CopyFieldValue({ field }: { field: string }) {
  const value = useFormFields(([fields]) => fields[field]?.value);
  if (typeof value !== "string" || !value) return null;
  return (
    <div className="kit-copy-field">
      <CopyToClipboard value={value} />
    </div>
  );
}
