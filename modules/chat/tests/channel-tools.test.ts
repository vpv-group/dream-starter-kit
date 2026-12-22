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
const {
  createLinkCode,
  TOO_MANY_WRONG_CODES_REPLY,
  WRONG_CODE_LIMIT,
  WRONG_CODE_REPLY,
} = await import("../src/server/channel-codes");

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

/** `n` different 6-digit codes, none of them `real`. */
const wrongCodes = (real: string, n: number) =>
  Array.from({ length: n + 1 }, (_, i) => String(100000 + i))
    .filter((c) => c !== real)
    .slice(0, n);

/** Have the model call the held write tool on the next reply. */
function modelCallsRename() {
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
}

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

    // The same code again matches nothing, and still isn't chat.
    expect(await msg(code)).toEqual({
      replyText: WRONG_CODE_REPLY,
      reason: "wrong-code",
    });
    expect(generate).not.toHaveBeenCalled();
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

    // A wrong code runs nothing and isn't answered by the model.
    const wrong = code === "000000" ? "000001" : "000000";
    expect((await msg(wrong)).reason).toBe("wrong-code");
    expect(writeExec).not.toHaveBeenCalled();
    expect(generate).toHaveBeenCalledTimes(1);

    const done = await msg(code ?? "");
    expect(done.reason).toBe("confirmed");
    expect(done.replyText).toBe("Done. Renamed to New.");
    expect(writeExec).toHaveBeenCalledWith({ name: "New" });

    // Single use.
    expect((await msg(code ?? "")).reason).toBe("wrong-code");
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

    expect((await msg(code, { isGroup: true })).reason).toBe("wrong-code");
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

describe("codes that match nothing", () => {
  it("get a fixed reply and never reach the model or the thread", async () => {
    const wrong = { replyText: WRONG_CODE_REPLY, reason: "wrong-code" };
    expect(await msg("482913")).toEqual(wrong);
    expect(await msg("@assistant 482913")).toEqual(wrong);
    expect(await msg("482913", { isGroup: true })).toEqual(wrong);
    expect(await msg("<@U0123ABC> 482913", { isGroup: true })).toEqual(wrong);
    expect(generate).not.toHaveBeenCalled();
    expect(db.rows("mod_chat_messages")).toEqual([]);

    // The next ordinary message is answered without the code in its history.
    await msg("hello");
    const call = generate.mock.lastCall?.[0] as { messages: unknown[] };
    expect(JSON.stringify(call.messages)).not.toContain("482913");
    expect(JSON.stringify(db.rows("mod_chat_messages"))).not.toContain(
      "482913",
    );
  });

  it("a link code with a mention in front still links", async () => {
    const { code } = await createLinkCode(db.client as never, {
      channel: "sms-sendblue",
      contactKey: CONTACT,
      userId: USER,
    });
    const r = await msg(`@assistant ${code}`, { isGroup: true });
    expect(r.reason).toBe("linked");
    expect(JSON.stringify(db.rows("mod_chat_messages"))).not.toContain(code);
  });

  it("a few wrong codes leave the waiting code working", async () => {
    const { code } = await createLinkCode(db.client as never, {
      channel: "sms-sendblue",
      contactKey: CONTACT,
      userId: USER,
    });
    for (const wrong of wrongCodes(code, WRONG_CODE_LIMIT - 1)) {
      expect((await msg(wrong)).replyText).toBe(WRONG_CODE_REPLY);
    }
    expect((await msg(code)).reason).toBe("linked");
  });

  it("too many wrong codes cancel the link code that was waiting", async () => {
    const { code } = await createLinkCode(db.client as never, {
      channel: "sms-sendblue",
      contactKey: CONTACT,
      userId: USER,
    });
    const wrong = wrongCodes(code, WRONG_CODE_LIMIT);
    for (const w of wrong.slice(0, -1)) {
      expect((await msg(w)).replyText).toBe(WRONG_CODE_REPLY);
    }
    expect(await msg(wrong.at(-1) ?? "")).toEqual({
      replyText: TOO_MANY_WRONG_CODES_REPLY,
      reason: "wrong-code",
    });

    expect((await msg(code)).reason).toBe("wrong-code");
    expect(db.rows("mod_chat_channel_contacts")[0]?.verified_at).toBeNull();
    expect(generate).not.toHaveBeenCalled();
  });

  it("too many wrong codes cancel the held write that was waiting", async () => {
    await verifiedContact();
    modelCallsRename();
    const proposed = await msg("rename");
    const code = /Reply (\d{6})/.exec(proposed.replyText ?? "")?.[1] ?? "";
    expect(code).not.toBe("");

    const wrong = wrongCodes(code, WRONG_CODE_LIMIT);
    for (const w of wrong) await msg(w);

    const done = await msg(code);
    expect(done.reason).toBe("wrong-code");
    expect(writeExec).not.toHaveBeenCalled();
    expect(generate).toHaveBeenCalledTimes(1);
  });
});

describe("verify hint", () => {
  const hintIn = (r: { replyText: string | null }) =>
    (r.replyText ?? "").includes("get a link code for this chat");

  it("tells an unlinked 1:1 contact how to link, once per thread per day", async () => {
    const first = await msg("rename my site");
    expect(first.replyText).toContain("Hi.");
    expect(hintIn(first)).toBe(true);
    expect(first.replyText).toContain("within 10 minutes");
    // Stored with the reply, so the thread shows what was said.
    const stored = db.rows("mod_chat_messages") as { content: string }[];
    expect(stored.at(-1)?.content).toContain("get a link code");

    expect(hintIn(await msg("rename my site"))).toBe(false);
    expect(hintIn(await msg("and now?"))).toBe(false);
  });

  it("tells an unverified (linked without a code) contact too", async () => {
    await linkChannelContact("sms-sendblue", CONTACT, USER);
    expect(hintIn(await msg("rename my site"))).toBe(true);
  });

  it("comes back the next day", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(new Date("2026-03-01T12:00:00Z"));
      expect(hintIn(await msg("hello"))).toBe(true);
      expect(hintIn(await msg("hello"))).toBe(false);
      vi.setSystemTime(new Date("2026-03-02T12:00:00Z"));
      expect(hintIn(await msg("hello"))).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it("is counted per thread", async () => {
    expect(hintIn(await msg("hello"))).toBe(true);
    const other = await handleChannelMessage({
      channel: "sms-sendblue",
      threadKey: "thread-2",
      contactKey: CONTACT,
      text: "hello",
      isGroup: false,
    });
    expect(hintIn(other)).toBe(true);
  });

  it("is never sent in a group thread", async () => {
    expect(hintIn(await msg("hello", { isGroup: true }))).toBe(false);
    expect(hintIn(await msg("hello", { isGroup: undefined }))).toBe(false);
  });

  it("is not sent to a verified contact", async () => {
    await verifiedContact();
    expect(hintIn(await msg("hello"))).toBe(false);
  });

  it("is not sent when no module gives chat tools", async () => {
    providers = [];
    expect(hintIn(await msg("hello"))).toBe(false);
    installProvider();
    switchedOff.add("sites");
    expect(hintIn(await msg("hello"))).toBe(false);
    // Not used up by the quiet replies: it goes out once a provider is on.
    switchedOff.clear();
    expect(hintIn(await msg("hello"))).toBe(true);
  });

  it("is not sent with a code reply", async () => {
    const r = await msg("123456");
    expect(r.reason).toBe("wrong-code");
    expect(hintIn(r)).toBe(false);
  });
});
