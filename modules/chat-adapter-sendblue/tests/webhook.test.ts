import { beforeEach, describe, expect, it, vi } from "vitest";

import type { ModPublicRouteContext } from "@acme/mod-kit/server";

// The Chat SDK's `Chat` is replaced by a fake that keeps the handlers the
// module registers and the adapter it was given, so each test can deliver a
// message the way the SDK would. The Sendblue adapter itself is the real one.
interface FakeThread {
  id: string;
  isDM: boolean;
  post: ReturnType<typeof vi.fn>;
}
interface FakeMessage {
  id: string;
  text: string;
  author: { isMe: boolean; userId: string; fullName: string };
}
type Handler = (thread: FakeThread, message: FakeMessage) => Promise<void>;
interface ThreadIds {
  encodeThreadId: (data: {
    fromNumber: string;
    contactNumber?: string;
    groupId?: string;
  }) => string;
}
const seen: { dm?: Handler; mention?: Handler; adapter?: ThreadIds } = {};

vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ after: () => undefined }));
vi.mock("@chat-adapter/state-memory", () => ({
  createMemoryState: () => ({}),
}));
vi.mock("chat", async (original) => ({
  ...(await original<typeof import("chat")>()),
  Chat: class {
    webhooks = { sendblue: () => Promise.resolve(new Response("ok")) };
    constructor(config: { adapters: { sendblue: ThreadIds } }) {
      seen.adapter = config.adapters.sendblue;
    }
    onNewMention(h: Handler) {
      seen.mention = h;
    }
    onDirectMessage(h: Handler) {
      seen.dm = h;
    }
  },
}));
const handleChannelMessage = vi.fn(
  (_params: { isGroup?: boolean }, _messageId?: string) =>
    Promise.resolve({ replyText: "The answer" }),
);
vi.mock("@acme/mod-chat/server", () => ({
  handleChannelMessage,
  loadChatSettings: vi.fn(),
  transcribeAudio: vi.fn(),
}));
vi.mock("@acme/mod-kit/payload", () => ({
  getAdapterSettings: () =>
    Promise.resolve({ enabled: true, dailyOutboundQuota: 100 }),
}));
vi.mock("../src/payload/settings", () => ({ settings: {} }));

const FROM = "+15550000000";
process.env.SENDBLUE_API_KEY = "key";
process.env.SENDBLUE_API_SECRET = "secret";
process.env.SENDBLUE_FROM_NUMBER = FROM;

const { publicRoutes } = await import("../src/server/index");

const message: FakeMessage = {
  id: "handle-1",
  text: "what changed?",
  author: { isMe: false, userId: "+15551112222", fullName: "Ada" },
};

/** Build the bot the way the first webhook call does. */
async function startBot() {
  const route = publicRoutes["POST /webhook"];
  if (!route) throw new Error("no webhook route");
  await route(new Request("https://app.test/webhook", { method: "POST" }), {
    getPayload: () => Promise.resolve({}),
  } as unknown as ModPublicRouteContext);
  if (!seen.dm || !seen.adapter) throw new Error("the bot was not built");
  return { deliver: seen.dm, adapter: seen.adapter };
}

// The SDK sets `isDM` from the adapter's `isDM()`, which Sendblue's adapter
// doesn't have, so every thread arrives with `isDM: false`.
const thread = (id: string): FakeThread => ({
  id,
  isDM: false,
  post: vi.fn(() => Promise.resolve()),
});

describe("the Sendblue webhook's messages", () => {
  beforeEach(() => handleChannelMessage.mockClear());

  it("passes a 1:1 text as not a group, so AI Chat can offer tools", async () => {
    const { deliver, adapter } = await startBot();
    const t = thread(
      adapter.encodeThreadId({
        fromNumber: FROM,
        contactNumber: "+15551112222",
      }),
    );
    await deliver(t, message);

    expect(handleChannelMessage).toHaveBeenCalledTimes(1);
    expect(handleChannelMessage.mock.calls[0]?.[0]).toMatchObject({
      channel: "sms-sendblue",
      contactKey: "+15551112222",
      isGroup: false,
    });
    expect(t.post).toHaveBeenCalledWith("The answer");
  });

  it("passes a group iMessage as a group", async () => {
    const { deliver, adapter } = await startBot();
    await deliver(
      thread(adapter.encodeThreadId({ fromNumber: FROM, groupId: "group-1" })),
      message,
    );

    expect(handleChannelMessage.mock.calls[0]?.[0]).toMatchObject({
      isGroup: true,
    });
  });
});
