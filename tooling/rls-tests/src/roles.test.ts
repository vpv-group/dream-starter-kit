/**
 * Roles & Permissions (supabase/migrations/20261205000000_roles_permissions.sql,
 * docs/ROLES.md): one role per person, owner/admin-editable permissions,
 * is_staff derived from the role's kind, the owner invariant, and the
 * Partner kind that never holds non-partner keys.
 * Same env as rls.test.ts (pnpm test:rls).
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { admin, createUser, signIn, testEmail } from "./helpers";

const ownerEmail = testEmail("roles-owner");
const adminEmail = testEmail("roles-admin");
const authorEmail = testEmail("roles-author");
const partnerEmail = testEmail("roles-partner");
const ids = {} as Record<"owner" | "admin" | "author" | "partner", string>;
const stamp = Date.now() % 1e8;
const customKey = `qa-reader-${stamp}`;
const partnerRoleKey = `qa-partner-${stamp}`;

async function setRole(user: string, role: string) {
  const { error } = await admin.rpc("kit_set_user_role", {
    _user: user,
    _role: role,
  });
  if (error) throw error;
}

beforeAll(async () => {
  ids.owner = await createUser(ownerEmail);
  ids.admin = await createUser(adminEmail);
  ids.author = await createUser(authorEmail);
  ids.partner = await createUser(partnerEmail);
  await setRole(ids.owner, "owner");
  await setRole(ids.admin, "admin");
  await setRole(ids.author, "author");
  await setRole(ids.partner, "partner");
});

afterAll(async () => {
  await admin.from("kit_user_roles").delete().in("role_key", [customKey]);
  await admin.from("kit_roles").delete().in("key", [customKey, partnerRoleKey]);
  for (const id of Object.values(ids)) await admin.auth.admin.deleteUser(id);
});

describe("roles and permissions", () => {
  it("derives is_staff from the role's kind", async () => {
    const { data } = await admin
      .from("profiles")
      .select("id, is_staff")
      .in("id", Object.values(ids));
    const staff = Object.fromEntries(
      (data ?? []).map((p) => [p.id, p.is_staff]),
    );
    expect(staff[ids.owner]).toBe(true);
    expect(staff[ids.author]).toBe(true);
    expect(staff[ids.partner]).toBe(false);
  });

  it("answers has_permission from the caller's role", async () => {
    const author = await signIn(authorEmail);
    const own = await author.rpc("has_permission", { _key: "admin.content" });
    expect(own.data).toBe(true);
    const all = await author.rpc("has_permission", {
      _key: "admin.content",
      _level: "all",
    });
    expect(all.data).toBe(false);
    const people = await author.rpc("has_permission", { _key: "admin.people" });
    expect(people.data).toBe(false);

    const partner = await signIn(partnerEmail);
    const kind = await partner.rpc("caller_role_kind");
    expect(kind.data).toBe("partner");
    const adminAccess = await partner.rpc("has_permission", {
      _key: "admin.access",
    });
    expect(adminAccess.data).toBe(false);
    const mcp = await partner.rpc("has_permission", { _key: "mcp.use" });
    expect(mcp.data).toBe(true);
  });

  it("lets admins create custom roles that copy their base", async () => {
    const adm = await signIn(adminEmail);
    const created = await adm.rpc("kit_save_role", {
      _key: customKey,
      _label: "QA Reader",
      _kind: "staff",
      _based_on: "author",
    });
    expect(created.error).toBeNull();
    const { data: levels } = await admin
      .from("kit_role_permissions")
      .select("permission_key, level")
      .eq("role_key", customKey)
      .eq("permission_key", "admin.content");
    expect(levels?.[0]?.level).toBe("own");

    const set = await adm.rpc("kit_set_role_permissions", {
      _role: customKey,
      _levels: { "admin.content": "none" },
    });
    expect(set.error).toBeNull();
  });

  it("keeps non-partner keys off partner roles", async () => {
    const adm = await signIn(adminEmail);
    const created = await adm.rpc("kit_save_role", {
      _key: partnerRoleKey,
      _label: "QA Partner",
      _kind: "partner",
      _based_on: "partner",
    });
    expect(created.error).toBeNull();
    const denied = await adm.rpc("kit_set_role_permissions", {
      _role: partnerRoleKey,
      _levels: { "admin.access": "all" },
    });
    expect(denied.error?.message).toMatch(/Partner roles can't have/);
    // A partner role can't be based on a staff role.
    const mixed = await adm.rpc("kit_save_role", {
      _key: `${partnerRoleKey}-x`,
      _label: "Mixed",
      _kind: "partner",
      _based_on: "editor",
    });
    expect(mixed.error).not.toBeNull();
  });

  it("only owners change the Owner and Admin roles or grant them", async () => {
    const adm = await signIn(adminEmail);
    const edit = await adm.rpc("kit_set_role_permissions", {
      _role: "admin",
      _levels: { "admin.commerce": "none" },
    });
    expect(edit.error?.message).toMatch(/Only owners/);
    const grant = await adm.rpc("kit_set_user_role", {
      _user: ids.author,
      _role: "admin",
    });
    expect(grant.error?.message).toMatch(/Only owners/);

    const owner = await signIn(ownerEmail);
    const ok = await owner.rpc("kit_set_user_role", {
      _user: ids.author,
      _role: customKey,
    });
    expect(ok.error).toBeNull();
    const ownerEdit = await owner.rpc("kit_set_role_permissions", {
      _role: "owner",
      _levels: { "admin.commerce": "none" },
    });
    expect(ownerEdit.error).not.toBeNull();
  });

  it("refuses roles management to authors and partners", async () => {
    for (const email of [authorEmail, partnerEmail]) {
      const c = await signIn(email);
      const res = await c.rpc("kit_save_role", {
        _key: `nope-${stamp}`,
        _label: "Nope",
        _kind: "staff",
        _based_on: "author",
      });
      expect(res.error).not.toBeNull();
      const write = await c
        .from("kit_role_permissions")
        .update({ level: "all" })
        .eq("role_key", "partner");
      expect(write.error).not.toBeNull();
    }
  });

  it("people see only their own role row unless they manage people", async () => {
    const partner = await signIn(partnerEmail);
    const { data } = await partner.from("kit_user_roles").select("user_id");
    expect(data?.map((r) => r.user_id)).toEqual([ids.partner]);
    const adm = await signIn(adminEmail);
    const all = await adm
      .from("kit_user_roles")
      .select("user_id")
      .in("user_id", Object.values(ids));
    expect(all.data?.length).toBe(4);
  });

  it("can't remove the last owner while others are staff", async () => {
    const { data: owners } = await admin
      .from("kit_user_roles")
      .select("user_id")
      .eq("role_key", "owner");
    if ((owners ?? []).length !== 1) return; // another owner exists (dev admin)
    const res = await admin.rpc("kit_set_user_role", {
      _user: ids.owner,
      _role: "admin",
    });
    expect(res.error?.message).toMatch(/at least one owner/);
  });
});
