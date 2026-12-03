import { navAudienceAllows } from "@acme/app";

/** Who is looking at the web sidebar. */
export interface WebNavViewer {
  isStaff: boolean;
  /** Staff previewing an account as its members see it (header switcher). */
  previewAsMember: boolean;
}

/**
 * The web sidebar's audience rule (docs/CMS.md → nav-items):
 *
 * - Members: the shared rule (`navAudienceAllows`): no "Staff only" entries.
 * - Staff: every entry, "Non-staff only" ones included, so staff can open the
 *   pages their clients use (a client portal's Projects, Quotes, …).
 * - Staff previewing an account: exactly what a member sees.
 *
 * Native and the phone tab bar keep the shared rule.
 */
export function webNavAudienceAllows(
  row: { audience?: string | null; hideForStaff?: boolean | null },
  viewer: WebNavViewer,
): boolean {
  if (viewer.isStaff && !viewer.previewAsMember) return true;
  return navAudienceAllows(row, false);
}
