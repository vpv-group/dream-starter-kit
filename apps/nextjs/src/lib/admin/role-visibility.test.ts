import { describe, expect, it } from "vitest";

import { seesGroup, seesPath, staffRole } from "./role-visibility";

describe("staffRole", () => {
  it("picks the highest staff role", () => {
    expect(staffRole(["author", "admin"])).toBe("admin");
    expect(staffRole(["editor", "member"])).toBe("editor");
    expect(staffRole(["author"])).toBe("author");
    expect(staffRole(["member"])).toBeNull();
    expect(staffRole(null)).toBeNull();
  });
});

describe("seesGroup", () => {
  it("follows the plan's role matrix", () => {
    expect(seesGroup("author", "content")).toBe(true);
    expect(seesGroup("author", "community")).toBe(false);
    expect(seesGroup("author", "module:chat")).toBe(false);
    expect(seesGroup("editor", "marketing")).toBe(true);
    expect(seesGroup("editor", "module:chat")).toBe(true);
    for (const adminOnly of ["people", "commerce", "settings", "system"]) {
      expect(seesGroup("editor", adminOnly)).toBe(false);
      expect(seesGroup("admin", adminOnly)).toBe(true);
    }
  });

  it("lets editors see a group the kit doesn't know", () => {
    expect(seesGroup("editor", "group:Plugin")).toBe(true);
    expect(seesGroup("author", "group:Plugin")).toBe(false);
  });
});

describe("seesPath", () => {
  it("keeps Navigation and AI Agents to admins", () => {
    expect(seesPath("editor", "/collections/nav-items")).toBe(false);
    expect(seesPath("editor", "/ai-agents")).toBe(false);
    expect(seesPath("editor", "/collections/pages")).toBe(true);
    expect(seesPath("admin", "/collections/nav-items")).toBe(true);
  });
});
