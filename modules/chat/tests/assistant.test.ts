import { describe, expect, it, vi } from "vitest";

import type { ModHostMcpSession } from "@acme/mod-kit/server";

import { groupThreads, relativeTime } from "../src/admin/assistant/format";
import {
  isHighRisk,
  recordHref,
  toolLabel,
} from "../src/admin/assistant/tool-labels";
import { assistantInstructions } from "../src/server/assistant-prompt";
import {
  assistantTools,
  clip,
  TOOL_OUTPUT_LIMIT,
} from "../src/server/assistant-tools";

function session(
  call: ModHostMcpSession["call"],
): ModHostMcpSession & { calls: ReturnType<typeof vi.fn> } {
  const fn = vi.fn(call);
  return {
    calls: fn,
    instructions: "Use list_collections first.",
    tools: [
      {
        name: "search_content",
        description: "Search",
        inputSchema: { type: "object", properties: {} },
        readOnly: true,
      },
      {
        name: "create_content",
        description: "Create",
        inputSchema: { type: "object", properties: {} },
        readOnly: false,
      },
    ],
    call: fn,
    close: () => Promise.resolve(),
  };
}

const opts = { toolCallId: "1", messages: [] } as never;

describe("assistantTools", () => {
  it("asks for approval on writes only", () => {
    const tools = assistantTools(
      session(() => Promise.resolve({ text: "ok", isError: false })),
    );
    expect(tools.search_content?.needsApproval).toBe(false);
    expect(tools.create_content?.needsApproval).toBe(true);
  });

  it("runs the call in the session and returns its text", async () => {
    const s = session(() =>
      Promise.resolve({ text: "found 3", isError: false }),
    );
    const tools = assistantTools(s);
    const out: unknown = await tools.search_content?.execute?.(
      { collection: "posts" },
      opts,
    );
    expect(out).toEqual({ result: "found 3" });
    expect(s.calls).toHaveBeenCalledWith("search_content", {
      collection: "posts",
    });
  });

  it("turns a tool error into an error the model sees", async () => {
    const tools = assistantTools(
      session(() => Promise.resolve({ text: "Forbidden", isError: true })),
    );
    await expect(tools.create_content?.execute?.({}, opts)).resolves.toEqual({
      error: "Forbidden",
    });
  });

  it("cuts long output", () => {
    const long = "x".repeat(TOOL_OUTPUT_LIMIT + 50);
    expect(clip(long)).toContain("(cut: 50 more characters)");
    expect(clip("short")).toBe("short");
  });
});

describe("assistantInstructions", () => {
  it("names the site, the role, the confirm rule and the tools' notes", () => {
    const text = assistantInstructions({
      appName: "Acme",
      roles: ["editor"],
      mcpInstructions: "Use list_collections first.",
      today: "2026-11-29",
    });
    expect(text).toContain("the admin of Acme");
    expect(text).toContain("an editor");
    expect(text).toContain("Confirm");
    expect(text).toContain("Use list_collections first.");
  });
});

describe("tool labels", () => {
  it("says what a call does in plain words", () => {
    expect(
      toolLabel("search_content", { collection: "posts", query: "ai" }),
    ).toBe('Search Posts for "ai"');
    expect(
      toolLabel("create_content", {
        collection: "community-posts",
        data: { title: "Hi" },
      }),
    ).toBe("Create in Community Posts: Hi");
    expect(toolLabel("billing_list_plans", {})).toBe("Billing list plans");
  });

  it("labels the Dream updates tool", () => {
    expect(toolLabel("kit_updates", {})).toBe("Check Dream updates");
    expect(toolLabel("kit_updates", { since: "installed" })).toBe(
      "Check Dream updates since your version",
    );
    expect(toolLabel("kit_updates", { since: "2.15" })).toBe(
      "Check Dream updates since 2.15",
    );
    expect(toolLabel("kit_updates", { query: "billing" })).toBe(
      'Search Dream updates for "billing"',
    );
    expect(isHighRisk("kit_updates")).toBe(false);
  });

  it("asks again for deletes and pushes", () => {
    expect(isHighRisk("delete_content")).toBe(true);
    expect(isHighRisk("billing_delete_plan")).toBe(true);
    expect(isHighRisk("notify_schedule")).toBe(true);
    expect(isHighRisk("update_content")).toBe(false);
  });

  it("links a write to its record", () => {
    expect(
      recordHref("update_content", { collection: "posts", id: 7 }, null),
    ).toBe("/admin/collections/posts/7");
    expect(
      recordHref(
        "create_content",
        { collection: "posts" },
        { result: '{"id": 12, "title": "x"}' },
      ),
    ).toBe("/admin/collections/posts/12");
    expect(
      recordHref("delete_content", { collection: "posts", id: 1 }, null),
    ).toBeNull();
  });
});

describe("conversations list", () => {
  const now = new Date("2026-11-29T15:00:00");
  it("groups threads by day", () => {
    const groups = groupThreads(
      [
        { id: "a", title: "A", createdAt: "2026-11-29T09:00:00" },
        { id: "b", title: "B", createdAt: "2026-11-28T09:00:00" },
        { id: "c", title: "C", createdAt: "2026-11-01T09:00:00" },
      ],
      now,
    );
    expect(groups.map((g) => g.label)).toEqual([
      "Today",
      "Yesterday",
      "Previous 30 Days",
    ]);
  });

  it("shows short relative times", () => {
    const t = now.getTime();
    expect(relativeTime(new Date(t - 30_000).toISOString(), t)).toBe("now");
    expect(relativeTime(new Date(t - 5 * 60_000).toISOString(), t)).toBe("5m");
    expect(relativeTime(new Date(t - 2 * 3_600_000).toISOString(), t)).toBe(
      "2h",
    );
  });
});
