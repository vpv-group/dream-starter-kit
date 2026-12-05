import { describe, expect, it } from "vitest";

import {
  defaultPermissions,
  seesGroup,
  seesPath,
  staffRole,
} from "./role-visibility";

const author = defaultPermissions("author");
const editor = defaultPermissions("editor");
const admin = defaultPermissions("admin");

describe("staffRole", () => {
  it("picks the highest legacy staff role", () => {
    expect(staffRole(["author", "admin"])).toBe("admin");
    expect(staffRole(["editor", "member"])).toBe("editor");
    expect(staffRole(["author"])).toBe("author");
    expect(staffRole(["member"])).toBeNull();
    expect(staffRole(null)).toBeNull();
  });
});

describe("seesGroup (built-in defaults)", () => {
  it("keeps authors to Content and editors out of admin-only sections", () => {
    expect(seesGroup(author, "content")).toBe(true);
    expect(seesGroup(author, "community")).toBe(false);
    expect(seesGroup(author, "module:chat")).toBe(false);
    expect(seesGroup(editor, "marketing")).toBe(true);
    expect(seesGroup(editor, "module:chat")).toBe(true);
    for (const adminOnly of ["people", "commerce", "settings", "system"]) {
      expect(seesGroup(editor, adminOnly)).toBe(false);
      expect(seesGroup(admin, adminOnly)).toBe(true);
    }
  });

  it("treats an unknown group like module tools", () => {
    expect(seesGroup(editor, "group:Plugin")).toBe(true);
    expect(seesGroup(author, "group:Plugin")).toBe(false);
  });

  it("follows an edited permission map", () => {
    const custom = { ...author, "admin.community": "all" as const };
    expect(seesGroup(custom, "community")).toBe(true);
    const noPeople = { ...admin, "admin.people": "none" as const };
    expect(seesGroup(noPeople, "people")).toBe(false);
  });
});

describe("seesPath", () => {
  it("hides navigation and roles pages without their permission", () => {
    expect(seesPath(editor, "/collections/nav-items")).toBe(false);
    expect(seesPath(editor, "/ai-agents")).toBe(false);
    expect(seesPath(editor, "/collections/pages")).toBe(true);
    expect(seesPath(admin, "/collections/nav-items")).toBe(true);
    expect(seesPath(editor, "/roles-permissions")).toBe(false);
    expect(seesPath(admin, "/roles-permissions")).toBe(true);
  });
});
