/**
 * Payload form-builder forms → the portal's form shape, and validation of a
 * submission against the form's own fields. Pure (no server-only import) so
 * it is unit-tested; the server routes use it.
 */
import type { PortalForm, PortalFormField } from "../types";

const asString = (v: unknown): string => (typeof v === "string" ? v : "");

export interface PayloadFormDoc {
  id: number | string;
  title: string;
  submitButtonLabel?: string | null;
  confirmationMessage?: unknown;
  fields?: (Record<string, unknown> & { blockType: string })[] | null;
}

export interface RouteRow {
  form_id: string;
  action: string;
  title: string | null;
  description: string | null;
}

/** Lexical rich text → plain text (message blocks, confirmations). */
export function lexicalText(node: unknown): string {
  if (!node || typeof node !== "object") return "";
  const n = node as {
    text?: unknown;
    children?: unknown[];
    root?: unknown;
    type?: unknown;
  };
  if (n.root) return lexicalText(n.root).trim();
  const own = typeof n.text === "string" ? n.text : "";
  const kids = Array.isArray(n.children)
    ? n.children.map(lexicalText).join("")
    : "";
  const block =
    n.type === "paragraph" || n.type === "heading" || n.type === "listitem";
  return `${own}${kids}${block ? "\n" : ""}`;
}

const FIELD_TYPES = new Set([
  "text",
  "textarea",
  "email",
  "number",
  "select",
  "checkbox",
  "message",
]);

export function toPortalForm(doc: PayloadFormDoc, route: RouteRow): PortalForm {
  const fields: PortalFormField[] = (doc.fields ?? [])
    .filter((f) => FIELD_TYPES.has(f.blockType))
    .map((f, i) => {
      const name = asString(f.name) || `message-${i}`;
      const dv = f.defaultValue;
      return {
        name,
        label: asString(f.label) || name,
        blockType: f.blockType as PortalFormField["blockType"],
        required: f.required === true,
        defaultValue:
          typeof dv === "string" ||
          typeof dv === "number" ||
          typeof dv === "boolean"
            ? dv
            : null,
        options: Array.isArray(f.options)
          ? (f.options as { label?: string; value?: string }[]).map((o) => ({
              label: o.label ?? o.value ?? "",
              value: o.value ?? "",
            }))
          : undefined,
        text: f.blockType === "message" ? lexicalText(f.message) : undefined,
        width: typeof f.width === "number" ? f.width : null,
      };
    });
  const confirmation = lexicalText(doc.confirmationMessage);
  return {
    id: String(doc.id),
    title: route.title ?? doc.title,
    description: route.description,
    action: route.action as PortalForm["action"],
    submitLabel: doc.submitButtonLabel ?? "Submit",
    confirmation: confirmation || null,
    fields,
  };
}

/** Validate submitted values against the form's own fields (pure). */
export function validateSubmission(
  form: PortalForm,
  values: Record<string, unknown>,
): {
  answers: { field: string; label: string; value: string }[];
  error: string | null;
} {
  const answers: { field: string; label: string; value: string }[] = [];
  for (const f of form.fields) {
    if (f.blockType === "message") continue;
    const raw = values[f.name];
    let value =
      typeof raw === "boolean"
        ? raw
          ? "Yes"
          : "No"
        : typeof raw === "number"
          ? String(raw)
          : typeof raw === "string"
            ? raw.trim()
            : "";
    if (value.length > 5000) value = value.slice(0, 5000);
    const empty = value === "" || (f.blockType === "checkbox" && raw !== true);
    if (f.required && empty)
      return { answers, error: `${f.label} is required` };
    if (
      f.blockType === "email" &&
      value &&
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
    )
      return { answers, error: `${f.label}: enter a valid email` };
    if (f.blockType === "number" && value && Number.isNaN(Number(value)))
      return { answers, error: `${f.label}: enter a number` };
    if (
      f.blockType === "select" &&
      value &&
      !(f.options ?? []).some((o) => o.value === value)
    )
      return { answers, error: `${f.label}: choose one of the options` };
    answers.push({ field: f.name, label: f.label, value });
  }
  return { answers, error: null };
}
