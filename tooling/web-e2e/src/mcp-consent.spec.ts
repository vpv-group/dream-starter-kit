import { createHash, randomBytes } from "node:crypto";

import { deleteMcpClient } from "./helpers/db";
import { FOUNDER_STORAGE_STATE } from "./helpers/founder";
import { expect, test } from "./helpers/test";

/**
 * Connecting an MCP client asks first (docs/MCP.md → Auth). Any client can
 * register itself, so a signed-in session alone must never yield an
 * authorization code: /oauth/authorize shows the approval screen, and only its
 * Allow button (a POST carrying the consent ticket) issues one. Acts as the
 * founder (an admin, so `mcp.use` holds).
 */
test.use({ storageState: FOUNDER_STORAGE_STATE });

// Never served: the test reads the redirect to it, it never follows it.
const REDIRECT = "https://mcp-client.example/callback";

test("an MCP client gets a code only after Allow", async ({
  page,
  request,
}) => {
  const discovery = await request.get(
    "/.well-known/oauth-authorization-server",
  );
  test.skip(!discovery.ok(), "MCP_JWT_SECRET is not set");
  test.setTimeout(120_000);

  const name = `E2E Consent ${Date.now()}`;
  const registered = await request.post("/oauth/register", {
    data: { client_name: name, redirect_uris: [REDIRECT] },
  });
  expect(registered.ok(), await registered.text()).toBeTruthy();
  const { client_id: clientId } = (await registered.json()) as {
    client_id: string;
  };

  try {
    const verifier = randomBytes(32).toString("base64url");
    const params = new URLSearchParams({
      response_type: "code",
      client_id: clientId,
      redirect_uri: REDIRECT,
      code_challenge: createHash("sha256").update(verifier).digest("base64url"),
      code_challenge_method: "S256",
      state: "e2e-state",
    });

    // The session alone: no code, however the endpoint is called.
    const direct = await page.request.get(
      `/oauth/authorize?${params.toString()}`,
      {
        maxRedirects: 0,
      },
    );
    expect(direct.status()).toBe(307);
    expect(direct.headers().location).toContain("/oauth/consent?");
    const forged = await page.request.post("/oauth/authorize", {
      form: { ...Object.fromEntries(params), consent_ticket: "9999999999.x" },
      maxRedirects: 0,
    });
    expect(forged.status()).toBe(400);

    // The approval screen names the client and where it sends the person.
    await page.goto(`/oauth/authorize?${params.toString()}`);
    await expect(
      page.getByRole("heading", { name: "Connect an AI assistant?" }),
    ).toBeVisible({ timeout: 60_000 });
    await expect(page.getByText(name)).toBeVisible();
    await expect(page.getByText("mcp-client.example")).toBeVisible();

    // Allow posts the form; the answer redirects to the client's address
    // (never served, so read it from the response instead of following it).
    const [allowed] = await Promise.all([
      page.waitForResponse(
        (r) =>
          r.request().method() === "POST" &&
          new URL(r.url()).pathname === "/oauth/authorize",
      ),
      page.getByRole("button", { name: "Allow" }).click(),
    ]);
    expect(allowed.status()).toBe(303);
    const landed = new URL(allowed.headers().location ?? "");
    expect(`${landed.origin}${landed.pathname}`).toBe(REDIRECT);
    expect(landed.searchParams.get("state")).toBe("e2e-state");
    const code = landed.searchParams.get("code");
    expect(code).toBeTruthy();

    // And that code is a working one.
    const token = await request.post("/oauth/token", {
      form: {
        grant_type: "authorization_code",
        code: code ?? "",
        redirect_uri: REDIRECT,
        client_id: clientId,
        code_verifier: verifier,
      },
    });
    expect(token.ok(), await token.text()).toBeTruthy();
  } finally {
    await deleteMcpClient(clientId);
  }
});
