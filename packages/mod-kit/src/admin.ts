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
export type {
  ConnectionCategoryKey,
  ModuleConnectionCheck,
  ModuleConnectionChecks,
  ModuleConnectionDecl,
  ModuleConnectionStatus,
} from "./connections";
export { CONNECTION_CATEGORY_KEYS } from "./connections";
export type {
  AdminAssistantOpen,
  AdminAssistantProps,
  AdminAssistantRequest,
} from "./admin-assistant";
export { ADMIN_ASSISTANT_EVENT, openAdminAssistant } from "./admin-assistant";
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

/** What every admin provider gets: the request of the signed-in staff member. */
export interface AdminProviderContext {
  req: PayloadRequest;
}

/* -------------------------------------------------------------------------- */
/* Alerts ("Needs Attention" on Home, the Alerts bell and page)                */
/* -------------------------------------------------------------------------- */

/**
 * - `critical`: something is broken and costing the site now. Shown as an
 *   error banner, in the bar above every admin page, and can't be snoozed.
 * - `warning`: work someone should do soon (open reports, past-due plans).
 * - `info`: worth knowing, no deadline (an update is available).
 * - `success`: something just finished (the site is registered). Shown as a
 *   green banner and gone 24 hours after `since`.
 */
export type AttentionSeverity = "critical" | "warning" | "info" | "success";

/** Something that needs a person. Never a promotion or a tip. */
export interface AttentionItem {
  /** Stable key, unique within the module: `past-due`. Used for snoozing. */
  id: string;
  severity: AttentionSeverity;
  /** A sentence, 60 characters at most: "2 subscriptions are past due". */
  title: string;
  /** 140 characters at most: what happens if nobody acts. */
  description?: string;
  /** Shown as a count when the alert is listed as a short task. */
  count?: number;
  /** A short noun label for that task pill: "Past-Due Subscriptions". */
  shortLabel?: string;
  /** Admin-relative path where it gets fixed: `/collections/reports`. */
  href: string;
  /** A verb in Title Case: "Review", "Fix", "Connect". */
  actionLabel: string;
  /** Who sees it. Default `"admin"`; `"staff"` adds editors and authors. */
  audience?: "admin" | "staff";
  /** ISO time it became true. A `success` alert hides 24 hours after it. */
  since?: string;
}

/**
 * A module's `attention` export (manifest `admin.attention: true`). Return
 * only what is true right now; an empty list is the normal case. Run every
 * query as the user (`overrideAccess: false`, pass `req`). Runs with a 1.5 s
 * limit and is cached per user for a minute.
 */
export type AttentionProvider = (
  ctx: AdminProviderContext,
) => Promise<AttentionItem[]>;

/* -------------------------------------------------------------------------- */
/* Finish Setting Up (Home)                                                    */
/* -------------------------------------------------------------------------- */

/** One step of getting a new site ready. Done steps stay listed, checked. */
export interface SetupStep {
  /** Stable key, unique within the module: `connect-stripe`. */
  id: string;
  /** An imperative, 40 characters at most: "Connect Stripe". */
  title: string;
  done: boolean;
  /** Admin-relative path where the step is done. */
  href: string;
  /** A verb in Title Case: "Connect", "Create", "Review". */
  actionLabel: string;
  /** Position among all steps (core uses 10–40). Default 100. */
  order?: number;
}

/** A module's `setupSteps` export (manifest `admin.setupSteps: true`). */
export type SetupStepProvider = (
  ctx: AdminProviderContext,
) => Promise<SetupStep[]>;

/* -------------------------------------------------------------------------- */
/* Home tiles and the module card                                              */
/* -------------------------------------------------------------------------- */

/** One number on Home, for a tile declared in the manifest (`admin.home.stats`). */
export interface HomeStat {
  /** Already formatted: "312", "$5,870". */
  value: string;
  /** A short line under it: "+6 in 7 days". */
  note?: string;
  /** Admin-relative path the tile opens. */
  href?: string;
}

/**
 * A module's `homeStats` export: the values of its tiles, by the `id` each
 * has in the manifest. Leave one out to hide its tile (no data yet).
 */
export type HomeStatsProvider = (
  ctx: AdminProviderContext,
) => Promise<Record<string, HomeStat>>;

/** The module's card on Home (manifest `admin.home.card: true`). */
export interface HomeCard {
  /** Two to four short facts about the module right now. */
  lines: { text: string; tone?: NavBadgeTone | "success" }[];
  /** Admin-relative path of the card's one action. */
  href: string;
  /** Its label, in Title Case: "Billing Settings". */
  actionLabel: string;
}

/** A module's `homeCard` export. Return null to show no card. */
export type HomeCardProvider = (
  ctx: AdminProviderContext,
) => Promise<HomeCard | null>;

/* -------------------------------------------------------------------------- */
/* Connections (Settings › Connections)                                        */
/* -------------------------------------------------------------------------- */

/** Whether a connector reaches the service it connects to. */
export interface ConnectionState {
  /** The outside service, as people know it: "Stripe", "Slack". */
  service: string;
  status: "connected" | "not-connected" | "error";
  /** One short sentence, 80 characters at most: what's wrong, or what it's using. */
  detail?: string;
}

/**
 * A connector's `connection` export (manifest `admin.connection: true`): is
 * it connected right now? Keep it cheap (read settings or a cached status);
 * it runs when an admin opens Settings.
 */
export type ConnectionProvider = (
  ctx: AdminProviderContext,
) => Promise<ConnectionState>;

/* -------------------------------------------------------------------------- */
/* Numbers above a list                                                        */
/* -------------------------------------------------------------------------- */

/** One number above a list; clicking it filters the list. */
export interface ListStat {
  /** Title Case: "Past Due". */
  label: string;
  /** Already formatted: "312". */
  value: string;
  /** The list's query string for that slice: `where[status][equals]=past_due`. */
  filter?: string;
}

/**
 * A module's `listStats` export (manifest `admin.listStats: true`): up to
 * four numbers above one of its lists, by collection slug. Count as the user
 * (`overrideAccess: false`, pass `req`).
 */
export type ListStatsProvider = (
  ctx: AdminProviderContext,
) => Promise<Record<string, ListStat[]>>;
