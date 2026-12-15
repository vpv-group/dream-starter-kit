import { describe, expect, it } from "vitest";

import { grantedScope, narrowedScope, scopeAccess } from "./scopes";

describe("grantedScope", () => {
  it("grants read and change when no scope is asked for", () => {
    expect(grantedScope(null)).toBe("mcp:read mcp:write");
    expect(grantedScope("")).toBe("mcp:read mcp:write");
  });

  it("grants read only for mcp:read", () => {
    expect(grantedScope("mcp:read")).toBe("mcp:read");
  });

  it("treats mcp:write and the legacy mcp scope as read and change", () => {
    expect(grantedScope("mcp:write")).toBe("mcp:read mcp:write");
    expect(grantedScope("mcp:read mcp:write")).toBe("mcp:read mcp:write");
    expect(grantedScope("mcp")).toBe("mcp:read mcp:write");
  });

  it("ignores scopes it doesn't issue", () => {
    expect(grantedScope("openid mcp:read")).toBe("mcp:read");
    expect(grantedScope("openid profile")).toBe("mcp:read mcp:write");
  });
});

describe("scopeAccess", () => {
  it("reads the access a granted scope carries", () => {
    expect(scopeAccess("mcp:read")).toBe("read");
    expect(scopeAccess("mcp:read mcp:write")).toBe("write");
    expect(scopeAccess("mcp")).toBe("write");
    expect(scopeAccess("")).toBe("read");
  });
});

describe("narrowedScope", () => {
  it("keeps the original grant when no scope is asked for", () => {
    expect(narrowedScope("mcp:read", null)).toBe("mcp:read");
    expect(narrowedScope("mcp", null)).toBe("mcp:read mcp:write");
    expect(narrowedScope(null, null)).toBe("mcp:read mcp:write");
  });

  it("allows narrowing and refuses widening", () => {
    expect(narrowedScope("mcp:read mcp:write", "mcp:read")).toBe("mcp:read");
    expect(narrowedScope("mcp:read", "mcp:write")).toBeNull();
    expect(narrowedScope("mcp:read", "mcp:read mcp:write")).toBeNull();
  });

  it("refuses scopes it never issued", () => {
    expect(narrowedScope("mcp:read mcp:write", "admin")).toBeNull();
  });
});
