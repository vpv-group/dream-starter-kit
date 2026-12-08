import type { DefaultServerCellComponentProps } from "payload";
import { Pill } from "@payloadcms/ui";

import { namesList } from "~/lib/admin/modules";
import { modAdminNav } from "~/mod/registry.payload.generated";

/**
 * Modules list → Type: a module, or a connector and the modules it plugs
 * into. Server-rendered from the generated registry (the row doesn't store
 * it).
 */
export function ModuleTypeCell({ rowData }: DefaultServerCellComponentProps) {
  // Payload also renders a list cell where there's no row (the document
  // page, for a `ui` field with no form component): show nothing there.
  const slug = (rowData as { slug?: unknown } | undefined)?.slug;
  if (typeof slug !== "string") return null;
  const entry = modAdminNav.find((m) => m.slug === slug);
  const parents = (entry?.connectorFor ?? []).map(
    (target) => modAdminNav.find((m) => m.slug === target)?.name ?? target,
  );
  return entry?.kind === "connector" ? (
    <span className="kit-modules-cell">
      <Pill pillStyle="light-gray" size="small">
        Connector
      </Pill>
      {parents.length > 0 ? (
        <span className="kit-modules-cell__muted">{namesList(parents)}</span>
      ) : null}
    </span>
  ) : (
    <span>Module</span>
  );
}
