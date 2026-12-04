import "server-only";

import type { Json } from "@acme/api";
import type { ModHostMcp } from "@acme/mod-kit/server";
import { connectInMemory } from "@acme/mcp";

import { env } from "~/env";
import { buildStaffMcpContext } from "~/lib/mcp/staff-context";
import { createAdminClient } from "~/lib/supabase/admin";
import { withAudit } from "./host-mcp-core";

/**
 * Host service `mcp` (docs/MODULES.md → Host services): the kit's MCP tools,
 * connected in-process as `userId`. No token and no HTTP hop, so it needs no
 * `MCP_JWT_SECRET`; `MCP_ENABLED=off` still turns it off. Every call is
 * audited through `audit_log_event` (service role, IDs only).
 */
export function hostMcpFor(userId: string): ModHostMcp {
  return {
    async connect({ auditAction }) {
      if (env.MCP_ENABLED === "off") return null;
      const ctx = await buildStaffMcpContext(userId, { via: "assistant" });
      if (!ctx) return null;
      const session = await connectInMemory(ctx);
      const admin = createAdminClient();
      return withAudit(session, {
        action: auditAction,
        actorId: userId,
        log: async (entry) => {
          const { error } = await admin.rpc("audit_log_event", {
            _action: entry.action,
            _actor_id: entry.actorId,
            _actor_type: "user",
            _entity_type: "mcp_tool",
            _entity_id: entry.tool,
            _meta: entry.meta as Json,
          });
          if (error) throw new Error(error.message);
        },
      });
    },
  };
}
