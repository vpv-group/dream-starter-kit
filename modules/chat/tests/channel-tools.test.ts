/* eslint-disable @typescript-eslint/require-await -- fake providers */
import type * as Ai from "ai";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { ChatToolProvider } from "../src/server/provided-tools";
import { fakeDb } from "./fake-db";

/* Provided tools in channel chats: who gets them, and reply codes. */

const db = fakeDb();
let providers: [string, ChatToolProvider][] = [];
/** Modules switched off in /admin → Modules. */
const switchedOff = new Set<string>();
const generate = vi.fn();

vi.mock("server-only", () => ({}));
vi.mock("@payload-config", () => ({ default: {} }));
vi.mock("payload", () => ({ getPayload: async () => ({}) }));
vi.mock("@supabase/supabase-js", () => ({ createClient: () => db.client }));
vi.mock("@acme/mod-kit/server", () => ({
  listModServices: () => providers,
  getHostServices: () => ({
    isModuleEnabled: async (slug: string) => !switchedOff.has(slug),
  }),
}));
vi.mock("ai", async (importOriginal) => ({
  ...(await importOriginal<typeof Ai>()),
  generateText: (...args: unknown[]) => generate(...args) as unknown,
}));
vi.mock("../src/vendor/lib/ai/providers", () => ({
  getLanguageModel: () => "model",
}));
vi.mock("../src/server/settings", () => ({
  loadChatSettings: async () => ({
    paywall: {},
    maxHistoryMessages: 20,
    skillsFeatureEnabled: false,
    stickinessTurns: 0,
    defaultModel: "m",
  }),
  gatewayPrivacyOptions: () => ({}),
}));
vi.mock("../src/server/paywall", () => ({
  channelPaywallReply: async () => ({ replyText: null }),
}));
vi.mock("../src/server/knowledge", () => ({
  retrieveKnowledge: async () => ({ block: "" }),
}));
vi.mock("../src/server/prompt", () => ({
  composeSystemPrompt: async () => ({ instructions: "sys", skillSlug: null }),
}));

const { handleChannelMessage, linkChannelContact } =
  await import("../src/server/channel");
const { createLinkCode } = await import("../src/server/channel-codes");

const USER = "00000000-0000-4000-8000-00000000000a";
const CONTACT = "+15550001";

const writeExec = vi.fn(async () => ({ result: "Renamed to New." }));
const readExec = vi.fn(async () => ({ result: "[]" }));
const deleteExec = vi.fn(async () => ({ result: "gone" }));

function installProvider() {
  providers = [
    [
      "sites",
      {
        chatTools: async () => ({
          tools: [
            {
              name: "site_list",
              description: "List",
              inputSchema: { type: "object" },
              execute: readExec,
            },
            {
              name: "site_rename",
              kind: "write",
              description: "Rename",
              inputSchema: { type: "object" },
              execute: writeExec,
            },
            {
              name: "site_delete",
              kind: "destructive",
              description: "Delete",
              inputSchema: { type: "object" },
              execute: deleteExec,
            },
          ],
        }),
      },
    ],
  ];
}

const msg = (text: string, over: { isGroup?: boolean } = {}) =>
  handleChannelMessage({
    channel: "sms-sendblue",
    threadKey: "thread-1",
    contactKey: CONTACT,
    text,
    isGroup: false,
    ...over,
  });

/** The tools the model was given on the last call. */
const offered = () =>
  Object.keys(
    (generate.mock.lastCall?.[0] as { tools?: object } | undefined)?.tools ??
      {},
  );

async function verifiedContact() {
  const { code } = await createLinkCode(db.client as never, {
    channel: "sms-sendblue",
    contactKey: CONTACT,
    userId: USER,
  });
  const r = await msg(code);
  expect(r.reason).toBe("linked");
}

beforeEach(() => {
  db.reset();
  generate.mockReset();
  generate.mockResolvedValue({ text: "Hi.", totalUsage: {} });
  writeExec.mockClear();
  readExec.mockClear();
  deleteExec.mockClear();
  switchedOff.clear();
  installProvider();
});

const threadOwner = () =>
  (db.rows("mod_chat_threads") as { user_id: string | null }[])[0]?.user_id;

describe("channel links", () => {
  it("an unverified link moves no chats into the account", async () => {
    await msg("hello");
    await linkChannelContact("sms-sendblue", CONTACT, USER);
    expect(threadOwner()).toBeNull();

    // Nor does the next message adopt the thread for that account.
    await msg("hello again");
    expect(threadOwner()).toBeNull();
  });

  it("verifying with a code brings the contact's chats into the account", async () => {
    await msg("hello");
    expect(threadOwner()).toBeNull();
    await verifiedContact();
    expect(threadOwner()).toBe(USER);
  });
});

describe("channel tools", () => {
  it("gives an unlinked or unverified contact no tools", async () => {
    await msg("hello");
    expect(offered()).toEqual([]);

    await linkChannelContact("sms-sendblue", CONTACT, USER);
    await msg("hello again");
    expect(offered()).toEqual([]);
  });

  it("links and verifies a contact that sends its link code, and stores no code", async () => {
    const { code } = await createLinkCode(db.client as never, {
      channel: "sms-sendblue",
      contactKey: CONTACT,
      userId: USER,
    });
    const r = await msg(code);
    expect(r.reason).toBe("linked");
    expect(generate).not.toHaveBeenCalled();
    const contact = db.rows("mod_chat_channel_contacts")[0];
    expect(contact).toMatchObject({ user_id: USER, verified_by: "code" });
    expect(contact?.verified_at).toBeTruthy();
    expect(JSON.stringify(db.rows("mod_chat_messages"))).not.toContain(code);

    // The same code again is ordinary chat.
    expect((await msg(code)).reason).toBeUndefined();
    expect(generate).toHaveBeenCalledTimes(1);
  });

  it("gives a verified 1:1 contact reads and held writes, never deletes", async () => {
    await verifiedContact();
    await msg("rename my site");
    expect(offered()).toEqual(["site_list", "site_rename"]);
    const call = generate.mock.lastCall?.[0] as {
      instructions: string;
      stopWhen?: unknown;
    };
    expect(call.stopWhen).toBeDefined();
    expect(call.instructions).toContain("web chat");
  });

  it("gives a verified contact no tools in a group thread", async () => {
    await verifiedContact();
    await msg("rename my site", { isGroup: true });
    expect(offered()).toEqual([]);
    await msg("rename my site", { isGroup: undefined });
    expect(offered()).toEqual([]);
  });

  it("runs a held write only after the reply code, once", async () => {
    await verifiedContact();
    generate.mockImplementationOnce(
      async (opts: {
        tools: Record<
          string,
          { execute: (a: unknown, o: unknown) => Promise<unknown> }
        >;
      }) => {
        await opts.tools.site_rename?.execute(
          { name: "New" },
          { toolCallId: "1", messages: [] },
        );
        return { text: "I'll rename it once you confirm.", totalUsage: {} };
      },
    );
    const proposed = await msg("rename my site to New");
    expect(writeExec).not.toHaveBeenCalled();
    const code = /Reply (\d{6}) to confirm: site_rename/.exec(
      proposed.replyText ?? "",
    )?.[1];
    expect(code).toBeDefined();
    expect(JSON.stringify(db.rows("mod_chat_messages"))).not.toContain(code);
    expect(
      JSON.stringify(db.rows("mod_chat_pending_tool_calls")),
    ).not.toContain(`"${code}"`);

    // A wrong code is just chat.
    const wrong = code === "000000" ? "000001" : "000000";
    expect((await msg(wrong)).reason).toBeUndefined();
    expect(writeExec).not.toHaveBeenCalled();

    const done = await msg(code ?? "");
    expect(done.reason).toBe("confirmed");
    expect(done.replyText).toBe("Done. Renamed to New.");
    expect(writeExec).toHaveBeenCalledWith({ name: "New" });

    // Single use.
    expect((await msg(code ?? "")).reason).toBeUndefined();
    expect(writeExec).toHaveBeenCalledTimes(1);
  });

  it("doesn't confirm from a group thread or after the contact changed owner", async () => {
    await verifiedContact();
    generate.mockImplementationOnce(
      async (opts: {
        tools: Record<
          string,
          { execute: (a: unknown, o: unknown) => Promise<unknown> }
        >;
      }) => {
        await opts.tools.site_rename?.execute(
          { name: "New" },
          { toolCallId: "1", messages: [] },
        );
        return { text: "Confirm?", totalUsage: {} };
      },
    );
    const proposed = await msg("rename");
    const code = /Reply (\d{6})/.exec(proposed.replyText ?? "")?.[1] ?? "";

    expect((await msg(code, { isGroup: true })).reason).toBeUndefined();
    expect(JSON.stringify(db.rows("mod_chat_messages"))).not.toContain(code);

    // Relinking to someone else (unverified) is refused while verified.
    expect(
      await linkChannelContact("sms-sendblue", CONTACT, "someone-else"),
    ).toEqual({ linked: false });
    expect((await msg(code)).reason).toBe("confirmed");
  });

  it("gives no tools from a provider that is switched off", async () => {
    await verifiedContact();
    switchedOff.add("sites");
    await msg("rename my site");
    expect(offered()).toEqual([]);
  });

  it("doesn't run a held write once its provider is switched off", async () => {
    await verifiedContact();
    generate.mockImplementationOnce(
      async (opts: {
        tools: Record<
          string,
          { execute: (a: unknown, o: unknown) => Promise<unknown> }
        >;
      }) => {
        await opts.tools.site_rename?.execute(
          { name: "New" },
          { toolCallId: "1", messages: [] },
        );
        return { text: "Confirm?", totalUsage: {} };
      },
    );
    const proposed = await msg("rename");
    const code = /Reply (\d{6})/.exec(proposed.replyText ?? "")?.[1] ?? "";

    switchedOff.add("sites");
    const done = await msg(code);
    expect(done.reason).toBe("confirmed");
    expect(done.replyText).toBe(
      "That action isn't available anymore, so nothing was changed.",
    );
    expect(writeExec).not.toHaveBeenCalled();
  });
});
