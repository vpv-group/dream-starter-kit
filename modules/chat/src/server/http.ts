import "server-only";

import type { ModRouteContext } from "@acme/mod-kit/server";
import { isAiGatewayConfigured } from "@acme/config";

import { isTestEnvironment } from "../vendor/lib/constants";
import { ChatbotError } from "../vendor/lib/errors";

/** Small helpers shared by the chat's routes and the admin assistant's. */

export const json = (status: number, body: Record<string, unknown>) =>
  Response.json(body, { status });

// Under Playwright the vendored mock models answer (vendor/lib/ai/providers),
// so the chat runs without a gateway key.
export const requireGateway = () =>
  isAiGatewayConfigured() || isTestEnvironment
    ? null
    : new ChatbotError("bad_request:activate_gateway").toResponse();

export async function isStaff(ctx: ModRouteContext): Promise<boolean> {
  if (ctx.user.is_anonymous) return false;
  const { data } = await ctx.supabase
    .from("profiles")
    .select("is_staff")
    .eq("id", ctx.user.id)
    .maybeSingle();
  return data?.is_staff === true;
}

export function staffOnly(
  handler: (req: Request, ctx: ModRouteContext) => Promise<Response>,
) {
  return async (req: Request, ctx: ModRouteContext) =>
    (await isStaff(ctx))
      ? handler(req, ctx)
      : json(403, { error: "Staff only" });
}

const GATEWAY_CARD_ERROR =
  "AI Gateway requires a valid credit card on file to service requests";

/** The message the chat UI shows for a failed turn (upstream's wording). */
export function streamErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message.includes(GATEWAY_CARD_ERROR)) {
    return `${GATEWAY_CARD_ERROR}. Add a card in your Vercel team's AI Gateway settings to unlock the free credits.`;
  }
  if (
    error instanceof Error &&
    (error.name === "GatewayAuthenticationError" ||
      error.message.includes("Unauthenticated request to AI Gateway"))
  ) {
    return "The AI Gateway rejected the API key. Check AI_GATEWAY_API_KEY.";
  }
  return "Oops, an error occurred!";
}
