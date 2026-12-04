import "server-only";

import { createClient } from "@supabase/supabase-js";

import type { Database } from "@acme/api/types";
import { mintSupabaseUserToken } from "@acme/mcp";

import { env, supabaseAnonKey } from "~/env";

/** Whether this site can act as a user for module MCP tools. */
export function callerClientAvailable(): boolean {
  return !!env.SUPABASE_JWT_SECRET;
}

/**
 * A Supabase client signed in AS `userId`, for module MCP tools
 * (`ModMcpContext.asCaller`). Each request mints a 5-minute token with the
 * project's JWT secret, so RLS, `auth.uid()` and triggers behave exactly as
 * in the app. Server-only: the secret never leaves this process, and the
 * token is only ever sent to Supabase.
 */
export function createCallerClient(userId: string) {
  const secret = env.SUPABASE_JWT_SECRET;
  if (!secret) {
    throw new Error(
      "SUPABASE_JWT_SECRET is not set, so module MCP tools can't act as the " +
        "caller. Add the project's JWT secret to the server env (.env.example).",
    );
  }
  let cached: { token: string; until: number } | null = null;
  return createClient<Database>(
    env.NEXT_PUBLIC_SUPABASE_URL,
    supabaseAnonKey(),
    {
      auth: { persistSession: false, autoRefreshToken: false },
      // Called before every request: reuse the token until a minute before it
      // expires (tool calls are short, but a batch could outlive one token).
      accessToken: async () => {
        const now = Date.now();
        if (!cached || cached.until < now) {
          cached = {
            token: await mintSupabaseUserToken({ secret, userId }),
            until: now + 4 * 60_000,
          };
        }
        return cached.token;
      },
    },
  );
}
