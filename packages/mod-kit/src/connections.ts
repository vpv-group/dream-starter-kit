/**
 * Connections a module declares (manifest `admin.connections`): the outside
 * services, API keys and accounts it needs, listed on /admin/connections
 * beside the kit's own (docs/CONNECTIONS.md). Types and constants only: safe
 * to import anywhere.
 */
import type { PayloadRequest } from "payload";

/** The tabs of /admin/connections, in order ("available" is the kit's own). */
export const CONNECTION_CATEGORY_KEYS = [
  "platform",
  "ai",
  "email",
  "storage",
  "security",
  "sign-in",
  "payments",
  "mobile",
  "integrations",
] as const;

export type ConnectionCategoryKey = (typeof CONNECTION_CATEGORY_KEYS)[number];

/**
 * One connection a module declares. Its id on the page is
 * `<module>:<id>` (anchor `#<module>:<id>`).
 */
export interface ModuleConnectionDecl {
  /** kebab-case, unique within the module: `workspace`, `api-key`. */
  id: string;
  /** The service as people know it: "OpenAI", "Sendblue". */
  name: string;
  category: ConnectionCategoryKey;
  /** Missing = a warning on the page (and an alert); `production` only there. */
  required: boolean | "production";
  /** What depends on it: "Text messages to members". */
  uses: string;
  /**
   * Environment variables it needs (names only). Without a `check`, the
   * card is Connected when all are set and Not Connected otherwise.
   */
  envVars: string[];
  /** Admin-relative path of the page that connects or fixes it. */
  settingsPath?: string;
  /** `./admin-server` → `connections[id]` reports its status. */
  check: boolean;
  /** A URL explaining how to connect it. */
  docs?: string;
}

/** What a module's check reports. Never a secret value. */
export interface ModuleConnectionStatus {
  status: "connected" | "not-connected" | "error" | "disabled";
  /** One short sentence, 80 characters at most: what's wrong, or what it's using. */
  detail?: string;
}

/**
 * One check, run on /admin/connections as the signed-in admin with a 3 s
 * limit (a slow one shows "Not Checked"). Keep it cheap.
 */
export type ModuleConnectionCheck = (ctx: {
  req: PayloadRequest;
}) => Promise<ModuleConnectionStatus>;

/** A module's `./admin-server` `connections` export: checks by connection id. */
export type ModuleConnectionChecks = Record<string, ModuleConnectionCheck>;
