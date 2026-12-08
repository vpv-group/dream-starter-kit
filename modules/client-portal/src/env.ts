import { z } from "zod";

/**
 * Client portal env (server-only). All optional.
 *
 * - MOD_CLIENT_PORTAL_INBOUND_SECRET: shared secret the inbound email
 *   webhook must present (reply by email; docs/EMAIL.md). Without it the
 *   inbound route answers 503.
 * - CRON_SECRET (kit): guards the sync cron route.
 */
const server = {
  MOD_CLIENT_PORTAL_INBOUND_SECRET: z.string().min(16).optional(),
};

export default { server };
