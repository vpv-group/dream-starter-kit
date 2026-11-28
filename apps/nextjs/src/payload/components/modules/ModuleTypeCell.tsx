import type { DefaultServerCellComponentProps } from "payload";
import { Pill } from "@payloadcms/ui";

import { modAdminNav } from "~/mod/registry.payload.generated";

/**
 * Modules list → Type: a module, or a connector and the module it plugs
 * into. Server-rendered from the generated registry (the row doesn't store
 * it).
 */
export function ModuleTypeCell({ rowData }: DefaultServerCellComponentProps) {
  const slug = (rowData as { slug?: unknown }).slug;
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
