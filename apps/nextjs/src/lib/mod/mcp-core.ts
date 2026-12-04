import type { CollectionInfo, ExtraTool } from "@acme/mcp";
import type {
  ModMcpContext,
  ModMcpExtension,
  ModMcpTool,
} from "@acme/mod-kit/server";
import { slidingWindow } from "@acme/config";

/** One audit row for a module tool call (IDs only, never field values). */
export interface ModMcpAuditEntry {
  module: string;
  tool: string;
  actorId: string;
  ok: boolean;
  refs: Record<string, string>;
}

/** The context every module tool shares before its module's grant is added. */
export type ModMcpBaseContext = Omit<ModMcpContext, "grant">;

export interface ModuleMcpOptions {
  /**
   * Called once per tool call, after it finishes (whatever the outcome).
   * Best effort: a failure is logged, never surfaced to the caller.
   */
  audit?: (entry: ModMcpAuditEntry) => Promise<void>;
  /**
   * Writes (tools that aren't `readOnly`) allowed per caller per module per
   * minute, on top of the route's request limit. Default 60; 0 = no limit.
   */
  writeLimitPerMinute?: number;
  /** Clock for tests. */
  now?: () => number;
}

const writeHits = new Map<string, number[]>();
const WRITE_WINDOW_MS = 60_000;

/** Reset the in-memory write limiter (tests). */
export function resetModMcpWriteLimits(): void {
  writeHits.clear();
}

/** IDs worth keeping from a call's arguments (never field values). */
export function defaultAuditRefs(
  args: Record<string, unknown>,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const key of ["id", "object", "project", "issue", "slug", "method"]) {
    const v = args[key];
    if (typeof v === "string" || typeof v === "number") out[key] = String(v);
  }
  if (Array.isArray(args.ids)) out.ids = String(args.ids.length);
  return out;
}

/**
 * Turn installed modules' MCP contributions into the extra tools/collections
 * @acme/mcp registers for ONE request. Pure (enablement, the context and the
 * audit sink are injected) so it unit-tests without Next or Payload.
 *
 * - Only enabled modules contribute.
 * - A module's `authorize` hook decides what this caller may do: null means
 *   no tools from that module; anything else is the grant every tool gets
 *   (`ctx.grant`) and that `visible` filters on.
 * - Tool names must start with `<slug>_` (dashes → `_`); others are dropped
 *   with a warning, so a module can't shadow a core tool or another module's.
 * - Tools marked `asCaller` are left out when the site can't act as the
 *   caller (no SUPABASE_JWT_SECRET).
 * - Writes are rate-limited per caller per module, and every call can be
 *   audited.
 */
export async function moduleMcpExtras(
  modules: Record<string, ModMcpExtension>,
  isEnabled: (slug: string) => Promise<boolean>,
  base: ModMcpBaseContext,
  opts: ModuleMcpOptions = {},
): Promise<{
  extraTools: ExtraTool[];
  extraCollections: CollectionInfo[];
  extraInstructions: string[];
}> {
  const extraTools: ExtraTool[] = [];
  const extraCollections: CollectionInfo[] = [];
  const extraInstructions: string[] = [];
  const limit = opts.writeLimitPerMinute ?? 60;
  const now = opts.now ?? Date.now;

  for (const [slug, ext] of Object.entries(modules)) {
    if (!(await isEnabled(slug))) continue;
    // Partners only reach modules built for them (docs/ROLES.md).
    if (
      base.principal.kind === "partner" &&
      (!ext.partners || !ext.authorize)
    ) {
      continue;
    }

    let grant: unknown = undefined;
    if (ext.authorize) {
      try {
        grant = await ext.authorize({ ...base, grant: undefined });
      } catch (err) {
        console.warn(`[mcp] module "${slug}": authorize failed — skipped`, err);
        continue;
      }
      if (grant === null || grant === undefined) continue;
    }
    const ctx: ModMcpContext = { ...base, grant };

    const prefix = `${slug.replace(/-/g, "_")}_`;
    for (const tool of ext.tools ?? []) {
      if (!tool.name.startsWith(prefix)) {
        console.warn(
          `[mcp] module "${slug}": tool "${tool.name}" must start with "${prefix}" — skipped`,
        );
        continue;
      }
      if (tool.asCaller && !base.callerAvailable) continue;
      if (tool.visible && !tool.visible(grant)) continue;
      extraTools.push({
        name: tool.name,
        title: tool.title,
        description: tool.description,
        inputSchema: tool.inputSchema,
        readOnly: tool.readOnly,
        destructive: tool.destructive,
        idempotent: tool.idempotent,
        run: (args) => runModuleTool(slug, tool, args, ctx, opts, limit, now),
      });
    }
    extraCollections.push(...(ext.collections ?? []));
    if (ext.instructions) extraInstructions.push(ext.instructions);
  }
  return { extraTools, extraCollections, extraInstructions };
}

async function runModuleTool(
  slug: string,
  tool: ModMcpTool,
  args: Record<string, unknown>,
  ctx: ModMcpContext,
  opts: ModuleMcpOptions,
  limit: number,
  now: () => number,
): Promise<unknown> {
  if (!tool.readOnly && limit > 0) {
    const key = `${ctx.userId}|${slug}`;
    const { allowed, hits } = slidingWindow(
      writeHits.get(key) ?? [],
      now(),
      WRITE_WINDOW_MS,
      limit,
    );
    writeHits.set(key, hits);
    if (!allowed) {
      throw new Error(
        `Too many changes through the ${slug} tools this minute (limit ${limit}). Wait a minute, or batch the changes with a bulk tool.`,
      );
    }
  }

  let ok = false;
  let result: unknown;
  try {
    result = await tool.run(args, ctx);
    ok = true;
    return result;
  } finally {
    if (opts.audit) {
      let refs: Record<string, string>;
      try {
        refs = tool.auditRefs
          ? tool.auditRefs(args, result)
          : defaultAuditRefs(args);
      } catch {
        refs = defaultAuditRefs(args);
      }
      try {
        await opts.audit({
          module: slug,
          tool: tool.name,
          actorId: ctx.userId,
          ok,
          refs,
        });
      } catch (err) {
        console.warn(`[mcp] audit for ${tool.name} failed`, err);
      }
    }
  }
}
