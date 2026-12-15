import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";

import { modMcp } from "./registry.server.generated";

// Module server code imports the Payload config; only the tool definitions
// are read here, so it is never used.
vi.mock("@payload-config", () => ({ default: {} }));

/** The modules the kit itself ships (`installedVia: "preinstalled"`). */
function preinstalledModules(): Set<string> {
  const lock = JSON.parse(
    readFileSync(
      fileURLToPath(new URL("../../../../modules.lock", import.meta.url)),
      "utf8",
    ),
  ) as { modules: Record<string, { installedVia?: string }> };
  return new Set(
    Object.entries(lock.modules)
      .filter(([, entry]) => entry.installedVia === "preinstalled")
      .map(([slug]) => slug),
  );
}

/**
 * Every module MCP tool should declare whether it changes data
 * (docs/MCP.md → Module tools → Annotations). An `mcp:read` token can only
 * call tools marked `readOnly: true`; a tool that declares nothing is
 * treated as a destructive write.
 *
 * The kit's own modules must declare both. Other installed modules (from a
 * registry, or the app's own) only get a warning here: their unannotated
 * tools still work, with `mcp:write`, so an app's tests don't fail before
 * those modules are updated.
 */
describe("module MCP tool annotations", () => {
  const tools = Object.entries(modMcp).flatMap(([slug, ext]) =>
    (ext.tools ?? []).map((tool) => ({ slug, tool })),
  );
  const missing = tools
    .filter(
      ({ tool }) =>
        typeof tool.readOnly !== "boolean" ||
        (!tool.readOnly && typeof tool.destructive !== "boolean"),
    )
    .map(({ slug, tool }) => ({ slug, name: `${slug}: ${tool.name}` }));
  const kitModules = preinstalledModules();

  it("finds the installed modules' tools", () => {
    expect(tools.length).toBeGreaterThan(0);
  });

  it("every kit module tool declares readOnly, and every write destructive", () => {
    expect(
      missing.filter(({ slug }) => kitModules.has(slug)).map((m) => m.name),
    ).toEqual([]);
  });

  it("lists other modules' unannotated tools (they need mcp:write)", () => {
    const others = missing.filter(({ slug }) => !kitModules.has(slug));
    if (others.length > 0) {
      console.warn(
        `[mcp] ${others.length} module tool(s) declare no readOnly/destructive ` +
          `annotation, so only mcp:write tokens can call them: ` +
          others.map((m) => m.name).join(", "),
      );
    }
    expect(Array.isArray(others)).toBe(true);
  });
});
