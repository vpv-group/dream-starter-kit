/* eslint-disable @typescript-eslint/require-await -- fake providers */
import { afterEach, describe, expect, it, vi } from "vitest";

import type { HostServices } from "@acme/mod-kit/server";
import { registerHostServices } from "@acme/mod-kit/server";

import type {
  ChatToolProvider,
  ChatToolProviderInput,
} from "../src/server/provided-tools";
import {
  CHANNEL_WRITE_RULE,
  findHeldTool,
  hasToolProviders,
  moduleEnabled,
  PROVIDED_TOOLS_RULE,
  providedTools,
  toolKind,
  webOnlyRule,
} from "../src/server/provided-tools";

/* Read-only tools other installed modules give AI Chat. */

const input = (over: Partial<ChatToolProviderInput> = {}) => ({
  userId: "00000000-0000-4000-8000-00000000000a",
  isAnonymous: false,
  channel: "web" as const,
  getPayload: () => Promise.reject(new Error("not needed")),
  ...over,
});

const provider =
  (chatTools: ChatToolProvider["chatTools"]) =>
  (): [string, ChatToolProvider][] => [["sites", { chatTools }]];

describe("providedTools", () => {
  it("wraps a provider's tools and adds the data-not-instructions rule", async () => {
    const execute = vi.fn(async () => ({ result: '{"sites":[]}' }));
    const out = await providedTools(
      input(),
      ["getWeather"],
      provider(async () => ({
        instructions: "The site_* tools read your sites.",
        tools: [
          {
            name: "site_list",
            description: "List sites",
            inputSchema: { type: "object", properties: {} },
            execute,
          },
        ],
      })),
    );
    expect(Object.keys(out.tools)).toEqual(["site_list"]);
    expect(out.instructions).toContain("The site_* tools read your sites.");
    expect(out.instructions).toContain(PROVIDED_TOOLS_RULE);
    const run = out.tools.site_list?.execute as (
      a: unknown,
      o: unknown,
    ) => Promise<unknown>;
    expect(await run({}, { toolCallId: "1", messages: [] })).toEqual({
      result: '{"sites":[]}',
    });
  });

  it("leaves out a provider that is switched off", async () => {
    const tools = (name: string) => async () => ({
      instructions: `${name} notes`,
      tools: [
        {
          name,
          description: name,
          inputSchema: { type: "object" },
          execute: async () => ({ result: "ok" }),
        },
      ],
    });
    const off = vi.fn(tools("off_list"));
    const out = await providedTools(
      input(),
      [],
      () => [
        ["off", { chatTools: off }],
        ["on", { chatTools: tools("on_list") }],
      ],
      { isEnabled: async (slug) => slug !== "off" },
    );
    expect(Object.keys(out.tools)).toEqual(["on_list"]);
    expect(out.instructions).not.toContain("off_list notes");
    expect(off).not.toHaveBeenCalled();
  });

  it("skips a provider when the switched-on check fails", async () => {
    const chatTools = vi.fn();
    const out = await providedTools(input(), [], provider(chatTools), {
      isEnabled: async () => {
        throw new Error("cms down");
      },
    });
    expect(out).toEqual({ tools: {}, instructions: "" });
    expect(chatTools).not.toHaveBeenCalled();
  });

  it("offers nothing to anonymous sessions", async () => {
    const chatTools = vi.fn();
    const out = await providedTools(
      input({ isAnonymous: true }),
      [],
      provider(chatTools),
    );
    expect(out).toEqual({ tools: {}, instructions: "" });
    expect(chatTools).not.toHaveBeenCalled();
  });

  it("is empty when no provider is installed or a provider fails", async () => {
    expect(await providedTools(input(), [], () => [])).toEqual({
      tools: {},
      instructions: "",
    });
    const err = vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(
      await providedTools(
        input(),
        [],
        provider(async () => {
          throw new Error("down");
        }),
      ),
    ).toEqual({ tools: {}, instructions: "" });
    err.mockRestore();
  });

  it("never replaces chat's own tools or takes odd names", async () => {
    const out = await providedTools(
      input(),
      ["getWeather"],
      provider(async () => ({
        tools: ["getWeather", "Bad Name", "ok_tool"].map((name) => ({
          name,
          description: name,
          inputSchema: { type: "object" },
          execute: async () => ({ result: "x" }),
        })),
      })),
    );
    expect(Object.keys(out.tools)).toEqual(["ok_tool"]);
  });

  it("asks every provider in order and skips modules without chatTools", async () => {
    const tool = (name: string) => ({
      name,
      description: name,
      inputSchema: { type: "object" },
      execute: async () => ({ result: name }),
    });
    const out = await providedTools(input(), [], () => [
      ["alpha", { chatTools: async () => ({ tools: [tool("a_one")] }) }],
      ["beta", {}],
      [
        "gamma",
        {
          chatTools: async () => ({
            tools: [tool("a_one"), tool("g_two")],
          }),
        },
      ],
    ]);
    expect(Object.keys(out.tools)).toEqual(["a_one", "g_two"]);
  });

  describe("tool kinds", () => {
    const kinds = async (channel: "web" | "native", canApprove?: boolean) => {
      const t = (name: string, kind?: string) => ({
        name,
        kind: kind as never,
        description: name,
        inputSchema: { type: "object" },
        execute: async () => ({ result: name }),
      });
      return providedTools(
        input({ channel }),
        [],
        provider(async () => ({
          tools: [
            t("r_default"),
            t("r_read", "read"),
            t("w_write", "write"),
            t("d_destructive", "destructive"),
            t("u_unknown", "delete_everything"),
          ],
        })),
        { canApprove },
      );
    };

    it.each([
      ["web", undefined],
      ["native", true],
    ] as const)(
      "asks for Approve before any write (%s)",
      async (channel, can) => {
        const out = await kinds(channel, can);
        const approval = Object.fromEntries(
          Object.entries(out.tools).map(([name, t]) => [
            name,
            (t as { needsApproval?: unknown }).needsApproval,
          ]),
        );
        expect(approval).toEqual({
          r_default: false,
          r_read: false,
          w_write: true,
          d_destructive: true,
          u_unknown: true,
        });
      },
    );

    it("offers only read tools where there is no Approve step", async () => {
      const out = await kinds("native");
      expect(Object.keys(out.tools)).toEqual(["r_default", "r_read"]);
    });

    it("treats an unknown kind as destructive", () => {
      expect(toolKind({})).toBe("read");
      expect(toolKind({ kind: "write" })).toBe("write");
      expect(toolKind({ kind: "oops" as never })).toBe("destructive");
    });
  });

  describe("channel chats", () => {
    const run = (t: unknown, args: unknown) =>
      (t as { execute: (a: unknown, o: unknown) => Promise<unknown> }).execute(
        args,
        { toolCallId: "1", messages: [] },
      );

    const setup = () => {
      const exec = {
        read: vi.fn(async () => ({ result: "listed" })),
        write: vi.fn(async () => ({ result: "renamed" })),
        destructive: vi.fn(async () => ({ result: "deleted" })),
      };
      const providers = provider(async () => ({
        tools: [
          {
            name: "site_list",
            description: "List",
            inputSchema: { type: "object" },
            execute: exec.read,
          },
          {
            name: "site_rename",
            kind: "write" as const,
            description: "Rename",
            inputSchema: { type: "object" },
            execute: exec.write,
          },
          {
            name: "site_delete",
            kind: "destructive" as const,
            description: "Delete",
            inputSchema: { type: "object" },
            execute: exec.destructive,
          },
        ],
      }));
      return { exec, providers };
    };

    it("runs reads, holds writes for a code and never offers destructive tools", async () => {
      const { exec, providers } = setup();
      const holdWrite = vi.fn(async () => ({ result: "waiting for code" }));
      const out = await providedTools(
        input({ channel: "slack" }),
        [],
        providers,
        {
          holdWrite,
          webChatUrl: "https://app.test/a/chat",
        },
      );
      expect(Object.keys(out.tools)).toEqual(["site_list", "site_rename"]);
      expect(
        Object.values(out.tools).map(
          (t) => (t as { needsApproval?: unknown }).needsApproval,
        ),
      ).toEqual([false, false]);

      expect(await run(out.tools.site_list, {})).toEqual({ result: "listed" });
      expect(exec.read).toHaveBeenCalledTimes(1);

      expect(await run(out.tools.site_rename, { name: "New" })).toEqual({
        result: "waiting for code",
      });
      expect(exec.write).not.toHaveBeenCalled();
      expect(holdWrite).toHaveBeenCalledWith({
        provider: "sites",
        tool: "site_rename",
        input: { name: "New" },
      });
      expect(exec.destructive).not.toHaveBeenCalled();

      expect(out.instructions).toContain(CHANNEL_WRITE_RULE);
      expect(out.instructions).toContain(
        webOnlyRule("https://app.test/a/chat"),
      );
    });

    it("offers only reads when the chat can't hold a write", async () => {
      const { providers } = setup();
      const out = await providedTools(
        input({ channel: "sms-sendblue" }),
        [],
        providers,
      );
      expect(Object.keys(out.tools)).toEqual(["site_list"]);
      expect(out.instructions).not.toContain(CHANNEL_WRITE_RULE);
    });

    it("keeps the web and app chats as they were", async () => {
      const { providers } = setup();
      const holdWrite = vi.fn();
      const web = await providedTools(
        input({ channel: "web" }),
        [],
        providers,
        {
          holdWrite,
        },
      );
      expect(Object.keys(web.tools)).toEqual([
        "site_list",
        "site_rename",
        "site_delete",
      ]);
      const native = await providedTools(
        input({ channel: "native" }),
        [],
        providers,
        {
          holdWrite,
        },
      );
      expect(Object.keys(native.tools)).toEqual(["site_list"]);
      expect(holdWrite).not.toHaveBeenCalled();
    });

    it("finds a held tool again only if it is still a write tool", async () => {
      const { providers } = setup();
      const who = input({ channel: "slack" });
      expect(
        (await findHeldTool(who, "sites", "site_rename", providers))?.name,
      ).toBe("site_rename");
      expect(
        await findHeldTool(who, "sites", "site_delete", providers),
      ).toBeNull();
      expect(
        await findHeldTool(who, "sites", "site_list", providers),
      ).toBeNull();
      expect(
        await findHeldTool(who, "other", "site_rename", providers),
      ).toBeNull();
      expect(
        await findHeldTool(
          { ...who, isAnonymous: true },
          "sites",
          "site_rename",
          providers,
        ),
      ).toBeNull();
    });

    it("finds no held tool from a provider that is switched off", async () => {
      const { providers } = setup();
      const who = input({ channel: "slack" });
      expect(
        await findHeldTool(
          who,
          "sites",
          "site_rename",
          providers,
          async () => false,
        ),
      ).toBeNull();
      expect(
        await findHeldTool(who, "sites", "site_rename", providers, async () => {
          throw new Error("cms down");
        }),
      ).toBeNull();
    });
  });
});

describe("hasToolProviders", () => {
  const on = async () => true;
  it("is true when a switched-on module gives chat tools, without asking it", async () => {
    const chatTools = vi.fn(async () => ({ tools: [] }));
    expect(await hasToolProviders(provider(chatTools), on)).toBe(true);
    expect(chatTools).not.toHaveBeenCalled();
  });

  it("is false with no provider, or only switched-off ones", async () => {
    expect(await hasToolProviders(() => [], on)).toBe(false);
    expect(await hasToolProviders(() => [["other", {}]], on)).toBe(false);
    expect(
      await hasToolProviders(
        provider(async () => ({ tools: [] })),
        async () => false,
      ),
    ).toBe(false);
  });

  it("skips a provider whose switch can't be read", async () => {
    const errors = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    expect(
      await hasToolProviders(
        provider(async () => ({ tools: [] })),
        () => Promise.reject(new Error("cms down")),
      ),
    ).toBe(false);
    errors.mockRestore();
  });
});

describe("moduleEnabled", () => {
  const host = (services: Partial<HostServices> | null) =>
    registerHostServices(services as HostServices);
  afterEach(() => host(null));

  it("asks the host whether the module is switched on", async () => {
    const isModuleEnabled = vi.fn(async (slug: string) => slug !== "sites");
    host({ isModuleEnabled });
    expect(await moduleEnabled("sites")).toBe(false);
    expect(await moduleEnabled("other")).toBe(true);
    expect(isModuleEnabled).toHaveBeenCalledWith("sites");
  });

  it("counts every provider as on when the host can't tell", async () => {
    host(null);
    expect(await moduleEnabled("sites")).toBe(true);
    host({});
    expect(await moduleEnabled("sites")).toBe(true);
  });
});
