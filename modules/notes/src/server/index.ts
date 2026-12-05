import "server-only";

import type { ModRouteTable } from "@acme/mod-kit/server";
import { getModuleSettings } from "@acme/mod-kit/payload";

import type { NotesSettings } from "../payload/settings";
import { settings } from "../payload/settings";

/** Authed + rate-limited by the host dispatcher (golden rule #6). */
export const routes: ModRouteTable = {
  "GET /ping": async (_req, ctx) => {
    const s = await getModuleSettings<NotesSettings>(
      await ctx.getPayload(),
      settings,
    );
    return Response.json({ ok: true, user: ctx.user.id, greeting: s.greeting });
  },
};
