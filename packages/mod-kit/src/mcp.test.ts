import { describe, expect, it } from "vitest";

import {
  decodeCursor,
  encodeCursor,
  escapeLike,
  McpToolError,
  pageOf,
  pageSize,
  resolveRef,
} from "./mcp";

describe("mcp helpers", () => {
  it("clamps page sizes", () => {
    expect(pageSize(undefined)).toBe(25);
    expect(pageSize(0)).toBe(25);
    expect(pageSize(500)).toBe(100);
    expect(pageSize(3.7)).toBe(3);
    expect(pageSize(10, 5)).toBe(5);
  });

  it("round-trips cursors and rejects foreign ones", () => {
    const c = { v: ["2026-01-01", 3], id: "abc" };
    expect(decodeCursor(encodeCursor(c))).toEqual(c);
    expect(() => decodeCursor("not-a-cursor")).toThrow(McpToolError);
  });

  it("pages with a next cursor only when there is more", () => {
    const rows = [1, 2, 3].map((n) => ({ id: String(n), n }));
    const more = pageOf(rows, 2, (r) => ({ v: [r.n], id: r.id }));
    expect(more.items).toHaveLength(2);
    expect(decodeCursor(more.next_cursor ?? "")).toEqual({ v: [2], id: "2" });
    expect(pageOf(rows, 3, (r) => ({ v: [r.n], id: r.id })).next_cursor).toBe(
      null,
    );
  });

  it("resolves by id, then by name, and lists options when it can't", () => {
    const boards = [
      { id: "b1", name: "Ideas" },
      { id: "b2", name: "Bugs" },
      { id: "b3", name: "bugs" },
    ];
    const opts = {
      what: "board",
      keys: (b: (typeof boards)[number]) => [b.id],
      names: (b: (typeof boards)[number]) => [b.name],
      label: (b: (typeof boards)[number]) => `${b.name} (${b.id})`,
    };
    expect(resolveRef("b2", boards, opts)).toBe(boards[1]);
    expect(resolveRef("ideas", boards, opts)).toBe(boards[0]);
    expect(() => resolveRef("bugs", boards, opts)).toThrow(/More than one/);
    expect(() => resolveRef("nope", boards, opts)).toThrow(/Options: Ideas/);
  });

  it("escapes LIKE wildcards", () => {
    expect(escapeLike("50%_off\\")).toBe("50\\%\\_off\\\\");
  });
});
