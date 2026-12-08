/**
 * Client Portal 0.6 — Partners (017_partners.sql). A partner works the team
 * side for their partner company's assigned accounts only: their threads
 * (no internal notes without the permission), team replies, their quotes
 * (drafts editable), and they are never a client. Runs with the kit's
 * `pnpm test:rls`; needs CRM ≥ 1.7.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  createUser,
  signIn,
  admin as typedAdmin,
} from "@acme/rls-tests/helpers";

const untyped = (c: unknown) => c as SupabaseClient;
const admin = untyped(typedAdmin);
const run = `${Date.now()}${Math.round(Math.random() * 1e4)}`;
const email = (tag: string) => `${tag}-${run}@portalpartners${run}.test`;
const created: string[] = [];
const ids: Record<string, string> = {};
let scope = "";
let org = "";
let staffDb: SupabaseClient;
let wasEnabled = false;

async function ok<T>(
  q: PromiseLike<{ data: unknown; error: { message: string } | null }>,
): Promise<T> {
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return data as T;
}

async function person(tag: string, role?: string) {
  const addr = email(tag);
  const id = await createUser(addr);
  created.push(id);
  if (role) {
    await ok(admin.rpc("kit_set_user_role", { _user: id, _role: role }));
  }
  return { id, email: addr };
}

const insertRow = async (
  db: SupabaseClient,
  table: string,
  row: Record<string, unknown>,
) =>
  (await ok<{ id: string }>(db.from(table).insert(row).select("id").single()))
    .id;

beforeAll(async () => {
  const staff = await person("staff", "admin");
  const partner = await person("partner");
  ids.staff = staff.id;
  ids.partner = partner.id;
  staffDb = untyped(await signIn(staff.email));
  const site = await ok<{ partners_enabled: boolean }[]>(
    admin.from("mod_crm_site").select("partners_enabled"),
  );
  wasEnabled = site[0]?.partners_enabled ?? false;
  await ok(staffDb.rpc("mod_crm_set_partners_enabled", { _on: true }));
  scope = (
    await ok<{ scope_id: string }>(staffDb.rpc("mod_crm_ensure_scope", {}))
  ).scope_id;

  ids.partnerAcct = await insertRow(staffDb, "mod_crm_accounts", {
    scope_id: scope,
    name: `Portal Partner ${run}`,
  });
  ids.x = await insertRow(staffDb, "mod_crm_accounts", {
    scope_id: scope,
    name: `Portal X ${run}`,
  });
  ids.y = await insertRow(staffDb, "mod_crm_accounts", {
    scope_id: scope,
    name: `Portal Y ${run}`,
  });
  ids.cx = await insertRow(staffDb, "mod_crm_contacts", {
    scope_id: scope,
    last_name: "Xena",
    account_id: ids.x,
  });
  ids.cy = await insertRow(staffDb, "mod_crm_contacts", {
    scope_id: scope,
    last_name: "Yves",
    account_id: ids.y,
  });
  org = await ok<string>(
    staffDb.rpc("mod_crm_make_partner", { _account: ids.partnerAcct }),
  );
  await ok(
    staffDb.rpc("mod_crm_assign_partner", {
      _partner_org: org,
      _account: ids.x,
    }),
  );
  await ok(
    admin
      .from("memberships")
      .insert({ org_id: org, user_id: partner.id, role: "owner" }),
  );

  ids.tx = await insertRow(staffDb, "mod_client_portal_threads", {
    scope_id: scope,
    account_id: ids.x,
    contact_id: ids.cx,
    subject: `X question ${run}`,
  });
  ids.ty = await insertRow(staffDb, "mod_client_portal_threads", {
    scope_id: scope,
    account_id: ids.y,
    contact_id: ids.cy,
    subject: `Y question ${run}`,
  });
  await ok(
    staffDb
      .from("mod_client_portal_messages")
      .insert({ thread_id: ids.tx, body: "Team-only note", is_internal: true }),
  );
  await ok(
    staffDb
      .from("mod_client_portal_messages")
      .insert({ thread_id: ids.tx, body: "Hello from the team" }),
  );
  ids.qx = await insertRow(staffDb, "mod_client_portal_quotes", {
    scope_id: scope,
    account_id: ids.x,
    contact_id: ids.cx,
    title: "X quote",
  });
  ids.qy = await insertRow(staffDb, "mod_client_portal_quotes", {
    scope_id: scope,
    account_id: ids.y,
    contact_id: ids.cy,
    title: "Y quote",
  });
});

afterAll(async () => {
  await admin
    .from("mod_crm_site")
    .update({ partners_enabled: wasEnabled })
    .eq("id", true);
  await admin
    .from("mod_client_portal_threads")
    .delete()
    .in("id", [ids.tx, ids.ty].filter(Boolean));
  await admin
    .from("mod_client_portal_quotes")
    .delete()
    .in("id", [ids.qx, ids.qy].filter(Boolean));
  if (org) await admin.from("organizations").delete().eq("id", org);
  await admin
    .from("mod_crm_accounts")
    .delete()
    .in("id", [ids.partnerAcct, ids.x, ids.y].filter(Boolean));
  for (const id of created) await admin.auth.admin.deleteUser(id);
});

const idsOf = (rows: { id: string }[]) => rows.map((r) => r.id);

describe("partners in the client portal", () => {
  it("shows a partner their accounts' threads, without internal notes", async () => {
    const p = untyped(await signIn(email("partner")));
    const threads = await ok<{ id: string }[]>(
      p
        .from("mod_client_portal_threads")
        .select("id")
        .in("id", [ids.tx, ids.ty]),
    );
    expect(idsOf(threads)).toEqual([ids.tx]);
    const messages = await ok<{ body: string }[]>(
      p
        .from("mod_client_portal_messages")
        .select("body")
        .eq("thread_id", ids.tx),
    );
    expect(messages.map((m) => m.body)).toEqual(["Hello from the team"]);
  });

  it("lets a partner reply as the team, only on their threads", async () => {
    const p = untyped(await signIn(email("partner")));
    const reply = await ok<{ author_kind: string; is_internal: boolean }>(
      p
        .from("mod_client_portal_messages")
        .insert({ thread_id: ids.tx, body: "On it", is_internal: true })
        .select("author_kind, is_internal")
        .single(),
    );
    // Partner role has no internal notes by default.
    expect(reply).toEqual({ author_kind: "staff", is_internal: false });
    const elsewhere = await p
      .from("mod_client_portal_messages")
      .insert({ thread_id: ids.ty, body: "Not mine" });
    expect(elsewhere.error).not.toBeNull();
  });

  it("shows a partner their accounts' quotes and lets them edit drafts", async () => {
    const p = untyped(await signIn(email("partner")));
    const quotes = await ok<{ id: string }[]>(
      p
        .from("mod_client_portal_quotes")
        .select("id")
        .in("id", [ids.qx, ids.qy]),
    );
    expect(idsOf(quotes)).toEqual([ids.qx]);
    const edited = await ok<{ id: string }[]>(
      p
        .from("mod_client_portal_quotes")
        .update({ title: "X quote v2" })
        .eq("id", ids.qx)
        .select("id"),
    );
    expect(idsOf(edited)).toEqual([ids.qx]);
    const other = await ok<{ id: string }[]>(
      p
        .from("mod_client_portal_quotes")
        .update({ title: "Hijack" })
        .eq("id", ids.qy)
        .select("id"),
    );
    expect(other).toEqual([]);
  });

  it("never makes a partner a client", async () => {
    const p = untyped(await signIn(email("partner")));
    const identity = await ok<unknown[]>(p.rpc("mod_client_portal_identity"));
    expect(identity).toEqual([]);
    const who = await ok<{ is_partner: boolean }>(
      p.rpc("mod_client_portal_partner"),
    );
    expect(who.is_partner).toBe(true);
  });

  it("narrows staff previewing the partner to its accounts", async () => {
    await ok(staffDb.rpc("set_staff_member_preview", { _org: org }));
    const threads = await ok<{ id: string }[]>(
      staffDb
        .from("mod_client_portal_threads")
        .select("id")
        .in("id", [ids.tx, ids.ty]),
    );
    expect(idsOf(threads)).toEqual([ids.tx]);
    await ok(staffDb.rpc("set_staff_member_preview", { _org: null }));
  });

  it("shows partners nothing while Partners are off", async () => {
    await ok(staffDb.rpc("mod_crm_set_partners_enabled", { _on: false }));
    const p = untyped(await signIn(email("partner")));
    const threads = await ok<{ id: string }[]>(
      p.from("mod_client_portal_threads").select("id").eq("id", ids.tx),
    );
    expect(threads).toEqual([]);
    await ok(staffDb.rpc("mod_crm_set_partners_enabled", { _on: true }));
  });
});
