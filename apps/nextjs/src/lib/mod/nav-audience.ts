import type { NavViewerKind } from "@acme/app";
import { navAudienceAllows } from "@acme/app";

/** Who is looking at the web sidebar. */
export interface WebNavViewer {
  isStaff: boolean;
  /** The role's kind (Roles & Permissions); by `isStaff` when absent. */
  kind?: NavViewerKind;
  /** Staff previewing an account as its members see it (header switcher). */
  previewAsMember: boolean;
  /** Staff previewing a partner company as its partners see it. */
  previewAsPartner?: boolean;
}

/**
 * The web sidebar's audience rule (docs/CMS.md → nav-items):
 *
 * - Members and partners: the shared rule (`navAudienceAllows`).
 * - Staff: every entry, "Non-staff only" and "Partners only" ones included,
 *   so staff can open the pages their clients and partners use.
 * - Staff previewing an account: exactly what a member sees; previewing a
 *   partner company: exactly what a partner sees.
 *
 * Native and the phone tab bar keep the shared rule.
 */
export function webNavAudienceAllows(
  row: { audience?: string | null; hideForStaff?: boolean | null },
  viewer: WebNavViewer,
): boolean {
  const kind = viewer.kind ?? (viewer.isStaff ? "staff" : "member");
  if (kind === "staff") {
    if (viewer.previewAsPartner) return navAudienceAllows(row, "partner");
    if (viewer.previewAsMember) return navAudienceAllows(row, "member");
    return true;
  }
  return navAudienceAllows(row, kind);
}
