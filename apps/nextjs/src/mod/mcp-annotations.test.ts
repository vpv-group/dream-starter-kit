import { describe, expect, it, vi } from "vitest";

import { modMcp } from "./registry.server.generated";

// Module server code imports the Payload config; only the tool definitions
// are read here, so it is never used.
vi.mock("@payload-config", () => ({ default: {} }));

/**
 * Every installed module's MCP tool declares whether it changes data
 * (docs/MCP.md → Module tools → Annotations). An `mcp:read` token can only
 * call tools marked `readOnly: true`, and a write without `destructive`
 * would be advertised as destructive by default, so both are explicit.
 */
describe("module MCP tool annotations", () => {
  const tools = Object.entries(modMcp).flatMap(([slug, ext]) =>
    (ext.tools ?? []).map((tool) => ({ slug, tool })),
  );

  it("finds the installed modules' tools", () => {
    expect(tools.length).toBeGreaterThan(0);
  });

  it("every tool declares readOnly, and every write destructive", () => {
    const missing = tools
      .filter(
        ({ tool }) =>
          typeof tool.readOnly !== "boolean" ||
          (!tool.readOnly && typeof tool.destructive !== "boolean"),
      )
      .map(({ slug, tool }) => `${slug}: ${tool.name}`);
    expect(missing).toEqual([]);
  });
});
