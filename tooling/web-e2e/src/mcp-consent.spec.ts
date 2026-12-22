import { createHash, randomBytes } from "node:crypto";
import type { APIRequestContext } from "@playwright/test";

import { deleteMcpClient } from "./helpers/db";
import { FOUNDER_STORAGE_STATE } from "./helpers/founder";
import { expect, test } from "./helpers/test";

/**
 * Connecting an MCP client asks first (docs/MCP.md → Auth). Any client can
 * register itself, so a signed-in session alone must never yield an
 * authorization code: /oauth/authorize shows the approval screen, and only its
 * Allow button (a POST carrying the consent ticket) issues one. Acts as the
 * founder (an admin, so `mcp.use` holds).
 *
 * The server is on by default: no MCP_JWT_SECRET is set in E2E, so these also
 * prove the Vault-provisioned signing secret works end to end.
 */
test.use({ storageState: FOUNDER_STORAGE_STATE });

// Never served: the test reads the redirect to it, it never follows it.
const REDIRECT = "https://mcp-client.example/callback";

test("an MCP client gets a code only after Allow", async ({
  page,
  request,
}) => {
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
    // The approval screen refuses to be framed, by any site
    // (lib/embed/no-frame.ts; proxy.ts sets both headers).
    const consentPage = await page.request.get(
      direct.headers().location ?? "",
      { maxRedirects: 0 },
    );
    expect(consentPage.headers()["content-security-policy"]).toBe(
      "frame-ancestors 'none'",
    );
    expect(consentPage.headers()["x-frame-options"]).toBe("DENY");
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
    // No scope asked for: read and change, as before scopes existed.
    await expect(page.getByTestId("mcp-consent-access")).toHaveText(
      "Read and change",
    );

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
    expect(((await token.json()) as { scope: string }).scope).toBe(
      "mcp:read mcp:write",
    );
  } finally {
    await deleteMcpClient(clientId);
  }
});

/** A JSON-RPC call to /mcp with a bearer token (stateless Streamable HTTP). */
async function mcpCall(
  request: APIRequestContext,
  accessToken: string,
  method: string,
  params: Record<string, unknown> = {},
) {
  const res = await request.post("/mcp", {
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: "application/json, text/event-stream",
      "Content-Type": "application/json",
    },
    data: { jsonrpc: "2.0", id: 1, method, params },
  });
  expect(res.ok(), await res.text()).toBeTruthy();
  return (await res.json()) as {
    result?: {
      tools?: { name: string }[];
      isError?: boolean;
      content?: { text?: string }[];
    };
    error?: { message: string };
  };
}

test("a read-only (mcp:read) client can read but not change, and revoke disconnects it", async ({
  page,
  request,
}) => {
  test.setTimeout(120_000);

  // Discovery advertises the scopes and the revocation endpoint.
  const discovery = await request.get(
    "/.well-known/oauth-authorization-server",
  );
  expect(discovery.ok()).toBeTruthy();
  const meta = (await discovery.json()) as {
    scopes_supported: string[];
    revocation_endpoint: string;
  };
  expect(meta.scopes_supported).toEqual(["mcp:read", "mcp:write"]);
  expect(new URL(meta.revocation_endpoint).pathname).toBe("/oauth/revoke");
  expect(
    (await request.get("/.well-known/oauth-protected-resource")).ok(),
  ).toBeTruthy();

  const name = `E2E Read Only ${Date.now()}`;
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
      scope: "mcp:read",
      state: "e2e-read",
    });
    await page.goto(`/oauth/authorize?${params.toString()}`);
    await expect(page.getByTestId("mcp-consent-access")).toHaveText(
      "Read only",
      { timeout: 60_000 },
    );
    const [allowed] = await Promise.all([
      page.waitForResponse(
        (r) =>
          r.request().method() === "POST" &&
          new URL(r.url()).pathname === "/oauth/authorize",
      ),
      page.getByRole("button", { name: "Allow" }).click(),
    ]);
    expect(allowed.status()).toBe(303);
    const code =
      new URL(allowed.headers().location ?? "").searchParams.get("code") ?? "";

    const tokenRes = await request.post("/oauth/token", {
      form: {
        grant_type: "authorization_code",
        code,
        redirect_uri: REDIRECT,
        client_id: clientId,
        code_verifier: verifier,
      },
    });
    expect(tokenRes.ok(), await tokenRes.text()).toBeTruthy();
    const tokens = (await tokenRes.json()) as {
      access_token: string;
      refresh_token: string;
      scope: string;
    };
    expect(tokens.scope).toBe("mcp:read");

    // Lists and reads…
    const listed = await mcpCall(request, tokens.access_token, "tools/list");
    expect(listed.result?.tools?.map((t) => t.name)).toContain(
      "create_content",
    );
    const read = await mcpCall(request, tokens.access_token, "tools/call", {
      name: "list_collections",
      arguments: {},
    });
    expect(read.result?.isError).toBeFalsy();

    // …but a write is refused.
    const write = await mcpCall(request, tokens.access_token, "tools/call", {
      name: "create_content",
      arguments: { collection: "posts", data: { title: `E2E ${Date.now()}` } },
    });
    expect(write.result?.isError).toBe(true);
    expect(write.result?.content?.[0]?.text).toContain("read only");

    // RFC 7009 revoke: 200, and the next refresh fails.
    const revoked = await request.post("/oauth/revoke", {
      form: {
        token: tokens.refresh_token,
        token_type_hint: "refresh_token",
        client_id: clientId,
      },
    });
    expect(revoked.status()).toBe(200);
    const unknown = await request.post("/oauth/revoke", {
      form: { token: "not-a-token", client_id: clientId },
    });
    expect(unknown.status()).toBe(200);
    const refreshed = await request.post("/oauth/token", {
      form: {
        grant_type: "refresh_token",
        refresh_token: tokens.refresh_token,
        client_id: clientId,
      },
    });
    expect(refreshed.status()).toBe(400);
  } finally {
    await deleteMcpClient(clientId);
  }
});
