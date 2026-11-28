/**
 * @acme/mod-kit/admin — what a module can add to the Payload /admin beyond
 * its collections and settings (docs/design/admin-navigation/PLAN.md §17–§18).
 *
 * A module provides these from a SERVER-ONLY entry, `./admin-server`, and
 * turns each on in its manifest's `admin` block. Types only: this file is
 * safe to import anywhere.
 */
import type { PayloadRequest } from "payload";

export type { AdminNavPlacement, AdminSection } from "./admin-sections";
export {
  ADMIN_SECTION_KEYS,
  ADMIN_SECTIONS,
  childOf,
  inSection,
} from "./admin-sections";

/** How urgent a count is. Decides the pill's color; `error` wins a sum. */
export type NavBadgeTone = "default" | "warning" | "error";

/**
 * A count pill on a sidebar link. For work someone has to do (open reports,
 * past-due subscriptions), never a total. Hidden at 0.
 */
export interface NavBadge {
  /** The admin path of the link it sits on, e.g. `/collections/reports`. */
  path: string;
  count: number;
  tone?: NavBadgeTone;
}

/**
 * A module's `navBadges` export (manifest `admin.navBadges: true`). Runs as
 * the signed-in staff member: pass `req` to every Local API call and keep
 * `overrideAccess: false`, so nobody sees a count for records they can't read.
 * Keep it to a `count`; it runs on admin page loads (cached for a minute).
 */
export type NavBadgeProvider = (ctx: {
  req: PayloadRequest;
}) => Promise<NavBadge[]>;
