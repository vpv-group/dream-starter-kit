import { describe, expect, it } from "vitest";

import { isStaffRole, roleChangeRefusal } from "./roles";

const roles = new Map([
  ["editor", { key: "editor", kind: "staff", based_on: null }],
  ["reviewer", { key: "reviewer", kind: "staff", based_on: "editor" }],
  ["member", { key: "member", kind: "member", based_on: null }],
  ["partner", { key: "partner", kind: "partner", based_on: null }],
]);

/** A role change by someone who manages people. */
const change = (actorRole: string, from: string | null, to: string) =>
  roleChangeRefusal({
    actorRole,
    actorManagesPeople: true,
    actorIsTarget: false,
    from,
    to,
    fromIsStaff: isStaffRole(roles, from),
    toIsStaff: isStaffRole(roles, to),
  });

describe("roleChangeRefusal", () => {
  it("lets only owners and admins grant or remove staff roles", () => {
    // A custom role that manages people, but is not Owner or Admin.
    expect(change("reviewer", "member", "editor")).toMatch(/owners and admins/);
    expect(change("reviewer", "editor", "member")).toMatch(/owners and admins/);
    expect(change("admin", "member", "editor")).toBeNull();
    expect(change("owner", "editor", "member")).toBeNull();
  });

  it("still lets a people manager move members and partners", () => {
    expect(change("reviewer", "member", "partner")).toBeNull();
    expect(change("reviewer", null, "member")).toBeNull();
  });

  it("keeps Owner and Admin for owners", () => {
    expect(change("admin", "member", "admin")).toMatch(/Only owners/);
    expect(change("owner", "member", "admin")).toBeNull();
  });

  it("treats a role it doesn't know as staff", () => {
    expect(isStaffRole(roles, "gone")).toBe(true);
    expect(isStaffRole(roles, null)).toBe(false);
  });
});
