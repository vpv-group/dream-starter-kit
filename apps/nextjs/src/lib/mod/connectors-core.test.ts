import { describe, expect, it, vi } from "vitest";

import {
  connectorDisconnect,
  connectorForward,
  connectorStartUrl,
  connectorStatus,
  connectorWebhookTarget,
  githubSyncAccess,
  githubSyncRevoke,
  githubSyncStart,
  githubSyncToken,
  slackSyncAccess,
  slackSyncCall,
  slackSyncRevoke,
  slackSyncStart,
} from "./connectors-core";

const REGISTRY = "https://www.meetdream.com/api/mod/modules/v1";

function fake(status: number, body: unknown) {
  return vi.fn((_url: string, _init?: RequestInit) =>
    Promise.resolve(Response.json(body, { status })),
  );
}

const opts = (fetchImpl: ReturnType<typeof fake>) => ({
  registry: REGISTRY,
  siteKey: "dsk_site",
  fetchImpl: fetchImpl as unknown as typeof fetch,
});

describe("Meet Dream connectors", () => {
  it("starts a connect flow with the return path and mode, signed by the site key", async () => {
    const fetcher = fake(200, { url: "https://www.meetdream.com/oauth/x" });
    const res = await connectorStartUrl(
      opts(fetcher),
      "stripe",
      "https://app.example.com/admin/collections/kit-modules/3",
      "test",
    );
    expect(res).toEqual({
      status: "ok",
      url: "https://www.meetdream.com/oauth/x",
    });
    const [url, init] = fetcher.mock.calls[0] ?? [];
    expect(url).toBe(`${REGISTRY}/connect/stripe/start`);
    expect(init?.method).toBe("POST");
    expect(
      (init?.headers as Record<string, string>)["X-Dream-License-Key"],
    ).toBe("dsk_site");
    expect(JSON.parse(init?.body as string)).toEqual({
      returnTo: "https://app.example.com/admin/collections/kit-modules/3",
      mode: "test",
    });
  });

  it("parses the site's connection status", async () => {
    const fetcher = fake(200, {
      accountId: "acct_123",
      accountName: "Acme",
      livemode: false,
      publishableKey: "pk_test_platform",
      ready: false,
      onboardingUrl: "https://connect.stripe.com/setup/x",
    });
    const res = await connectorStatus(opts(fetcher), "stripe");
    expect(res.status).toBe("ok");
    if (res.status === "ok") {
      expect(res.connection.accountId).toBe("acct_123");
      expect(res.connection.ready).toBe(false);
      expect(res.connection.onboardingUrl).toContain("connect.stripe.com");
    }
    expect(fetcher.mock.calls[0]?.[0]).toBe(
      `${REGISTRY}/sites/connectors/stripe/status`,
    );
  });

  it("maps not_connected and malformed answers to calm states", async () => {
    expect(
      (
        await connectorStatus(
          opts(fake(404, { code: "not_connected", message: "Not connected" })),
          "stripe",
        )
      ).status,
    ).toBe("not_connected");
    expect(
      (await connectorStatus(opts(fake(200, { nope: true })), "stripe")).status,
    ).toBe("error");
    expect(
      (await connectorDisconnect(opts(fake(200, {})), "stripe")).status,
    ).toBe("ok");
  });

  it("forwards a provider call with the site key, never a provider credential, and passes the answer through", async () => {
    const fetcher = fake(402, { error: { type: "card_error" } });
    const res = await connectorForward(
      opts(fetcher),
      "stripe",
      "/v1/products",
      {
        method: "POST",
        headers: {
          Authorization: "Bearer sk_placeholder",
          "Content-Type": "application/x-www-form-urlencoded",
          "Idempotency-Key": "idem_1",
        },
        body: "name=Pro",
      },
    );
    expect(res.status).toBe(402);
    expect(await res.json()).toEqual({ error: { type: "card_error" } });
    const [url, init] = fetcher.mock.calls[0] ?? [];
    expect(url).toBe(`${REGISTRY}/sites/connectors/stripe/api/v1/products`);
    const headers = init?.headers as Record<string, string>;
    expect(headers["X-Dream-License-Key"]).toBe("dsk_site");
    expect(headers.Authorization).toBeUndefined();
    expect(headers["Idempotency-Key"]).toBe("idem_1");
    expect(init?.body).toBe("name=Pro");
  });

  it("registers the site's webhook target and returns its signing secret", async () => {
    const fetcher = fake(200, { secret: "whsec_site" });
    const res = await connectorWebhookTarget(
      opts(fetcher),
      "stripe",
      "https://app.example.com/api/mod/billing-adapter-stripe/webhook",
    );
    expect(res).toEqual({ status: "ok", secret: "whsec_site" });
    const [url, init] = fetcher.mock.calls[0] ?? [];
    expect(url).toBe(`${REGISTRY}/sites/connectors/stripe/webhook-target`);
    expect(JSON.parse(init?.body as string)).toEqual({
      url: "https://app.example.com/api/mod/billing-adapter-stripe/webhook",
    });
  });
});

describe("GitHub sync access", () => {
  it("starts a grant with the return URL and the forward route", async () => {
    const fetcher = fake(200, { url: "https://github.com/login/oauth/x" });
    const res = await githubSyncStart(
      opts(fetcher),
      "https://app.example.com/admin/collections/kit-modules/7",
      "/api/mod/projects-adapter-github/webhook",
    );
    expect(res).toEqual({
      status: "ok",
      url: "https://github.com/login/oauth/x",
    });
    const [url, init] = fetcher.mock.calls[0] ?? [];
    expect(url).toBe(`${REGISTRY}/connect/github/sync/start`);
    expect(init?.method).toBe("POST");
    expect(JSON.parse(init?.body as string)).toEqual({
      returnTo: "https://app.example.com/admin/collections/kit-modules/7",
      forwardPath: "/api/mod/projects-adapter-github/webhook",
    });
  });

  it("lists granted repositories and the forwarding secret", async () => {
    const fetcher = fake(200, {
      repos: [{ repo: "acme/web", repoId: "11", installationId: "5" }],
      forwardPath: "/api/mod/projects-adapter-github/webhook",
      forwardSecret: "s3cret",
    });
    const res = await githubSyncAccess(opts(fetcher));
    expect(res).toEqual({
      status: "ok",
      repos: [{ repo: "acme/web", repoId: "11", installationId: "5" }],
      forwardPath: "/api/mod/projects-adapter-github/webhook",
      forwardSecret: "s3cret",
    });
    expect(fetcher.mock.calls[0]?.[0]).toBe(`${REGISTRY}/sites/github/sync`);
  });

  it("mints a token for one repository", async () => {
    const fetcher = fake(200, {
      token: "ghs_x",
      expiresAt: "2030-01-01T00:00:00.000Z",
      repo: "acme/web",
      permissions: { issues: "write", metadata: "read" },
    });
    const res = await githubSyncToken(opts(fetcher), "acme/web");
    expect(res.status).toBe("ok");
    if (res.status === "ok") expect(res.token.token).toBe("ghs_x");
    const [url, init] = fetcher.mock.calls[0] ?? [];
    expect(url).toBe(`${REGISTRY}/sites/github/sync-token`);
    expect(JSON.parse(init?.body as string)).toEqual({ repo: "acme/web" });
  });

  it("reports an ungranted repository as not connected", async () => {
    const fetcher = fake(403, {
      code: "not_granted",
      message: "This repository isn't granted to the site",
    });
    const res = await githubSyncToken(opts(fetcher), "acme/other");
    expect(res).toEqual({
      status: "not_connected",
      message: "This repository isn't granted to the site",
    });
  });

  it("revokes a grant with DELETE", async () => {
    const fetcher = fake(200, { ok: true, revoked: true });
    const res = await githubSyncRevoke(opts(fetcher), "acme/web");
    expect(res).toEqual({ status: "ok", revoked: true });
    expect(fetcher.mock.calls[0]?.[1]?.method).toBe("DELETE");
  });

  it("rejects a malformed answer", async () => {
    const fetcher = fake(200, { repos: "nope" });
    const res = await githubSyncAccess(opts(fetcher));
    expect(res.status).toBe("error");
  });
});

/**
 * The shared contract with meetdream.com (packages/mod-kit/contracts): every
 * answer it documents must parse here, so a change on either side fails a
 * test instead of a customer's checkout. meet-dream tests its broker against
 * the same file.
 */
describe("Stripe connector contract (packages/mod-kit/contracts)", async () => {
  const { default: contract } =
    (await import("../../../../../packages/mod-kit/contracts/stripe-connector.json")) as {
      default: {
        broker: {
          start: {
            path: string;
            request: { returnTo: string; mode: "test" | "live" };
            response: { status: number; body: unknown };
          };
          status: {
            path: string;
            responses: Record<string, { status: number; body: unknown }>;
          };
          webhookTarget: {
            path: string;
            request: { url: string };
            response: { status: number; body: unknown };
          };
          disconnect: {
            path: string;
            response: { status: number; body: unknown };
          };
        };
      };
    };
  const { broker } = contract;
  const urlOf = (f: ReturnType<typeof fake>) => f.mock.calls[0]?.[0];

  it("start", async () => {
    const f = fake(broker.start.response.status, broker.start.response.body);
    const res = await connectorStartUrl(
      opts(f),
      "stripe",
      broker.start.request.returnTo,
      broker.start.request.mode,
    );
    expect(res.status).toBe("ok");
    expect(urlOf(f)).toBe(`${REGISTRY}${broker.start.path}`);
  });

  it("status: ready, onboarding and not connected", async () => {
    for (const [name, answer] of Object.entries(broker.status.responses)) {
      const f = fake(answer.status, answer.body);
      const res = await connectorStatus(opts(f), "stripe");
      expect(urlOf(f), name).toBe(`${REGISTRY}${broker.status.path}`);
      expect(res.status, name).toBe(
        name === "notConnected" ? "not_connected" : "ok",
      );
      if (res.status === "ok") {
        expect(res.connection.ready, name).toBe(name === "ready");
      }
    }
  });

  it("webhook target", async () => {
    const f = fake(
      broker.webhookTarget.response.status,
      broker.webhookTarget.response.body,
    );
    const res = await connectorWebhookTarget(
      opts(f),
      "stripe",
      broker.webhookTarget.request.url,
    );
    expect(res).toEqual({ status: "ok", secret: "whsec_site_secret" });
    expect(urlOf(f)).toBe(`${REGISTRY}${broker.webhookTarget.path}`);
  });

  it("disconnect", async () => {
    const f = fake(
      broker.disconnect.response.status,
      broker.disconnect.response.body,
    );
    expect((await connectorDisconnect(opts(f), "stripe")).status).toBe("ok");
    expect(urlOf(f)).toBe(`${REGISTRY}${broker.disconnect.path}`);
  });
});

describe("Slack sync", () => {
  it("starts a grant for one part with the return URL and the forward route", async () => {
    const fetcher = fake(200, { url: "https://slack.com/oauth/v2/authorize" });
    const res = await slackSyncStart(
      opts(fetcher),
      "https://app.example.com/admin/collections/kit-modules/4",
      "/api/mod/slack/events",
      "projects",
    );
    expect(res).toEqual({
      status: "ok",
      url: "https://slack.com/oauth/v2/authorize",
    });
    const [url, init] = fetcher.mock.calls[0] ?? [];
    expect(url).toBe(`${REGISTRY}/connect/slack/sync/start`);
    expect(init?.method).toBe("POST");
    expect(JSON.parse(init?.body as string)).toEqual({
      returnTo: "https://app.example.com/admin/collections/kit-modules/4",
      forwardPath: "/api/mod/slack/events",
      part: "projects",
    });
  });

  it("reads the grants, defaulting what an older broker leaves out", async () => {
    const fetcher = fake(200, {
      lists: [{ listId: "F1", teamId: "T1", name: "Roadmap" }],
    });
    const res = await slackSyncAccess(opts(fetcher));
    expect(res).toEqual({
      status: "ok",
      lists: [{ listId: "F1", teamId: "T1", name: "Roadmap" }],
      chat: null,
      botUserId: null,
      forwardPath: null,
      forwardSecret: null,
      canvases: [],
      channels: [],
      parts: {},
    });
    expect(fetcher.mock.calls[0]?.[0]).toBe(`${REGISTRY}/sites/slack/sync`);
    expect(fetcher.mock.calls[0]?.[1]?.method).toBe("GET");
  });

  it("passes canvases, channels, parts and newer fields through", async () => {
    const fetcher = fake(200, {
      lists: [],
      canvases: [{ teamId: "T1", canvasId: "F9", name: "Notes" }],
      channels: [
        { teamId: "T1", channelId: "C1", name: "team", huddles: true },
      ],
      parts: { notes: { forwardPath: "/n", forwardSecret: "s" } },
      later: { field: 1 },
    });
    const res = await slackSyncAccess(opts(fetcher));
    expect(res).toMatchObject({
      status: "ok",
      canvases: [{ teamId: "T1", canvasId: "F9", name: "Notes" }],
      channels: [
        {
          teamId: "T1",
          channelId: "C1",
          name: "team",
          huddles: true,
          notify: false,
        },
      ],
      parts: { notes: { forwardPath: "/n", forwardSecret: "s" } },
      later: { field: 1 },
    });
  });

  it("makes a Web API call for a list or a chat channel", async () => {
    const fetcher = fake(200, { data: { ok: true } });
    expect(
      await slackSyncCall(
        opts(fetcher),
        { listId: "F1" },
        "slackLists.items.list",
        {
          limit: 10,
        },
      ),
    ).toEqual({ status: "ok", data: { ok: true } });
    await slackSyncCall(
      opts(fetcher),
      { channel: "C1", teamId: "T1" },
      "chat.postMessage",
      { text: "hi" },
    );
    const bodies = fetcher.mock.calls.map(
      ([, init]) => JSON.parse(init?.body as string) as unknown,
    );
    expect(fetcher.mock.calls[0]?.[0]).toBe(`${REGISTRY}/sites/slack/call`);
    expect(bodies).toEqual([
      { listId: "F1", method: "slackLists.items.list", args: { limit: 10 } },
      {
        channel: "C1",
        teamId: "T1",
        method: "chat.postMessage",
        args: { text: "hi" },
      },
    ]);
  });

  it("reports an ungranted list as not connected and a body without data as an error", async () => {
    expect(
      await slackSyncCall(
        opts(fake(403, { code: "not_granted", message: "Not granted" })),
        { listId: "F2" },
        "slackLists.items.list",
        {},
      ),
    ).toEqual({ status: "not_connected", message: "Not granted" });
    expect(
      (
        await slackSyncCall(
          opts(fake(200, { ok: true })),
          { listId: "F2" },
          "x",
          {},
        )
      ).status,
    ).toBe("error");
  });

  it("revokes a list with DELETE", async () => {
    const fetcher = fake(200, { revoked: true });
    expect(await slackSyncRevoke(opts(fetcher), "F1")).toEqual({
      status: "ok",
      revoked: true,
    });
    const [url, init] = fetcher.mock.calls[0] ?? [];
    expect(url).toBe(`${REGISTRY}/sites/slack/sync`);
    expect(init?.method).toBe("DELETE");
    expect(JSON.parse(init?.body as string)).toEqual({ listId: "F1" });
  });
});

describe("Slack connector contract (packages/mod-kit/contracts)", async () => {
  const { default: contract } =
    (await import("../../../../../packages/mod-kit/contracts/slack-connector.json")) as {
      default: {
        broker: {
          start: {
            path: string;
            request: {
              returnTo: string;
              forwardPath: string;
              part: "projects" | "chat";
            };
            response: { status: number; body: unknown };
          };
          access: {
            path: string;
            responses: Record<string, { status: number; body: unknown }>;
          };
          call: {
            path: string;
            requests: {
              list: {
                listId: string;
                method: string;
                args: Record<string, unknown>;
              };
              chat: {
                channel: string;
                teamId: string;
                method: string;
                args: Record<string, unknown>;
              };
            };
            response: { status: number; body: unknown };
            notGranted: { status: number; body: unknown };
          };
          revoke: {
            path: string;
            request: { listId: string };
            response: { status: number; body: unknown };
          };
        };
      };
    };
  const { broker } = contract;
  const urlOf = (f: ReturnType<typeof fake>) => f.mock.calls[0]?.[0];
  const bodyOf = (f: ReturnType<typeof fake>): unknown =>
    JSON.parse(f.mock.calls[0]?.[1]?.body as string) as unknown;

  it("start", async () => {
    const f = fake(broker.start.response.status, broker.start.response.body);
    const { returnTo, forwardPath, part } = broker.start.request;
    const res = await slackSyncStart(opts(f), returnTo, forwardPath, part);
    expect(res.status).toBe("ok");
    expect(urlOf(f)).toBe(`${REGISTRY}${broker.start.path}`);
    expect(bodyOf(f)).toEqual(broker.start.request);
  });

  it("access: granted, no grant and not connected", async () => {
    for (const [name, answer] of Object.entries(broker.access.responses)) {
      const f = fake(answer.status, answer.body);
      const res = await slackSyncAccess(opts(f));
      expect(urlOf(f), name).toBe(`${REGISTRY}${broker.access.path}`);
      expect(res.status, name).toBe(
        name === "notConnected" ? "not_connected" : "ok",
      );
    }
  });

  it("call: a list and a chat channel", async () => {
    for (const request of Object.values(broker.call.requests)) {
      const f = fake(broker.call.response.status, broker.call.response.body);
      const { method, args, ...scope } = request;
      const res = await slackSyncCall(opts(f), scope, method, args);
      expect(res.status).toBe("ok");
      expect(urlOf(f)).toBe(`${REGISTRY}${broker.call.path}`);
      expect(bodyOf(f)).toEqual(request);
    }
    const f = fake(broker.call.notGranted.status, broker.call.notGranted.body);
    const { method, args, ...scope } = broker.call.requests.list;
    expect((await slackSyncCall(opts(f), scope, method, args)).status).toBe(
      "not_connected",
    );
  });

  it("revoke", async () => {
    const f = fake(broker.revoke.response.status, broker.revoke.response.body);
    const res = await slackSyncRevoke(opts(f), broker.revoke.request.listId);
    expect(res).toEqual({ status: "ok", revoked: true });
    expect(urlOf(f)).toBe(`${REGISTRY}${broker.revoke.path}`);
    expect(bodyOf(f)).toEqual(broker.revoke.request);
  });
});
