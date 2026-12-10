import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { signConsentTicket } from "@acme/mcp";
import { Button } from "@acme/ui/button";

import { AUTHORIZE_PARAMS, resolveAuthorize } from "~/lib/mcp/authorize";
import { getMcpOAuthConfig, isMcpEnabled } from "~/lib/mcp/config";
import { getBranding } from "~/lib/payload";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Connect an AI assistant",
  robots: { index: false },
};

/**
 * The approval screen for connecting an MCP client (docs/MCP.md → Auth).
 * /oauth/authorize sends a signed-in, permitted person here; Allow posts back
 * to it with a consent ticket bound to this person and this exact request.
 * Any client can register itself, so the page names the client and, above
 * all, the address it will send the person to.
 */
export default async function McpConsentPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  if (!isMcpEnabled()) notFound();

  const raw = await searchParams;
  const params = new URLSearchParams();
  for (const name of AUTHORIZE_PARAMS) {
    const value = raw[name];
    if (typeof value === "string") params.set(name, value);
  }

  const state = await resolveAuthorize(params);
  if (state.kind === "client-redirect") redirect(state.url);
  // The authorize endpoint owns the sign-in bounce.
  if (state.kind === "sign-in") {
    redirect(`/oauth/authorize?${params.toString()}`);
  }
  if (state.kind === "error") {
    return (
      <div className="flex flex-col gap-2 text-center">
        <h1 className="text-2xl font-semibold">Can&apos;t connect</h1>
        <p className="text-muted-foreground text-sm">
          This connection request isn&apos;t valid. Start it again from your AI
          assistant.
        </p>
        <p className="text-muted-foreground text-xs">{state.message}</p>
      </div>
    );
  }

  const branding = await getBranding();
  const ticket = signConsentTicket(
    getMcpOAuthConfig().jwtSecret,
    state.binding,
  );
  const clientName = state.validated.client.client_name?.trim();
  const destination = new URL(state.validated.redirectUri);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2 text-center">
        <h1 className="text-2xl font-semibold">Connect an AI assistant?</h1>
        <p className="text-muted-foreground text-sm">
          {clientName ? (
            <>
              <span className="text-foreground font-medium">{clientName}</span>{" "}
              wants
            </>
          ) : (
            "An app wants"
          )}{" "}
          to use {branding.appName} as you: read and change what your role
          allows.
        </p>
      </div>
      <dl className="bg-muted/50 flex flex-col gap-3 rounded-lg border p-4 text-sm">
        <div className="flex flex-col gap-1">
          <dt className="text-muted-foreground">You&apos;ll be sent to</dt>
          <dd className="font-medium break-all">{destination.host}</dd>
        </div>
        <p className="text-muted-foreground text-xs">
          Only allow this if you started the connection yourself and recognise
          that address.
        </p>
      </dl>
      <form
        method="post"
        action="/oauth/authorize"
        className="flex flex-col gap-3"
      >
        {[...params.entries()].map(([name, value]) => (
          <input key={name} type="hidden" name={name} value={value} />
        ))}
        <input type="hidden" name="consent_ticket" value={ticket} />
        <Button type="submit" size="lg" className="w-full">
          Allow
        </Button>
        <Button asChild variant="outline" size="lg" className="w-full">
          <a href={state.denyUrl}>Cancel</a>
        </Button>
      </form>
    </div>
  );
}
