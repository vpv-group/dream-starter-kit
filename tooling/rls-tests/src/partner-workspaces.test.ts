/**
 * Partner companies (supabase/migrations/20261205000100_partner_workspaces.sql,
 * docs/ROLES.md → Partners): a workspace of kind 'partner' whose people get
 * the company's partner role on joining, has no admin tier, and is previewed
 * by staff read/write through staff_partner_preview_org (never as a member
 * preview). Same env as rls.test.ts (pnpm test:rls).
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { admin, createUser, signIn, testEmail } from "./helpers";

const staffEmail = testEmail("pw-staff");
const editorEmail = testEmail("pw-editor");
const ownerEmail = testEmail("pw-owner");
const managerEmail = testEmail("pw-manager");
const ids = {} as Record<"staff" | "editor" | "owner" | "manager", string>;
let orgId = "";
const stamp = Date.now();

beforeAll(async () => {
  ids.staff = await createUser(staffEmail);
  ids.editor = await createUser(editorEmail);
  ids.owner = await createUser(ownerEmail);
  ids.manager = await createUser(managerEmail);
  for (const [id, role] of [
    [ids.staff, "admin"],
    [ids.editor, "author"],
  ] as const) {
    const { error } = await admin.rpc("kit_set_user_role", {
      _user: id,
      _role: role,
    });
    if (error) throw error;
  }
  const staff = await signIn(staffEmail);
  const created = await staff.rpc("staff_create_workspace", {
    _name: `Partner Co ${stamp}`,
    _slug: `partner-co-${stamp}`,
  });
  if (created.error) throw created.error;
  orgId = (created.data as { id: string }).id;
});

afterAll(async () => {
  if (orgId) await admin.from("organizations").delete().eq("id", orgId);
  for (const id of Object.values(ids)) await admin.auth.admin.deleteUser(id);
});

async function roleOf(id: string) {
  const { data } = await admin
    .from("kit_user_roles")
    .select("role_key")
    .eq("user_id", id)
    .single();
  return data?.role_key;
}

describe("partner companies", () => {
  it("only partner managers (staff) turn a workspace into a partner company", async () => {
    const author = await signIn(editorEmail);
    const denied = await author.rpc("set_workspace_partner", { _org: orgId });
    expect(denied.error).not.toBeNull();
    const staff = await signIn(staffEmail);
    const ok = await staff.rpc("set_workspace_partner", { _org: orgId });
    expect(ok.error).toBeNull();
    const { data } = await admin
      .from("organizations")
      .select("kind, partner_default_role")
      .eq("id", orgId)
      .single();
    expect(data).toEqual({ kind: "partner", partner_default_role: "partner" });
  });

  it("gives joiners the partner role and keeps the admin tier out", async () => {
    const owner = await admin
      .from("memberships")
      .insert({ org_id: orgId, user_id: ids.owner, role: "owner" });
    expect(owner.error).toBeNull();
    const manager = await admin
      .from("memberships")
      .insert({ org_id: orgId, user_id: ids.manager, role: "admin" })
      .select("role")
      .single();
    expect(manager.data?.role).toBe("member");
    expect(await roleOf(ids.owner)).toBe("partner");
    expect(await roleOf(ids.manager)).toBe("partner");
    const { data: profile } = await admin
      .from("profiles")
      .select("is_staff")
      .eq("id", ids.owner)
      .single();
    expect(profile?.is_staff).toBe(false);
  });

  it("tells partners which company they're in", async () => {
    const owner = await signIn(ownerEmail);
    const mine = await owner.rpc("caller_partner_org_id");
    expect(mine.data).toBe(orgId);
    const isOwner = await owner.rpc("is_partner_owner", { _org: orgId });
    expect(isOwner.data).toBe(true);
    const manager = await signIn(managerEmail);
    const notOwner = await manager.rpc("is_partner_owner", { _org: orgId });
    expect(notOwner.data).toBe(false);
    // A partner sees only their own company in the list.
    const list = await manager.rpc("partner_workspaces");
    expect((list.data ?? []).map((w: { id: string }) => w.id)).toEqual([orgId]);
  });

  it("previews a partner company as a partner preview, not a member preview", async () => {
    const staff = await signIn(staffEmail);
    const set = await staff.rpc("set_staff_member_preview", { _org: orgId });
    expect(set.error).toBeNull();
    const member = await staff.rpc("staff_member_preview_org");
    expect(member.data).toBeNull();
    const partner = await staff.rpc("staff_partner_preview_org");
    expect(partner.data).toBe(orgId);
    await staff.rpc("set_staff_member_preview", { _org: null as never });
  });

  it("makes someone a member again when they leave their last partner company", async () => {
    await admin
      .from("memberships")
      .delete()
      .eq("org_id", orgId)
      .eq("user_id", ids.manager);
    expect(await roleOf(ids.manager)).toBe("member");
  });
});
