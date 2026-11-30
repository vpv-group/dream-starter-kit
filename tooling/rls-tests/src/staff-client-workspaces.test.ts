/**
 * Staff-managed client workspaces
 * (supabase/migrations/20261201000000_staff_client_workspaces.sql,
 * docs/WORKSPACES.md → Staff-managed workspaces).
 *
 * Staff set up a workspace with no owner, invite several people with roles
 * (the first `owner` invite to be accepted owns it, later ones join as
 * admins), then manage roles and ownership after they join — without ever
 * becoming members. Members, outsiders and anonymous users are refused.
 * Same env as rls.test.ts (pnpm test:rls).
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { admin, anonClient, createUser, signIn, testEmail } from "./helpers";

const stamp = Date.now();
const email = {
  staff: testEmail("scw-staff"),
  first: testEmail("scw-first"),
  second: testEmail("scw-second"),
  third: testEmail("scw-third"),
  outsider: testEmail("scw-outsider"),
};
const id = {} as Record<keyof typeof email, string>;
const orgs: string[] = [];
let orgId = "";

beforeAll(async () => {
  for (const key of Object.keys(email) as (keyof typeof email)[]) {
    id[key] = await createUser(email[key]);
  }
  const { error } = await admin
    .from("profiles")
    .update({ is_staff: true })
    .eq("id", id.staff);
  if (error) throw error;
});

afterAll(async () => {
  if (orgs.length) await admin.from("organizations").delete().in("id", orgs);
  for (const user of Object.values(id)) {
    if (user) await admin.auth.admin.deleteUser(user);
  }
});

async function ownerOf(org: string): Promise<string | null> {
  const { data } = await admin
    .from("organizations")
    .select("owner_id")
    .eq("id", org)
    .single();
  return data?.owner_id ?? null;
}

async function roleOf(org: string, user: string): Promise<string | null> {
  const { data } = await admin
    .from("memberships")
    .select("role")
    .eq("org_id", org)
    .eq("user_id", user)
    .maybeSingle();
  return data?.role ?? null;
}

describe("staff_create_workspace", () => {
  it("makes a workspace with no owner, and staff don't join it", async () => {
    const staff = await signIn(email.staff);
    const created = await staff.rpc("staff_create_workspace", {
      _name: `Client Co ${stamp}`,
    });
    expect(created.error).toBeNull();
    orgId = created.data?.id ?? "";
    orgs.push(orgId);
    expect(created.data?.slug).toBe(`client-co-${stamp}`);
    expect(await ownerOf(orgId)).toBeNull();
    expect(await roleOf(orgId, id.staff)).toBeNull();

    // A second one with the same name gets the next free slug.
    const again = await staff.rpc("staff_create_workspace", {
      _name: `Client Co ${stamp}`,
    });
    expect(again.error).toBeNull();
    orgs.push(again.data?.id ?? "");
    expect(again.data?.slug).toBe(`client-co-${stamp}-2`);

    const taken = await staff.rpc("staff_create_workspace", {
      _name: "Taken",
      _slug: `client-co-${stamp}`,
    });
    expect(taken.error?.message).toBe("slug_unavailable");
  });

  it("refuses non-staff and the anon role", async () => {
    const outsider = await signIn(email.outsider);
    const asMember = await outsider.rpc("staff_create_workspace", {
      _name: "Nope",
    });
    expect(asMember.error?.message).toBe("not_allowed");
    const asAnon = await anonClient().rpc("staff_create_workspace", {
      _name: "Nope",
    });
    expect(asAnon.error).not.toBeNull();
  });
});

describe("staff invitations and the owner claim", () => {
  const tokens: Record<string, string> = {};

  it("staff invite many people at once, with any role", async () => {
    const staff = await signIn(email.staff);
    const owners = await staff.rpc("create_invitations", {
      _org: orgId,
      _emails: [email.first, email.second],
      _role: "owner",
    });
    expect(owners.error).toBeNull();
    for (const row of owners.data ?? []) {
      expect(row.result).toBe("invited");
      tokens[row.invite_email] = row.invite_token;
    }
    const member = await staff.rpc("create_invitations", {
      _org: orgId,
      _emails: [email.third],
      _role: "member",
    });
    expect(member.error).toBeNull();
    tokens[email.third] = member.data?.[0]?.invite_token ?? "";

    const pending = await staff.rpc("workspace_invitations", { _org: orgId });
    expect(pending.error).toBeNull();
    expect(pending.data?.map((i) => i.email).sort()).toEqual(
      [email.first, email.second, email.third].sort(),
    );
  });

  it("outsiders can't invite, list invites or members", async () => {
    const outsider = await signIn(email.outsider);
    const inv = await outsider.rpc("create_invitations", {
      _org: orgId,
      _emails: ["x@test.local"],
    });
    expect(inv.error?.message).toBe("not_allowed");
    const list = await outsider.rpc("workspace_invitations", { _org: orgId });
    expect(list.error?.message).toBe("not_allowed");
    const members = await outsider.rpc("workspace_members", { _org: orgId });
    expect(members.error?.message).toBe("not_a_member");
  });

  it("the first owner invite accepted owns the workspace; the next joins as admin", async () => {
    const first = await signIn(email.first);
    const a = await first.rpc("accept_invitation", {
      _token: tokens[email.first] ?? "",
    });
    expect(a.error).toBeNull();
    expect(await ownerOf(orgId)).toBe(id.first);
    expect(await roleOf(orgId, id.first)).toBe("owner");

    const second = await signIn(email.second);
    const b = await second.rpc("accept_invitation", {
      _token: tokens[email.second] ?? "",
    });
    expect(b.error).toBeNull();
    expect(await ownerOf(orgId)).toBe(id.first);
    expect(await roleOf(orgId, id.second)).toBe("admin");

    const third = await signIn(email.third);
    const c = await third.rpc("accept_invitation", {
      _token: tokens[email.third] ?? "",
    });
    expect(c.error).toBeNull();
    expect(await roleOf(orgId, id.third)).toBe("member");
  });

  it("owners and admins still can't send owner invites", async () => {
    const owner = await signIn(email.first);
    const res = await owner.rpc("create_invitations", {
      _org: orgId,
      _emails: ["someone@test.local"],
      _role: "owner",
    });
    expect(res.error?.message).toBe("invalid_role");
  });
});

describe("staff manage roles after people join", () => {
  it("staff read members and change roles", async () => {
    const staff = await signIn(email.staff);
    const members = await staff.rpc("workspace_members", { _org: orgId });
    expect(members.error).toBeNull();
    expect(members.data?.map((m) => m.user_id).sort()).toEqual(
      [id.first, id.second, id.third].sort(),
    );
    expect(members.data?.every((m) => !m.is_you)).toBe(true);

    const set = await staff.rpc("set_workspace_member_role", {
      _org: orgId,
      _user: id.third,
      _role: "admin",
    });
    expect(set.error).toBeNull();
    expect(await roleOf(orgId, id.third)).toBe("admin");
  });

  it("an admin can't grant owner; the last owner can't be demoted", async () => {
    const adminUser = await signIn(email.second);
    const grant = await adminUser.rpc("set_workspace_member_role", {
      _org: orgId,
      _user: id.third,
      _role: "owner",
    });
    expect(grant.error?.message).toBe("owners_only");

    const staff = await signIn(email.staff);
    const demote = await staff.rpc("set_workspace_member_role", {
      _org: orgId,
      _user: id.first,
      _role: "member",
    });
    expect(demote.error?.message).toBe("last_owner");
    expect(await roleOf(orgId, id.first)).toBe("owner");
  });

  it("staff transfer ownership: the new owner owns it, the old one becomes admin", async () => {
    const staff = await signIn(email.staff);
    const res = await staff.rpc("transfer_workspace_ownership", {
      _org: orgId,
      _new_owner: id.second,
    });
    expect(res.error).toBeNull();
    expect(await ownerOf(orgId)).toBe(id.second);
    expect(await roleOf(orgId, id.second)).toBe("owner");
    expect(await roleOf(orgId, id.first)).toBe("admin");
  });

  it("an owner can transfer; an admin can't", async () => {
    const adminUser = await signIn(email.first);
    const refused = await adminUser.rpc("transfer_workspace_ownership", {
      _org: orgId,
      _new_owner: id.first,
    });
    expect(refused.error?.message).toBe("owners_only");

    const owner = await signIn(email.second);
    const ok = await owner.rpc("transfer_workspace_ownership", {
      _org: orgId,
      _new_owner: id.first,
    });
    expect(ok.error).toBeNull();
    expect(await ownerOf(orgId)).toBe(id.first);
    expect(await roleOf(orgId, id.second)).toBe("admin");
  });

  it("staff remove a member and revoke an invite; outsiders can't", async () => {
    const outsider = await signIn(email.outsider);
    const refused = await outsider.rpc("remove_workspace_member", {
      _org: orgId,
      _user: id.third,
    });
    expect(refused.error?.message).toBe("not_allowed");

    const staff = await signIn(email.staff);
    const removed = await staff.rpc("remove_workspace_member", {
      _org: orgId,
      _user: id.third,
    });
    expect(removed.error).toBeNull();
    expect(await roleOf(orgId, id.third)).toBeNull();

    const inv = await staff.rpc("create_invitations", {
      _org: orgId,
      _emails: [`revoke-${stamp}@test.local`],
    });
    const invitationId = inv.data?.[0]?.invitation_id ?? "";
    const outsiderRevoke = await outsider.rpc("revoke_invitation", {
      _invitation_id: invitationId,
    });
    expect(outsiderRevoke.error?.message).toBe("invite_not_found");
    const revoked = await staff.rpc("revoke_invitation", {
      _invitation_id: invitationId,
    });
    expect(revoked.error).toBeNull();
    const { data } = await admin
      .from("invitations")
      .select("status")
      .eq("id", invitationId)
      .single();
    expect(data?.status).toBe("revoked");
  });

  it("removing the only owner is refused", async () => {
    const staff = await signIn(email.staff);
    const res = await staff.rpc("remove_workspace_member", {
      _org: orgId,
      _user: id.first,
    });
    expect(res.error?.message).toBe("last_owner");
  });
});

describe("staff_rename_workspace", () => {
  it("staff and the workspace's admins rename it; outsiders can't", async () => {
    const staff = await signIn(email.staff);
    const byStaff = await staff.rpc("staff_rename_workspace", {
      _org: orgId,
      _name: `Renamed ${stamp}`,
    });
    expect(byStaff.error).toBeNull();
    const { data } = await admin
      .from("organizations")
      .select("name")
      .eq("id", orgId)
      .single();
    expect(data?.name).toBe(`Renamed ${stamp}`);

    const outsider = await signIn(email.outsider);
    const refused = await outsider.rpc("staff_rename_workspace", {
      _org: orgId,
      _name: "Hijacked",
    });
    expect(refused.error?.message).toBe("not_allowed");

    const bad = await staff.rpc("staff_rename_workspace", {
      _org: orgId,
      _name: " ",
    });
    expect(bad.error?.message).toBe("invalid_name");
  });
});

