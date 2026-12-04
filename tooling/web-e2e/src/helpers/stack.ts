import { readFileSync } from "node:fs";

/**
 * Where the stack under test listens. `pnpm test:e2e` loads the root .env,
 * which `pnpm dev:setup` writes for this checkout's own Supabase stack; what
 * .env doesn't carry (Mailpit, the stub server) comes from the environment
 * or supabase/config.toml. The defaults are the kit's own ports, so a second
 * checkout on moved ports (README → Running a second local stack) tests its
 * own stack, not the first one.
 */

/** The web app (Playwright's baseURL). */
export const APP_URL =
  process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";

/** The stub meetdream.com / GitHub server (stub-services.mjs). */
export const STUB_PORT = Number(process.env.STUB_SERVICES_PORT ?? 4010);
export const STUB_URL = `http://localhost:${STUB_PORT}`;

/** `port` (or `key`) under `[section]` in supabase/config.toml. */
function configPort(section: string, key = "port"): number | undefined {
  let toml: string;
  try {
    toml = readFileSync(
      new URL("../../../../supabase/config.toml", import.meta.url),
      "utf8",
    );
  } catch {
    return undefined;
  }
  let current = "";
  for (const raw of toml.split("\n")) {
    const line = raw.trim();
    const header = /^\[([^\]]+)\]/.exec(line);
    if (header?.[1]) current = header[1].trim();
    else if (current === section) {
      const m = new RegExp(`^${key}\\s*=\\s*(\\d+)`).exec(line);
      if (m?.[1]) return Number(m[1]);
    }
  }
  return undefined;
}

/** Mailpit's web UI + API (`[inbucket] port`). */
export const MAILPIT_URL =
  process.env.MAILPIT_URL ??
  `http://127.0.0.1:${configPort("inbucket") ?? 54324}`;

/**
 * Local Postgres as its superuser (`supabase_admin`, the local-dev
 * password): the host and port of .env's SUPABASE_DB_URL, else
 * config.toml's `[db] port`.
 */
export function localAdminDbUrl(): string {
  const hostPort =
    /^postgres(?:ql)?:\/\/(?:[^@/?#]*@)?([^/?#]+)/.exec(
      process.env.SUPABASE_DB_URL ?? "",
    )?.[1] ?? `127.0.0.1:${configPort("db") ?? 54322}`;
  return `postgresql://supabase_admin:postgres@${hostPort}/postgres`;
}
