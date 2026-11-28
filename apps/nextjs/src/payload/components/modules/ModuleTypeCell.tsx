import type { DefaultServerCellComponentProps } from "payload";
import { Pill } from "@payloadcms/ui";

import { modAdminNav } from "~/mod/registry.payload.generated";

/**
 * Modules list → Type: a module, or a connector and the module it plugs
 * into. Server-rendered from the generated registry (the row doesn't store
 * it).
 */
export function ModuleTypeCell({ rowData }: DefaultServerCellComponentProps) {
  // Payload also renders a list cell where there's no row (the document
  // page, for a `ui` field with no form component): show nothing there.
  const slug = (rowData as { slug?: unknown } | undefined)?.slug;
  if (typeof slug !== "string") return null;
  const entry = modAdminNav.find((m) => m.slug === slug);
  const parent = entry?.connectorFor
    ? modAdminNav.find((m) => m.slug === entry.connectorFor)
    : undefined;
  return entry?.connectorFor ? (
    <span className="kit-modules-cell">
      <Pill pillStyle="light-gray" size="small">
        Connector
      </Pill>
      <span className="kit-modules-cell__muted">
        {parent?.name ?? entry.connectorFor}
      </span>
    </span>
  ) : (
    <span>Module</span>
  );
}
