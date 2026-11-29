import type { ModHostMcpSession } from "@acme/mod-kit/server";

/** One audit row for a tool call (IDs only, never content). */
export interface McpAuditEntry {
  action: string;
  actorId: string;
  tool: string;
  meta: Record<string, string | boolean>;
}

/** IDs worth keeping from a call's arguments: never field values. */
function idsOf(args: Record<string, unknown>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const key of ["collection", "id", "slug"]) {
    const v = args[key];
    if (typeof v === "string" || typeof v === "number") out[key] = String(v);
  }
  return out;
}

/**
 * Wrap a session so every call writes one audit row, after the call and
 * whatever its outcome. Logging is best effort: a failed write never fails
 * the tool. Pure (the logger is injected) so it unit-tests without a DB.
 */
export function withAudit(
  session: ModHostMcpSession,
  opts: {
    action: string;
    actorId: string;
    log: (entry: McpAuditEntry) => Promise<void>;
  },
): ModHostMcpSession {
  const record = async (
    tool: string,
    args: Record<string, unknown>,
    ok: boolean,
  ) => {
    try {
      await opts.log({
        action: opts.action,
        actorId: opts.actorId,
        tool,
        meta: { via: "assistant", ...idsOf(args), ok },
      });
    } catch (err) {
      console.warn(`[mcp] audit ${opts.action} failed`, err);
    }
  };
  return {
    ...session,
    async call(name, args) {
      try {
        const res = await session.call(name, args);
        await record(name, args, !res.isError);
        return res;
      } catch (err) {
        await record(name, args, false);
        throw err;
      }
    },
  };
}
