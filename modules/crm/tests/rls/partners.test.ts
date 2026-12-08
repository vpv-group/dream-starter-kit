/**
 * CRM 1.7 — Partners and one role control (014_partners.sql,
 * docs/PARTNERS.md). Two partner companies, each assigned one client
 * account: a partner reaches exactly their company's records (and what
 * hangs off them), creates children, edits only their own, never leads or
 * new accounts; the Partner owner narrows a manager; the CRM switch turns
 * it all off; staff previewing a partner see what it sees. Runs with the
 * kit's `pnpm test:rls`.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { BasePayload } from "payload";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { ModMcpContext } from "@acme/mod-kit/server";
import {
  createUser,
  signIn,
  admin as typedAdmin,
} from "@acme/rls-tests/helpers";

import { authorize, tools } from "../../src/server/mcp";

const untyped = (c: unknown) => c as SupabaseClient;
const admin = untyped(typedAdmin);

const run = `${Date.now()}${Math.round(Math.random() * 1e4)}`;
const email = (tag: string) => `${tag}-${run}@partners${run}.test`;
const created: string[] = [];
const orgs: string[] = [];

async function person(tag: string, role?: string) {
  const addr = email(tag);
  const id = await createUser(addr);
  created.push(id);
  if (role) {
    const { error } = await admin.rpc("kit_set_user_role", {
      _user: id,
      _role: role,
    });
    if (error) throw error;
  }
  return { id, email: addr };
}
const db = async (addr: string) => untyped(await signIn(addr));

async function ok<T>(
  q: PromiseLike<{ data: unknown; error: { message: string } | null }>,
): Promise<T> {
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return data as T;
}

let scope = "";
let staffDb: SupabaseClient;
const ids: Record<string, string> = {};
let partnerOrg = "";
let otherOrg = "";
let wasEnabled = false;

beforeAll(async () => {
  const staff = await person("staff", "admin");
  const owner = await person("powner");
  const manager = await person("pmanager");
  const other = await person("pother");
  ids.staff = staff.id;
  ids.owner = owner.id;
  ids.manager = manager.id;
  ids.other = other.id;
  staffDb = await db(staff.email);

  const site = await ok<{ partners_enabled: boolean }[]>(
    admin.from("mod_crm_site").select("partners_enabled"),
  );
  wasEnabled = site[0]?.partners_enabled ?? false;
  await ok(staffDb.rpc("mod_crm_set_partners_enabled", { _on: true }));
  const s = await ok<{ scope_id: string }>(
    staffDb.rpc("mod_crm_ensure_scope", {}),
  );
  scope = s.scope_id;

  const account = async (name: string) =>
    (
      await ok<{ id: string }>(
        staffDb
          .from("mod_crm_accounts")
          .insert({ scope_id: scope, name })
          .select("id")
          .single(),
      )
    ).id;
  const contact = async (last: string, accountId: string | null) =>
    (
      await ok<{ id: string }>(
        staffDb
          .from("mod_crm_contacts")
          .insert({ scope_id: scope, last_name: last, account_id: accountId })
          .select("id")
          .single(),
      )
    ).id;

  ids.partnerAcct = await account(`Partner Co ${run}`);
  ids.otherPartnerAcct = await account(`Other Partner ${run}`);
  ids.clientX = await account(`Client X ${run}`);
  ids.clientY = await account(`Client Y ${run}`);
  ids.contactX = await contact("Xavier", ids.clientX);
  ids.contactY = await contact("Yolanda", ids.clientY);
  ids.contactZ = await contact("Zed", null);
  ids.oppX = (
    await ok<{ id: string }>(
      staffDb
        .from("mod_crm_opportunities")
        .insert({
          scope_id: scope,
          name: `Deal X ${run}`,
          account_id: ids.clientX,
          close_date: "2030-01-01",
          stage_name: "Propose",
        })
        .select("id")
        .single(),
    )
  ).id;

  partnerOrg = await ok<string>(
    staffDb.rpc("mod_crm_make_partner", { _account: ids.partnerAcct }),
  );
  otherOrg = await ok<string>(
    staffDb.rpc("mod_crm_make_partner", { _account: ids.otherPartnerAcct }),
  );
  orgs.push(partnerOrg, otherOrg);
  await ok(
    staffDb.rpc("mod_crm_assign_partner", {
      _partner_org: partnerOrg,
      _account: ids.clientX,
    }),
  );
  await ok(
    staffDb.rpc("mod_crm_assign_partner", {
      _partner_org: partnerOrg,
      _contact: ids.contactZ,
    }),
  );
  await ok(
    staffDb.rpc("mod_crm_assign_partner", {
      _partner_org: otherOrg,
      _account: ids.clientY,
    }),
  );
  // People join the partner companies (as an accepted invite would).
  for (const [org, user, role] of [
    [partnerOrg, owner.id, "owner"],
    [partnerOrg, manager.id, "member"],
    [otherOrg, other.id, "owner"],
  ] as const) {
    await ok(
      admin.from("memberships").insert({ org_id: org, user_id: user, role }),
    );
  }
});

afterAll(async () => {
  await admin
    .from("mod_crm_site")
    .update({ partners_enabled: wasEnabled })
    .eq("id", true);
  if (orgs.length) await admin.from("organizations").delete().in("id", orgs);
  if (scope) {
    await admin
      .from("mod_crm_accounts")
      .delete()
      .in(
        "id",
        [
          ids.partnerAcct,
          ids.otherPartnerAcct,
          ids.clientX,
          ids.clientY,
        ].filter(Boolean),
      );
    await admin
      .from("mod_crm_contacts")
      .delete()
      .eq("id", ids.contactZ ?? "");
  }
  for (const id of created) await admin.auth.admin.deleteUser(id);
});

const names = (rows: { id: string }[] | null) => (rows ?? []).map((r) => r.id);

describe("partners in the CRM", () => {
  it("gives a partner exactly their company's records", async () => {
    const p = await db(email("powner"));
    const accts = await ok<{ id: string }[]>(
      p.from("mod_crm_accounts").select("id"),
    );
    expect(names(accts)).toEqual([ids.clientX]);
    const contacts = names(
      await ok<{ id: string }[]>(p.from("mod_crm_contacts").select("id")),
    );
    expect(contacts.sort()).toEqual([ids.contactX, ids.contactZ].sort());
    const opps = await ok<{ id: string }[]>(
      p.from("mod_crm_opportunities").select("id"),
    );
    expect(names(opps)).toEqual([ids.oppX]);
    const leads = await ok<{ id: string }[]>(
      p.from("mod_crm_leads").select("id"),
    );
    expect(leads).toEqual([]);
    const role = await ok<string>(p.rpc("mod_crm_role", { _scope: scope }));
    expect(role).toBe("partner");
  });

  it("never gives a partner a CRM of their own", async () => {
    const p = await db(email("powner"));
    const own = await p.rpc("mod_crm_ensure_scope", {});
    if (!own.error) {
      // Only reachable when access is "everyone": then it must still refuse.
      expect((own.data as { scope_id: string }).scope_id).toBe(scope);
    } else {
      expect(own.error.message).toMatch(/company CRM|limited|Partners/);
    }
    const scoped = await ok<{ scope_id: string; role: string }>(
      p.rpc("mod_crm_partner_ensure_scope"),
    );
    expect(scoped).toMatchObject({ scope_id: scope, role: "partner" });
  });

  it("keeps two partner companies apart", async () => {
    const q = await db(email("pother"));
    const accts = await ok<{ id: string }[]>(
      q.from("mod_crm_accounts").select("id"),
    );
    expect(names(accts)).toEqual([ids.clientY]);
  });

  it("lets a partner add children to their accounts, owned by them", async () => {
    const p = await db(email("powner"));
    const mine = await ok<{ id: string; owner_id: string }>(
      p
        .from("mod_crm_contacts")
        .insert({
          scope_id: scope,
          last_name: "Partner-made",
          account_id: ids.clientX,
          owner_id: ids.staff,
        })
        .select("id, owner_id")
        .single(),
    );
    expect(mine.owner_id).toBe(ids.owner);
    const task = await p
      .from("mod_crm_tasks")
      .insert({ scope_id: scope, subject: "Call", account_id: ids.clientX });
    expect(task.error).toBeNull();
    // Their own record: editable.
    const edit = await ok<{ id: string }[]>(
      p
        .from("mod_crm_contacts")
        .update({ title: "Buyer" })
        .eq("id", mine.id)
        .select("id"),
    );
    expect(names(edit)).toEqual([mine.id]);
  });

  it("refuses partners other accounts, new accounts, leads and others' records", async () => {
    const p = await db(email("powner"));
    const elsewhere = await p.from("mod_crm_contacts").insert({
      scope_id: scope,
      last_name: "Nope",
      account_id: ids.clientY,
    });
    expect(elsewhere.error).not.toBeNull();
    const account = await p
      .from("mod_crm_accounts")
      .insert({ scope_id: scope, name: "Partner's own idea" });
    expect(account.error).not.toBeNull();
    const lead = await p
      .from("mod_crm_leads")
      .insert({ scope_id: scope, last_name: "Lead", company: "Co" });
    expect(lead.error).not.toBeNull();
    // Staff own contact X: a partner (Edit own) changes nothing.
    const notMine = await ok<{ id: string }[]>(
      p
        .from("mod_crm_contacts")
        .update({ title: "Hacked" })
        .eq("id", ids.contactX)
        .select("id"),
    );
    expect(notMine).toEqual([]);
    const assignments = await p.from("mod_crm_partner_assignments").insert({
      scope_id: scope,
      partner_org_id: partnerOrg,
      account_id: ids.clientY,
    });
    expect(assignments.error).not.toBeNull();
    const assign = await p.rpc("mod_crm_assign_partner", {
      _partner_org: partnerOrg,
      _account: ids.clientY,
    });
    expect(assign.error).not.toBeNull();
  });

  it("lets the Partner owner narrow a manager", async () => {
    const owner = await db(email("powner"));
    const manager = await db(email("pmanager"));
    expect(
      names(await ok(manager.from("mod_crm_accounts").select("id"))),
    ).toEqual([ids.clientX]);
    // A manager can't narrow anyone.
    const denied = await manager.rpc("mod_crm_set_partner_member_limits", {
      _partner_org: partnerOrg,
      _user: ids.manager,
      _accounts: [],
      _contacts: [ids.contactZ],
    });
    expect(denied.error).not.toBeNull();
    await ok(
      owner.rpc("mod_crm_set_partner_member_limits", {
        _partner_org: partnerOrg,
        _user: ids.manager,
        _accounts: [],
        _contacts: [ids.contactZ],
      }),
    );
    expect(await ok(manager.from("mod_crm_accounts").select("id"))).toEqual([]);
    expect(
      names(await ok(manager.from("mod_crm_contacts").select("id"))),
    ).toEqual([ids.contactZ]);
    // The owner still sees the whole company set.
    expect(
      names(await ok(owner.from("mod_crm_accounts").select("id"))),
    ).toEqual([ids.clientX]);
    await ok(
      owner.rpc("mod_crm_set_partner_member_limits", {
        _partner_org: partnerOrg,
        _user: ids.manager,
        _accounts: [],
        _contacts: [],
      }),
    );
  });

  it("shows staff previewing a partner company only its records", async () => {
    await ok(staffDb.rpc("set_staff_member_preview", { _org: partnerOrg }));
    const accts = names(
      await ok(staffDb.from("mod_crm_accounts").select("id")),
    );
    expect(accts).toEqual([ids.clientX]);
    // Read/write: staff keep their own write access in the preview.
    const write = await ok<{ id: string }[]>(
      staffDb
        .from("mod_crm_contacts")
        .update({ title: "Lead buyer" })
        .eq("id", ids.contactX)
        .select("id"),
    );
    expect(names(write)).toEqual([ids.contactX]);
    await ok(staffDb.rpc("set_staff_member_preview", { _org: null }));
    const all = names(await ok(staffDb.from("mod_crm_accounts").select("id")));
    expect(all).toEqual(expect.arrayContaining([ids.clientX, ids.clientY]));
  });

  it("turns everything off with the CRM switch, and back on", async () => {
    await ok(staffDb.rpc("mod_crm_set_partners_enabled", { _on: false }));
    const p = await db(email("powner"));
    expect(await ok(p.from("mod_crm_accounts").select("id"))).toEqual([]);
    const access = await ok<boolean>(p.rpc("mod_crm_access_ok"));
    expect(access).toBe(false);
    await ok(staffDb.rpc("mod_crm_set_partners_enabled", { _on: true }));
    expect(names(await ok(p.from("mod_crm_accounts").select("id")))).toEqual([
      ids.clientX,
    ]);
  });

  it("gives a partner's MCP grant only their records and account tools", async () => {
    const p = await db(email("powner"));
    const base = {
      userId: ids.owner,
      principal: {
        kind: "partner",
        userId: ids.owner,
        role: "partner",
        permissions: { "mcp.use": "all" },
        partnerOrgId: partnerOrg,
      },
      cmsUser: { id: 1, roles: ["member"] },
      payload: {} as BasePayload,
      admin: typedAdmin,
      asCaller: () => p as unknown as ReturnType<ModMcpContext["asCaller"]>,
      callerAvailable: true,
      grant: undefined,
      origin: "https://app.test",
      host: {} as ModMcpContext["host"],
    } as unknown as ModMcpContext;
    const grant = await authorize(base);
    expect(grant).toMatchObject({
      kind: "partner",
      scopeId: scope,
      accountIds: [ids.clientX],
    });
    const visible = tools
      .filter((t) => !t.visible || t.visible(grant))
      .map((t) => t.name);
    expect(visible).toContain("crm_search");
    expect(visible).toContain("crm_get_account");
    for (const staffOnly of [
      "crm_convert_lead",
      "crm_set_member_role",
      "crm_update_settings",
      "crm_import",
      "crm_audit_log",
    ]) {
      expect(visible).not.toContain(staffOnly);
    }
    // Partners off → no CRM tools at all.
    await ok(staffDb.rpc("mod_crm_set_partners_enabled", { _on: false }));
    expect(await authorize(base)).toBeNull();
    await ok(staffDb.rpc("mod_crm_set_partners_enabled", { _on: true }));
  });

  it("only CRM admins flip the switch", async () => {
    const p = await db(email("powner"));
    const denied = await p.rpc("mod_crm_set_partners_enabled", { _on: false });
    expect(denied.error).not.toBeNull();
  });
});

describe("one role control", () => {
  it("derives staff CRM roles from Roles & Permissions", async () => {
    const author = await person("author", "author");
    const editor = await person("editor", "editor");
    const a = await db(author.email);
    const e = await db(editor.email);
    expect(await ok(a.rpc("mod_crm_role", { _scope: scope }))).toBe("rep");
    expect(await ok(e.rpc("mod_crm_role", { _scope: scope }))).toBe("manager");
    expect(await ok(staffDb.rpc("mod_crm_role", { _scope: scope }))).toBe(
      "admin",
    );
  });

  it("refuses company-CRM role overrides (they live in /admin now)", async () => {
    const viaStaff = await staffDb.rpc("mod_crm_set_member", {
      _scope: scope,
      _user: ids.staff,
      _role: "rep",
    });
    expect(viaStaff.error?.message ?? "").toMatch(
      /Roles & Permissions|role|admin/i,
    );
  });
});
