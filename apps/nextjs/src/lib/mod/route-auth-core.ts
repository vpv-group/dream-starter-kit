/**
 * Who is calling a module route (`/api/mod/<slug>/…`), for the dispatcher
 * (app/api/mod/[mod]/[[...route]]/route.ts).
 *
 * A caller proves a session one of two ways: `Authorization: Bearer <access
 * token>` (native) or the session cookie (web). But an `Authorization`
 * header isn't always a session: a module's public route can take its own
 * credentials there (`Basic <id:secret>` on a token endpoint, a cron secret,
 * a bearer token the module signed itself). Those are for the module's
 * handler to check. They must never be sent to the auth server: it can't
 * use them, each call would cost a round trip, and a secret would leave the
 * app for a service that doesn't need it.
 *
 * Pure (the clients are injected) so it is unit-testable without a backend.
 */

/** The parts of an auth user the dispatcher reads. */
interface SessionUser {
  is_anonymous?: boolean;
}

/** The slice of a Supabase client used to look the caller up. */
export interface RouteAuthClient<U extends SessionUser = SessionUser> {
  auth: {
    getUser: () => PromiseLike<{
      data: { user: U | null };
      error: unknown;
    }>;
  };
}

/** The user type a client's `auth.getUser()` yields. */
type UserOf<C> =
  C extends RouteAuthClient<infer U extends SessionUser> ? U : never;

export interface RouteAuthDeps<C> {
  /** An RLS client that sends this session bearer on every request. */
  bearerClient: (authHeader: string) => C;
  /** The RLS client of the web session cookie. */
  cookieClient: () => C | Promise<C>;
  /** A client with no session at all (the anon key only). */
  anonClient: () => C;
}

function decodeClaims(segment: string): unknown {
  try {
    return JSON.parse(Buffer.from(segment, "base64url").toString("utf8"));
  } catch {
    return null;
  }
}

/**
 * Whether an `Authorization` header could be a session of the auth server:
 * the `Bearer` scheme carrying a JWT (three dot-separated parts) whose
 * claims name a user (`sub`) and a database role (`role`), as every session
 * access token does. Nothing is verified here, the auth server does that;
 * this only decides whether the header is worth sending to it. `Basic …`,
 * opaque bearer tokens, API keys and tokens signed for something else
 * (no `role`) are not.
 */
export function isSessionBearer(header: string | null | undefined): boolean {
  const match = /^Bearer\s+(\S+)$/i.exec(header?.trim() ?? "");
  const parts = match?.[1]?.split(".") ?? [];
  if (parts.length !== 3 || parts.some((part) => part === "")) return false;
  const claims = decodeClaims(parts[1] ?? "");
  if (!claims || typeof claims !== "object") return false;
  const { sub, role } = claims as Record<string, unknown>;
  return typeof sub === "string" && sub !== "" && typeof role === "string";
}

/**
 * Authenticate either session style and return the caller with their
 * RLS-scoped client:
 *  - no `Authorization` header: the session cookie (web);
 *  - a session bearer: that token (native);
 *  - any other `Authorization` header: no session. The auth server is not
 *    asked, and the client returned carries no credentials from the request.
 *
 * Anonymous sessions (`is_anonymous`, the visitor identity minted for
 * favorites and guest checkout) only count with `allowAnonymous` (public
 * routes).
 */
export async function authenticateRequest<C extends RouteAuthClient>(
  authHeader: string | null,
  deps: RouteAuthDeps<C>,
  opts: { allowAnonymous?: boolean } = {},
): Promise<{ user: UserOf<C> | null; supabase: C }> {
  if (authHeader && !isSessionBearer(authHeader)) {
    return { user: null, supabase: deps.anonClient() };
  }
  const supabase = authHeader
    ? deps.bearerClient(authHeader)
    : await deps.cookieClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error || !user) return { user: null, supabase };
  if (user.is_anonymous && !opts.allowAnonymous)
    return { user: null, supabase };
  return { user: user as UserOf<C>, supabase };
}
