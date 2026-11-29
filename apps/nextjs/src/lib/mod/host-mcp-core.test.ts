import { describe, expect, it, vi } from "vitest";

import type { ModHostMcpSession } from "@acme/mod-kit/server";

import { withAudit } from "./host-mcp-core";

function session(
  call: ModHostMcpSession["call"] = () =>
    Promise.resolve({ text: "ok", isError: false }),
): ModHostMcpSession {
  return {
    tools: [],
    call: vi.fn(call),
    close: () => Promise.resolve(),
  };
}

describe("withAudit", () => {
  it("logs one row per call with IDs only", async () => {
    const log = vi.fn(() => Promise.resolve());
    const s = withAudit(session(), {
      action: "chat.assistant.tool",
      actorId: "u1",
      log,
    });
    await s.call("update_content", {
      collection: "posts",
      id: 7,
      data: { title: "Secret draft" },
    });
    expect(log).toHaveBeenCalledWith({
      action: "chat.assistant.tool",
      actorId: "u1",
      tool: "update_content",
      meta: { via: "assistant", collection: "posts", id: "7", ok: true },
    });
    expect(JSON.stringify(log.mock.calls)).not.toContain("Secret draft");
  });

  it("records a failed call and still throws", async () => {
    const log = vi.fn(() => Promise.resolve());
    const s = withAudit(
      session(() => Promise.reject(new Error("boom"))),
      { action: "a", actorId: "u1", log },
    );
    await expect(s.call("delete_content", { id: "1" })).rejects.toThrow("boom");
    expect(log).toHaveBeenCalledWith(
      expect.objectContaining({
        meta: { via: "assistant", id: "1", ok: false },
      }),
    );
  });

  it("never fails the tool when the audit write fails", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const s = withAudit(session(), {
      action: "a",
      actorId: "u1",
      log: () => Promise.reject(new Error("db down")),
    });
    await expect(s.call("read_content", {})).resolves.toEqual({
      text: "ok",
      isError: false,
    });
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
});
