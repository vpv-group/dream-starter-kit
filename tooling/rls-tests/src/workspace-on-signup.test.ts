/**
 * A workspace for everyone
 * (supabase/migrations/20261201000100_workspace_on_signup.sql,
 * docs/WORKSPACES.md → A workspace for everyone).
 *
 * ensure_my_workspace() places someone with no workspace: their pending
 * invites first, then a workspace that auto-joins their company domain (only
 * when exactly one does), then a new workspace of their own. Turning domain
 * auto-join on needs the caller's own domain (or staff), and free-mail
 * domains never auto-join. Same env as rls.test.ts (pnpm test:rls).
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { admin, anonClient, createUser, signIn } from "./helpers";

const stamp = Date.now();
const company = `acme${stamp}.test`;
const email = {
  owner: `owner@${company}`,
  colleague: `colleague@${company}`,
  invitee: `invitee-${stamp}@other${stamp}.test`,
  solo: `solo-${stamp}@solo${stamp}.test`,
  freemail: `free-${stamp}@gmail.com`,
  staff: `staff-${stamp}@staff${stamp}.test`,
  outsider: `outsider-${stamp}@elsewhere${stamp}.test`,
};
const id = {} as Record<keyof typeof email, string>;
const orgs: string[] = [];
let acmeId = "";

beforeAll(async () => {
  for (const key of Object.keys(email) as (keyof typeof email)[]) {
    id[key] = await createUser(email[key]);
  }
  await admin.from("profiles").update({ is_staff: true }).eq("id", id.staff);

  const owner = await signIn(email.owner);
  const created = await owner.rpc("create_workspace", {
    _name: "Acme",
    _slug: `acme-${stamp}`,
  });
  if (created.error) throw created.error;
  acmeId = created.data.id;
  orgs.push(acmeId);
  const domains = await owner.rpc("set_join_link", {
    _org: acmeId,
    _enabled: false,
    _allowed_domains: [company],
  });
  if (domains.error) throw domains.error;
});

afterAll(async () => {
  const mine = await admin
    .from("organizations")
    .select("id")
    .in("owner_id", Object.values(id));
  const all = [...orgs, ...(mine.data ?? []).map((o) => o.id)];
  if (all.length) await admin.from("organizations").delete().in("id", all);
  for (const user of Object.values(id)) {
    if (user) await admin.auth.admin.deleteUser(user);
  }
});

describe("set_domain_auto_join", () => {
  it("needs the caller's own domain, or staff", async () => {
    const staff = await signIn(email.staff);
    // An admin elsewhere can't claim Acme's domain…
    const outsider = await signIn(email.outsider);
    const theirs = await outsider.rpc("set_domain_auto_join", {
      _org: acmeId,
      _enabled: true,
    });
    expect(theirs.error?.message).toBe("not_allowed");

    // …and the owner can, because it's their own domain.
    const owner = await signIn(email.owner);
    const ok = await owner.rpc("set_domain_auto_join", {
      _org: acmeId,
      _enabled: true,
    });
    expect(ok.error).toBeNull();

    // Staff can turn it off (and on) for any workspace.
    const off = await staff.rpc("set_domain_auto_join", {
      _org: acmeId,
      _enabled: false,
    });
    expect(off.error).toBeNull();
    const on = await staff.rpc("set_domain_auto_join", {
      _org: acmeId,
      _enabled: true,
    });
    expect(on.error).toBeNull();
  });

  it("refuses a domain that isn't the admin's", async () => {
    const owner = await signIn(email.owner);
    const other = await owner.rpc("create_workspace", {
      _name: "Owner Other",
      _slug: `owner-other-${stamp}`,
    });
    if (other.error) throw other.error;
    orgs.push(other.data.id);
    await owner.rpc("set_join_link", {
      _org: other.data.id,
      _enabled: false,
      _allowed_domains: [`someone-else${stamp}.test`],
    });
    const res = await owner.rpc("set_domain_auto_join", {
      _org: other.data.id,
      _enabled: true,
    });
    expect(res.error?.message).toBe("domain_not_yours");
  });
});

describe("ensure_my_workspace", () => {
  it("a colleague at the company domain joins as a member", async () => {
    const colleague = await signIn(email.colleague);
    const res = await colleague.rpc("ensure_my_workspace", {
      _create: true,
      _name: "Should not be made",
    });
    expect(res.error).toBeNull();
    expect(res.data?.[0]).toEqual({ org_id: acmeId, outcome: "joined_domain" });
    const { data } = await admin
      .from("memberships")
      .select("role")
      .eq("org_id", acmeId)
      .eq("user_id", id.colleague)
      .single();
    expect(data?.role).toBe("member");

    // Idempotent: a second call just reports it.
    const again = await colleague.rpc("ensure_my_workspace", {});
    expect(again.data?.[0]?.outcome).toBe("existing");
  });

  it("pending invites are accepted first", async () => {
    const owner = await signIn(email.owner);
    const inv = await owner.rpc("create_invitations", {
      _org: acmeId,
      _emails: [email.invitee],
      _role: "admin",
    });
    expect(inv.data?.[0]?.result).toBe("invited");

    const invitee = await signIn(email.invitee);
    const res = await invitee.rpc("ensure_my_workspace", {
      _accept_invites: true,
    });
    expect(res.data?.[0]).toEqual({
      org_id: acmeId,
      outcome: "accepted_invites",
    });
  });

  it("otherwise makes their own workspace, owned by them", async () => {
    const solo = await signIn(email.solo);
    const res = await solo.rpc("ensure_my_workspace", {
      _name: "Solo Studio",
    });
    expect(res.error).toBeNull();
    expect(res.data?.[0]?.outcome).toBe("created");
    const { data } = await admin
      .from("organizations")
      .select("name, slug, owner_id")
      .eq("id", res.data?.[0]?.org_id ?? "")
      .single();
    expect(data?.owner_id).toBe(id.solo);
    expect(data?.name).toBe("Solo Studio");
    expect(data?.slug).toMatch(/^solo-studio(-\d+)?$/);
  });

  it("free mail never auto-joins; with creation off nothing happens", async () => {
    const free = await signIn(email.freemail);
    const res = await free.rpc("ensure_my_workspace", {
      _create: false,
    });
    expect(res.data?.[0]).toEqual({ org_id: null, outcome: "none" });
  });

  it("refuses the anon role", async () => {
    const res = await anonClient().rpc("ensure_my_workspace", {});
    expect(res.error).not.toBeNull();
  });
});
