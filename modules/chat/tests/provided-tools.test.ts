/* eslint-disable @typescript-eslint/require-await -- fake providers */
import { describe, expect, it, vi } from "vitest";

import type {
  ChatToolProvider,
  ChatToolProviderInput,
} from "../src/server/provided-tools";
import {
  PROVIDED_TOOLS_RULE,
  providedTools,
  toolKind,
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
    const kinds = async (channel: "web" | "native") => {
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
      );
    };

    it("asks for the person's Approve before any write on the web", async () => {
      const out = await kinds("web");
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
    });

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
});
