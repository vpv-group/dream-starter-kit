import "server-only";

import type { ConsentBinding, ValidatedAuthorizeRequest } from "@acme/mcp";
import {
  OAuthError,
  OAuthRedirectError,
  validateAuthorizeRequest,
} from "@acme/mcp";

import { getMcpStoreClient } from "~/lib/mcp/config";
import { createClient } from "~/lib/supabase/server";

/**
 * Where an /oauth/authorize request stands, shared by the authorize route
 * (GET sends the person to the consent page, POST issues the code) and the
 * consent page itself, so all three apply the same checks.
 */
export type AuthorizeState =
  /** Bad client_id / redirect_uri: unsafe to redirect, show the error. */
  | { kind: "error"; status: number; message: string }
  /** An OAuth error that is safe to report to the client's redirect_uri. */
  | { kind: "client-redirect"; url: string }
  /** Nobody (or only an anonymous visitor) is signed in. */
  | { kind: "sign-in" }
  | {
      kind: "ready";
      validated: ValidatedAuthorizeRequest;
      userId: string;
      binding: ConsentBinding;
      /** Where "Cancel" goes: the client's redirect with access_denied. */
      denyUrl: string;
    };

/** The authorize parameters, in the order the spec lists them. */
export const AUTHORIZE_PARAMS = [
  "response_type",
  "client_id",
  "redirect_uri",
  "code_challenge",
  "code_challenge_method",
  "scope",
  "state",
  "resource",
] as const;

export async function resolveAuthorize(
  params: URLSearchParams,
): Promise<AuthorizeState> {
  const store = getMcpStoreClient();
  let validated: ValidatedAuthorizeRequest;
  try {
    validated = await validateAuthorizeRequest(store, params);
  } catch (err) {
    if (err instanceof OAuthRedirectError) {
      return { kind: "client-redirect", url: err.toRedirectUrl() };
    }
    if (err instanceof OAuthError) {
      return {
        kind: "error",
        status: err.status,
        message: `${err.error}: ${err.description}`,
      };
    }
    throw err;
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  // An anonymous visitor (e.g. one who favorited something) is not signed in.
  if (!user || user.is_anonymous) return { kind: "sign-in" };

  // Staff and Partner users whose role holds `mcp.use` (Roles &
  // Permissions, docs/ROLES.md) — asked as the person (their own session).
  const [{ data: kind }, { data: canMcp }] = await Promise.all([
    supabase.rpc("caller_role_kind"),
    supabase.rpc("has_permission", { _key: "mcp.use" }),
  ]);
  if ((kind !== "staff" && kind !== "partner") || canMcp !== true) {
    return {
      kind: "client-redirect",
      url: new OAuthRedirectError(
        validated.redirectUri,
        "access_denied",
        "This account does not have access to the MCP server (it needs a staff or partner role that may connect an AI assistant).",
        validated.state,
      ).toRedirectUrl(),
    };
  }

  return {
    kind: "ready",
    validated,
    userId: user.id,
    binding: {
      userId: user.id,
      clientId: validated.client.id,
      redirectUri: validated.redirectUri,
      codeChallenge: validated.codeChallenge,
      state: validated.state,
      scope: validated.scope,
    },
    denyUrl: new OAuthRedirectError(
      validated.redirectUri,
      "access_denied",
      "The request was not approved.",
      validated.state,
    ).toRedirectUrl(),
  };
}
