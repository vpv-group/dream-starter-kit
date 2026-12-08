/**
 * Dream CRM — database + RLS suite. Runs with the kit's `pnpm test:rls`
 * (tooling/rls-tests picks up modules/*\/tests/rls). Needs a local Supabase
 * with the CRM migrations applied.
 *
 * CRMs live in scopes: a kit workspace (Teams/Both mode) or a user's
 * personal CRM (Individuals mode, or no workspace). This suite builds one
 * workspace CRM, makes it the operator CRM (the one that receives product
 * sign-ups) and checks both modes' isolation.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  anonymousUser,
  createUser,
  signIn,
  admin as typedAdmin,
} from "@acme/rls-tests/helpers";

// The kit's generated types don't include module tables; use untyped clients.
const untyped = (c: unknown) => c as SupabaseClient;
const admin = untyped(typedAdmin);

const run = `${Date.now()}${Math.round(Math.random() * 1e4)}`;
const COMPANY = `crm${run}.test`;
const CUSTOMER = `cust${run}.test`;
const email = (tag: string, domain = COMPANY) => `${tag}-${run}@${domain}`;

// Every auth user this suite creates, deleted in afterAll. The suite shares
// its database with whatever runs next (CI runs `test:rls` then the web E2E
// on one stack), and leftover profiles break the kit's "first profile is
// staff" founder rule there.
const createdUserIds: string[] = [];

async function user(tag: string, domain = COMPANY) {
  const addr = email(tag, domain);
  const id = await createUser(addr);
  createdUserIds.push(id);
  return { id, email: addr, db: untyped(await signIn(addr)) };
}
type User = Awaited<ReturnType<typeof user>>;

afterAll(async () => {
  const failures: string[] = [];
  // The kit refuses to delete the sole owner of a workspace that has other
  // members (profiles_guard_delete), so drop the workspaces these users own
  // first. Deleting a workspace cascades its memberships.
  if (createdUserIds.length > 0) {
    const { data: owned, error } = await admin
      .from("memberships")
      .select("org_id")
      .in("user_id", createdUserIds)
      .eq("role", "owner");
    if (error) failures.push(`owned workspaces lookup: ${error.message}`);
    const orgIds = [
      ...new Set(((owned ?? []) as { org_id: string }[]).map((r) => r.org_id)),
    ];
    if (orgIds.length > 0) {
      const { error: orgError } = await admin
        .from("organizations")
        .delete()
        .in("id", orgIds);
      if (orgError) failures.push(`workspaces delete: ${orgError.message}`);
    }
  }
  for (const id of createdUserIds) {
    const { error } = await admin.auth.admin.deleteUser(id);
    // 404 = already gone (a test removed it); anything else is a leftover.
    if (error && error.status !== 404) failures.push(`${id}: ${error.message}`);
  }
  if (failures.length > 0) {
    throw new Error(`could not delete test users:\n${failures.join("\n")}`);
  }
});

/**
 * Company-CRM access comes from Roles & Permissions (CRM 1.7): give a staff
 * member the kit role that grants a CRM role — admin → Admin, manager →
 * Editor, rep → Author, read_only → a reader role made for these tests.
 */
async function setCrmRole(userId: string, crmRole: string) {
  let kitRole = { admin: "admin", manager: "editor", rep: "author" }[
    crmRole as "admin" | "manager" | "rep"
  ] as string | undefined;
  if (crmRole === "read_only") {
    const levels: Record<string, string> = {};
    for (const o of [
      "account",
      "contact",
      "lead",
      "opportunity",
      "case",
      "task",
      "event",
      "note",
    ]) {
      levels[`crm.${o}.create`] = "none";
      levels[`crm.${o}.edit`] = "none";
      levels[`crm.${o}.delete`] = "none";
    }
    const { error } = await admin.rpc("kit_define_role", {
      _key: "crm-test-reader",
      _label: "CRM test reader",
      _description: "Made by the CRM's RLS tests.",
      _kind: "staff",
      _based_on: "author",
      _levels: levels,
    });
    if (error) throw new Error(error.message);
    kitRole = "crm-test-reader";
  }
  const { error } = await admin.rpc("kit_set_user_role", {
    _user: userId,
    _role: kitRole,
  });
  if (error) throw new Error(error.message);
}

async function single<T = Record<string, unknown>>(
  q: PromiseLike<{ data: unknown; error: unknown }>,
): Promise<T> {
  const { data, error } = await q;
  if (error) throw error as Error;
  return data as T;
}

async function workspace(owner: User, name: string): Promise<string> {
  const slug = `${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${run}`.slice(
    0,
    40,
  );
  const ws = await single<{ id: string }>(
    owner.db.rpc("create_workspace", { _name: name, _slug: slug }),
  );
  return ws.id;
}

async function join(org: string, u: User, role = "member") {
  const { error } = await admin
    .from("memberships")
    .insert({ org_id: org, user_id: u.id, role });
  if (error) throw error as Error;
}

let org: string;
// The workspace's owner (not staff): its CRM is a plain workspace CRM until
// staff make it the company CRM.
let boss: User;
// Staff always work in the company CRM (1.1).
let staff: User;
let rep: User;
let rep2: User;
let viewer: User;

beforeAll(async () => {
  // Earlier runs may have left an operator CRM; this suite owns that role.
  await admin
    .from("mod_crm_settings")
    .update({ receives_signups: false })
    .eq("receives_signups", true);
  // These suites cover the per-workspace / personal CRMs of 1.0, which need
  // access "everyone"; the staff-only default is covered in access.test.ts.
  await admin
    .from("mod_crm_site")
    .update({ access: "everyone" })
    .eq("id", true);

  staff = await user("staff");
  await admin.from("profiles").update({ is_staff: true }).eq("id", staff.id);
  boss = await user("boss");
  org = await workspace(boss, `Company ${run}`);
  rep = await user("rep");
  rep2 = await user("rep2");
  viewer = await user("viewer");
  for (const u of [rep, rep2, viewer]) await join(org, u);
});

describe("scopes", () => {
  it("a personal CRM opens lazily, seeded, and is private", async () => {
    const solo = await user("solo", CUSTOMER);
    const other = await user("other", CUSTOMER);
    const st = await single<{
      scope_id: string;
      personal: boolean;
      role: string;
      created: boolean;
    }>(solo.db.rpc("mod_crm_ensure_scope", {}));
    expect(st).toMatchObject({
      scope_id: solo.id,
      personal: true,
      role: "admin",
      created: true,
    });
    const again = await single<{ created: boolean }>(
      solo.db.rpc("mod_crm_ensure_scope", {}),
    );
    expect(again.created).toBe(false);

    const stages = await single<{ value: string }[]>(
      solo.db
        .from("mod_crm_picklist_values")
        .select("value")
        .eq("scope_id", solo.id)
        .eq("field", "stage_name")
        .eq("is_active", true)
        .order("sort_order"),
    );
    expect(stages.map((x) => x.value)).toEqual([
      "Qualify",
      "Propose",
      "Negotiate",
      "Closed Won",
      "Closed Lost",
    ]);

    const acc = await single<{
      id: string;
      org_id: string | null;
      user_id: string;
    }>(
      solo.db
        .from("mod_crm_accounts")
        .insert({ scope_id: solo.id, name: "Solo Co" })
        .select("id, org_id, user_id")
        .single(),
    );
    expect(acc).toMatchObject({ org_id: null, user_id: solo.id });

    // Someone else can't read it, write into it, or open it.
    const read = await other.db
      .from("mod_crm_accounts")
      .select("id")
      .eq("id", acc.id);
    expect(read.data).toEqual([]);
    const write = await other.db
      .from("mod_crm_accounts")
      .insert({ scope_id: solo.id, name: "Intruder" });
    expect(write.error).not.toBeNull();
    await single(other.db.rpc("mod_crm_ensure_scope", {}));
    const settings = await other.db
      .from("mod_crm_settings")
      .select("scope_id")
      .eq("scope_id", solo.id);
    expect(settings.data).toEqual([]);
  });

  it("a workspace CRM opens for members only; owners/admins are CRM admins", async () => {
    const st = await single<{
      scope_id: string;
      role: string;
      personal: boolean;
    }>(boss.db.rpc("mod_crm_ensure_scope", { _org: org }));
    expect(st).toMatchObject({ scope_id: org, role: "admin", personal: false });
    const asRep = await single<{ role: string }>(
      rep.db.rpc("mod_crm_ensure_scope", { _org: org }),
    );
    expect(asRep.role).toBe("rep");

    const outsider = await user("outsider", CUSTOMER);
    const denied = await outsider.db.rpc("mod_crm_ensure_scope", { _org: org });
    expect(denied.error?.message).toMatch(/not a member/i);
    const peek = await outsider.db
      .from("mod_crm_settings")
      .select("scope_id")
      .eq("scope_id", org);
    expect(peek.data).toEqual([]);
  });

  it("members read settings; only workspace admins change them", async () => {
    const byRep = await rep.db
      .from("mod_crm_settings")
      .update({ currency_iso_code: "EUR" })
      .eq("scope_id", org)
      .select("scope_id");
    expect(byRep.data ?? []).toEqual([]);
    const ok = await boss.db
      .from("mod_crm_settings")
      .update({ currency_iso_code: "USD" })
      .eq("scope_id", org)
      .select("scope_id");
    expect(ok.data).toHaveLength(1);
    // Picklists likewise.
    const pick = await rep.db.from("mod_crm_picklist_values").insert({
      scope_id: org,
      object: "lead",
      field: "lead_source",
      value: "Rep source",
      label: "Rep source",
    });
    expect(pick.error).not.toBeNull();
  });

  it("CRM role overrides: members only, set by admins", async () => {
    const ok = await boss.db.rpc("mod_crm_set_member", {
      _scope: org,
      _user: viewer.id,
      _role: "read_only",
    });
    expect(ok.error).toBeNull();
    const asViewer = await single<{ role: string }>(
      viewer.db.rpc("mod_crm_ensure_scope", { _org: org }),
    );
    expect(asViewer.role).toBe("read_only");

    const ownerDowngrade = await boss.db.rpc("mod_crm_set_member", {
      _scope: org,
      _user: boss.id,
      _role: "rep",
    });
    expect(ownerDowngrade.error?.message).toMatch(/always CRM admins/i);
    const byRep = await rep.db.rpc("mod_crm_set_member", {
      _scope: org,
      _user: rep2.id,
      _role: "manager",
    });
    expect(byRep.error).not.toBeNull();

    const members = await single<{ user_id: string; role: string }[]>(
      rep.db.rpc("mod_crm_workspace_members", { _scope: org }),
    );
    expect(new Map(members.map((m) => [m.user_id, m.role]))).toEqual(
      new Map([
        [boss.id, "admin"],
        [rep.id, "rep"],
        [rep2.id, "rep"],
        [viewer.id, "read_only"],
      ]),
    );
  });

  it("leaving the workspace removes CRM access", async () => {
    const leaver = await user("leaver");
    await join(org, leaver);
    await single(
      boss.db
        .from("mod_crm_accounts")
        .insert({ scope_id: org, name: `Visible ${run}` }),
    );
    const before = await leaver.db
      .from("mod_crm_accounts")
      .select("id")
      .eq("scope_id", org);
    expect((before.data ?? []).length).toBeGreaterThan(0);
    await admin
      .from("memberships")
      .delete()
      .eq("org_id", org)
      .eq("user_id", leaver.id);
    const after = await leaver.db
      .from("mod_crm_accounts")
      .select("id")
      .eq("scope_id", org);
    expect(after.data).toEqual([]);
  });

  it("records can't point into, or move to, another CRM", async () => {
    const mine = await single<{ id: string }>(
      boss.db
        .from("mod_crm_accounts")
        .insert({ scope_id: org, name: `Scoped ${run}` })
        .select("id")
        .single(),
    );
    await single(boss.db.rpc("mod_crm_ensure_scope", {}));
    const personalAcc = await single<{ id: string }>(
      boss.db
        .from("mod_crm_accounts")
        .insert({ scope_id: boss.id, name: "Boss personal" })
        .select("id")
        .single(),
    );
    // A workspace contact can't reference the personal CRM's account.
    const cross = await boss.db.from("mod_crm_contacts").insert({
      scope_id: org,
      last_name: "Cross",
      account_id: personalAcc.id,
    });
    expect(cross.error?.code).toBe("23503");
    // And a row can't be moved between CRMs.
    const move = await boss.db
      .from("mod_crm_accounts")
      .update({ scope_id: boss.id })
      .eq("id", mine.id);
    expect(move.error?.message).toMatch(/another CRM/i);
  });

  it("staff land in the company CRM; staff who administer a CRM can move it; there is one", async () => {
    const byRep = await rep.db.rpc("mod_crm_set_operator_crm", {
      _scope: org,
      _sync_existing: false,
    });
    expect(byRep.error).not.toBeNull();
    // With no company CRM yet, the first staff member to open the CRM gets
    // one (their own), and it receives product sign-ups.
    const first = await single<{
      scope_id: string;
      company: boolean;
      role: string;
    }>(staff.db.rpc("mod_crm_ensure_scope", {}));
    expect(first).toMatchObject({
      scope_id: staff.id,
      company: true,
      role: "admin",
    });
    // A staff admin of the workspace moves it to the workspace CRM.
    await join(org, staff, "admin");
    const w = await staff.db.rpc("mod_crm_set_operator_crm", {
      _scope: org,
      _sync_existing: false,
    });
    expect(w.error).toBeNull();
    const ops = await single<
      { scope_id: string; employee_domains: string[] }[]
    >(
      admin
        .from("mod_crm_settings")
        .select("scope_id, employee_domains")
        .eq("receives_signups", true),
    );
    expect(ops).toEqual([{ scope_id: org, employee_domains: [COMPANY] }]);
    const now = await single<{ scope_id: string; company: boolean }>(
      staff.db.rpc("mod_crm_ensure_scope", { _org: org }),
    );
    expect(now).toMatchObject({ scope_id: org, company: true });
  });

  it("CRMs that aren't the operator receive no sign-ups", async () => {
    await user("quiet", CUSTOMER);
    const contacts = await single<unknown[]>(
      admin
        .from("mod_crm_contacts")
        .select("id")
        .eq("scope_id", boss.id)
        .not("linked_user_id", "is", null),
    );
    expect(contacts).toHaveLength(0);
  });
});

describe("sign-up sync", () => {
  it("every customer sign-up becomes a Contact with a signed-up event", async () => {
    const c = await user("buyer", CUSTOMER);
    const contact = await single<{ id: string; linked_user_id: string }>(
      admin
        .from("mod_crm_contacts")
        .select("id, linked_user_id, email, lead_source")
        .eq("linked_user_id", c.id)
        .single(),
    );
    expect(contact.linked_user_id).toBe(c.id);
    const events = await single<{ kind: string }[]>(
      admin
        .from("mod_crm_activity_events")
        .select("kind")
        .eq("contact_id", contact.id),
    );
    expect(events.map((e) => e.kind)).toContain("signed_up");

    // The customer can't see the CRM at all.
    const own = await c.db.from("mod_crm_contacts").select("id");
    expect(own.data).toEqual([]);
    const ws = await c.db
      .from("mod_crm_settings")
      .select("scope_id")
      .eq("scope_id", org);
    expect(ws.data).toEqual([]);
  });

  it("the operator's own people are never Contacts", async () => {
    // On an employee domain…
    const e1 = await user("employee1");
    // …or a member of the operator workspace, whatever their domain: once
    // they've joined, sign-up sync doesn't (re)create them.
    const e2 = await user("contractor", CUSTOMER);
    await join(org, e2);
    await admin
      .from("mod_crm_contacts")
      .delete()
      .eq("scope_id", org)
      .eq("linked_user_id", e2.id);
    await admin
      .from("profiles")
      .update({ display_name: "Contractor" })
      .eq("id", e2.id);
    for (const e of [e1, e2]) {
      const none = await single<unknown[]>(
        admin
          .from("mod_crm_contacts")
          .select("id")
          .eq("scope_id", org)
          .eq("linked_user_id", e.id),
      );
      expect(none).toHaveLength(0);
    }
    // The operator's own workspace is never an Account.
    const self = await single<unknown[]>(
      admin
        .from("mod_crm_accounts")
        .select("id")
        .eq("scope_id", org)
        .eq("linked_org_id", org),
    );
    expect(self).toHaveLength(0);
  });

  it("anonymous users are skipped and blocked", async (ctx) => {
    // Hosts may turn anonymous sign-ins off (enable_anonymous_sign_ins =
    // false); there is no anonymous user to test then.
    let anonClient: Awaited<ReturnType<typeof anonymousUser>>;
    try {
      anonClient = await anonymousUser();
    } catch (error) {
      if (/anonymous sign-ins are disabled/i.test(String(error))) {
        ctx.skip();
        return;
      }
      throw error;
    }
    const anon = untyped(anonClient);
    const { data: u } = await anon.auth.getUser();
    if (u.user) createdUserIds.push(u.user.id);
    const rows = await single<unknown[]>(
      admin
        .from("mod_crm_contacts")
        .select("id")
        .eq("linked_user_id", u.user?.id ?? ""),
    );
    expect(rows).toHaveLength(0);
    const read = await anon.from("mod_crm_accounts").select("id");
    expect(read.data ?? []).toEqual([]);
  });

  it("customer organizations become Accounts; memberships link the Contact", async () => {
    const owner = await user("founder", CUSTOMER);
    const custOrg = { id: await workspace(owner, `Customer Co ${run}`) };
    const account = await single<{ id: string; name: string }>(
      admin
        .from("mod_crm_accounts")
        .select("id, name")
        .eq("linked_org_id", custOrg.id)
        .single(),
    );
    expect(account.name).toBe(`Customer Co ${run}`);
    const contact = await single<{ id: string; account_id: string }>(
      admin
        .from("mod_crm_contacts")
        .select("id, account_id")
        .eq("linked_user_id", owner.id)
        .single(),
    );
    expect(contact.account_id).toBe(account.id);
    const assoc = await single<{ label: string }[]>(
      admin
        .from("mod_crm_associations")
        .select("label")
        .eq("from_id", contact.id)
        .eq("to_id", account.id),
    );
    expect(assoc.map((a) => a.label)).toEqual(["Owner"]);
  });

  it("logs auth emails (no links/codes) and one sign-in event per day", async () => {
    const c = await user("mailer", CUSTOMER);
    await admin.from("auth_events").insert([
      {
        user_id: c.id,
        email: c.email,
        action: "user_recovery_requested",
        category: "email",
        email_kind: "sign_in_or_recovery",
      },
      { user_id: c.id, action: "login", category: "session" },
      { user_id: c.id, action: "login", category: "session" },
    ]);
    const contact = await single<{ id: string; last_active_at: string }>(
      admin
        .from("mod_crm_contacts")
        .select("id, last_active_at")
        .eq("linked_user_id", c.id)
        .single(),
    );
    expect(contact.last_active_at).not.toBeNull();
    const mails = await single<
      { subject: string; source: string; text_body: string }[]
    >(
      admin
        .from("mod_crm_email_messages")
        .select("subject, source, text_body")
        .eq("contact_id", contact.id),
    );
    expect(mails.map((m) => m.subject)).toContain(
      "Sign-in link or password reset",
    );
    expect(mails.every((m) => m.source === "auth")).toBe(true);
    expect(mails.some((m) => /https?:|token/i.test(m.text_body))).toBe(false);
    const signIns = await single<unknown[]>(
      admin
        .from("mod_crm_activity_events")
        .select("id")
        .eq("contact_id", contact.id)
        .eq("kind", "signed_in"),
    );
    expect(signIns).toHaveLength(1);
  });

  it("notifications to a customer appear on their timeline", async () => {
    const c = await user("notified", CUSTOMER);
    await admin.from("mod_notifications").insert({
      user_id: c.id,
      type: "billing.receipt",
      title: "Your receipt",
      body: "Thanks for your payment",
      data: { url: "/billing" },
    });
    const contact = await single<{ id: string }>(
      admin
        .from("mod_crm_contacts")
        .select("id")
        .eq("linked_user_id", c.id)
        .single(),
    );
    const timeline = await single<{ kind: string; title: string }[]>(
      staff.db.rpc("mod_crm_timeline", {
        _object: "contact",
        _id: contact.id,
      }),
    );
    expect(timeline).toContainEqual(
      expect.objectContaining({ kind: "notification", title: "Your receipt" }),
    );
  });
});

describe("records, roles and visibility", () => {
  let accountId: string;

  it("reps create records; stamps and stage logic apply", async () => {
    const acc = await single<{ id: string; owner_id: string }>(
      rep.db
        .from("mod_crm_accounts")
        .insert({ scope_id: org, name: `Globex ${run}` })
        .select("id, owner_id")
        .single(),
    );
    accountId = acc.id;
    expect(acc.owner_id).toBe(rep.id);

    const opp = await single<{
      probability: number;
      forecast_category_name: string;
      expected_revenue: number;
      is_closed: boolean;
    }>(
      rep.db
        .from("mod_crm_opportunities")
        .insert({
          scope_id: org,
          name: "Globex deal",
          account_id: acc.id,
          amount: 1000,
          close_date: "2030-01-01",
          stage_name: "Propose",
        })
        .select("*")
        .single(),
    );
    expect(opp.probability).toBe(50);
    expect(opp.forecast_category_name).toBe("Best Case");
    expect(Number(opp.expected_revenue)).toBe(500);
    expect(opp.is_closed).toBe(false);
  });

  it("rejects picklist values that don't exist", async () => {
    const bad = await rep.db.from("mod_crm_opportunities").insert({
      scope_id: org,
      name: "Bad stage",
      close_date: "2030-01-01",
      stage_name: "Nope",
    });
    expect(bad.error?.message).toMatch(/not a valid value/);
  });

  it("reps can't set system fields", async () => {
    const r = await rep.db
      .from("mod_crm_contacts")
      .insert({
        scope_id: org,
        last_name: "Spoof",
        linked_user_id: rep2.id,
      })
      .select("linked_user_id")
      .single();
    expect(r.error).toBeNull();
    expect(
      (r.data as { linked_user_id: string | null }).linked_user_id,
    ).toBeNull();
  });

  it("read-only members read but can't write", async () => {
    const read = await single<unknown[]>(
      viewer.db.from("mod_crm_accounts").select("id").eq("id", accountId),
    );
    expect(read).toHaveLength(1);
    const write = await viewer.db
      .from("mod_crm_accounts")
      .insert({ scope_id: org, name: "Nope" });
    expect(write.error).not.toBeNull();
  });

  it("private visibility hides other reps' records", async () => {
    await staff.db
      .from("mod_crm_settings")
      .update({ visibility: { opportunity: "private" } })
      .eq("scope_id", org);
    const mine = await single<unknown[]>(
      rep.db.from("mod_crm_opportunities").select("id"),
    );
    const theirs = await single<unknown[]>(
      rep2.db.from("mod_crm_opportunities").select("id"),
    );
    expect(mine.length).toBeGreaterThan(0);
    expect(theirs).toHaveLength(0);
    const managerView = await single<unknown[]>(
      staff.db.from("mod_crm_opportunities").select("id"),
    );
    expect(managerView.length).toBeGreaterThan(0);
    await staff.db
      .from("mod_crm_settings")
      .update({ visibility: {} })
      .eq("scope_id", org);
  });

  it("tracks field history for tracked fields", async () => {
    await rep.db
      .from("mod_crm_accounts")
      .update({ type: "Prospect" })
      .eq("id", accountId);
    const h = await single<{ field: string; new_value: string }[]>(
      rep.db
        .from("mod_crm_field_history")
        .select("field, new_value")
        .eq("record_id", accountId),
    );
    expect(h).toContainEqual(
      expect.objectContaining({ field: "type", new_value: "Prospect" }),
    );
  });

  it("associates any record with any other record", async () => {
    const con = await single<{ id: string }>(
      rep.db
        .from("mod_crm_contacts")
        .insert({ scope_id: org, last_name: "Assoc" })
        .select("id")
        .single(),
    );
    const ok = await rep.db.from("mod_crm_associations").insert({
      scope_id: org,
      from_object: "contact",
      from_id: con.id,
      to_object: "account",
      to_id: accountId,
      label: "Decision Maker",
    });
    expect(ok.error).toBeNull();
    const missing = await rep.db.from("mod_crm_associations").insert({
      scope_id: org,
      from_object: "contact",
      from_id: con.id,
      to_object: "account",
      to_id: "00000000-0000-0000-0000-000000000001",
    });
    expect(missing.error).not.toBeNull();
  });
});

describe("RPCs", () => {
  it("converts a lead into account, contact and opportunity", async () => {
    const lead = await single<{ id: string }>(
      rep.db
        .from("mod_crm_leads")
        .insert({
          scope_id: org,
          first_name: "Ada",
          last_name: "Lovelace",
          company: `Engines ${run}`,
          email: `ada@engines${run}.test`,
          lead_source: "Web",
        })
        .select("id")
        .single(),
    );
    await rep.db.from("mod_crm_tasks").insert({
      scope_id: org,
      subject: "Call Ada",
      lead_id: lead.id,
    });
    const res = await single<{
      account_id: string;
      contact_id: string;
      opportunity_id: string;
    }>(rep.db.rpc("mod_crm_convert_lead", { _lead: lead.id }));
    expect(res.account_id).toBeTruthy();
    expect(res.opportunity_id).toBeTruthy();
    const converted = await single<{ is_converted: boolean; status: string }>(
      rep.db
        .from("mod_crm_leads")
        .select("is_converted, status")
        .eq("id", lead.id)
        .single(),
    );
    expect(converted).toEqual({ is_converted: true, status: "Qualified" });
    const tasks = await single<{ contact_id: string }[]>(
      rep.db
        .from("mod_crm_tasks")
        .select("contact_id")
        .eq("subject", "Call Ada"),
    );
    expect(tasks[0]?.contact_id).toBe(res.contact_id);

    const again = await rep.db.rpc("mod_crm_convert_lead", { _lead: lead.id });
    expect(again.error?.message).toMatch(/already converted/);
  });

  it("searches, builds the dashboard and runs reports", async () => {
    const hits = await single<{ object: string; title: string }[]>(
      rep.db.rpc("mod_crm_search", { _scope: org, _q: "globex" }),
    );
    expect(hits.some((h) => h.object === "account")).toBe(true);

    const dash = await single<{ pipeline: unknown[]; open_deals: unknown }>(
      rep.db.rpc("mod_crm_dashboard", {
        _scope: org,
        _from: "2020-01-01",
        _to: "2035-01-01",
      }),
    );
    expect(Array.isArray(dash.pipeline)).toBe(true);

    const report = await single<{ group1: string; value: number }[]>(
      rep.db.rpc("mod_crm_run_report", {
        _scope: org,
        _object: "opportunity",
        _group_by: ["stage_name"],
        _aggregate: "sum",
        _aggregate_field: "amount",
      }),
    );
    expect(report.length).toBeGreaterThan(0);

    const bad = await rep.db.rpc("mod_crm_run_report", {
      _scope: org,
      _object: "opportunity",
      _filters: [{ field: "amount; drop table x", op: "eq", value: "1" }],
    });
    expect(bad.error?.message).toMatch(/Unknown field/);
  });

  it("merges duplicate contacts", async () => {
    const [a, b] = await Promise.all(
      ["Dup A", "Dup B"].map((n) =>
        single<{ id: string }>(
          rep.db
            .from("mod_crm_contacts")
            .insert({ scope_id: org, last_name: n, email: `dup${run}@x.test` })
            .select("id")
            .single(),
        ),
      ),
    );
    if (!a || !b) throw new Error("setup");
    await rep.db
      .from("mod_crm_notes")
      .insert({ scope_id: org, title: "On B", contact_id: b.id });
    const merged = await rep.db.rpc("mod_crm_merge", {
      _object: "contact",
      _master: a.id,
      _losers: [b.id],
    });
    expect(merged.error).toBeNull();
    const note = await single<{ contact_id: string }>(
      rep.db
        .from("mod_crm_notes")
        .select("contact_id")
        .eq("title", "On B")
        .single(),
    );
    expect(note.contact_id).toBe(a.id);
    const loser = await single<{ deleted_at: string | null }>(
      admin
        .from("mod_crm_contacts")
        .select("deleted_at")
        .eq("id", b.id)
        .single(),
    );
    expect(loser.deleted_at).not.toBeNull();
  });

  it("deletes a person's data and doesn't recreate them", async () => {
    const c = await user("forgetme", CUSTOMER);
    const contact = await single<{ id: string }>(
      admin
        .from("mod_crm_contacts")
        .select("id")
        .eq("linked_user_id", c.id)
        .single(),
    );
    const byRep = await rep.db.rpc("mod_crm_delete_person", {
      _object: "contact",
      _id: contact.id,
    });
    expect(byRep.error).not.toBeNull();
    const ok = await staff.db.rpc("mod_crm_delete_person", {
      _object: "contact",
      _id: contact.id,
    });
    expect(ok.error).toBeNull();
    await admin
      .from("profiles")
      .update({ display_name: "Changed Name" })
      .eq("id", c.id);
    const rows = await single<unknown[]>(
      admin.from("mod_crm_contacts").select("id").eq("linked_user_id", c.id),
    );
    expect(rows).toHaveLength(0);
  });

  it("internal helpers refuse direct client calls", async () => {
    const r1 = await rep.db.rpc("mod_crm_ensure_contact", { _user: rep2.id });
    expect(r1.error).not.toBeNull();
    const r2 = await rep.db.rpc("mod_crm_sync_claim", {});
    expect(r2.error).not.toBeNull();
    const secrets = await rep.db.from("mod_crm_sync_secrets").select("*");
    expect(secrets.data ?? []).toEqual([]);
  });

  it("loads and removes sample data (admins only)", async () => {
    const denied = await rep.db.rpc("mod_crm_load_sample_data", {
      _scope: org,
    });
    expect(denied.error).not.toBeNull();
    const loaded = await staff.db.rpc("mod_crm_load_sample_data", {
      _scope: org,
    });
    expect(loaded.error).toBeNull();
    const n = await single<unknown[]>(
      staff.db
        .from("mod_crm_opportunities")
        .select("id")
        .eq("scope_id", org)
        .eq("is_sample", true),
    );
    expect(n.length).toBe(5);
    await staff.db.rpc("mod_crm_remove_sample_data", { _scope: org });
    const after = await single<unknown[]>(
      staff.db
        .from("mod_crm_accounts")
        .select("id")
        .eq("scope_id", org)
        .eq("is_sample", true),
    );
    expect(after).toHaveLength(0);
  });
});

describe("access: staff only (the 1.1 default)", () => {
  // `org` is the company CRM by now (it receives sign-ups); rep/viewer are
  // non-staff members of its workspace; boss owns it but isn't staff.
  let staff2: User;

  beforeAll(async () => {
    staff2 = await user("staff2", CUSTOMER);
    await admin.from("profiles").update({ is_staff: true }).eq("id", staff2.id);
  });

  it("only staff change who may use the CRM", async () => {
    const byRep = await rep.db.rpc("mod_crm_set_access", { _access: "staff" });
    expect(byRep.error?.message).toMatch(/only staff/i);
    const ok = await staff.db.rpc("mod_crm_set_access", { _access: "staff" });
    expect(ok.error).toBeNull();
    const site = await single<{ access: string }>(
      rep.db.from("mod_crm_site").select("access").single(),
    );
    expect(site.access).toBe("staff");
  });

  it("non-staff are locked out of every CRM, theirs included", async () => {
    const ok = await single<boolean>(rep.db.rpc("mod_crm_access_ok", {}));
    expect(ok).toBe(false);
    const open = await rep.db.rpc("mod_crm_ensure_scope", { _org: org });
    expect(open.error?.message).toMatch(/limited to staff/i);
    for (const u of [rep, boss]) {
      const accounts = await u.db
        .from("mod_crm_accounts")
        .select("id")
        .eq("scope_id", org);
      expect(accounts.data ?? []).toEqual([]);
      const settings = await u.db
        .from("mod_crm_settings")
        .select("scope_id")
        .eq("scope_id", org);
      expect(settings.data ?? []).toEqual([]);
    }
    const write = await rep.db
      .from("mod_crm_accounts")
      .insert({ scope_id: org, name: "Sneaky" });
    expect(write.error).not.toBeNull();
    // boss's own personal CRM is hidden too (kept, not deleted).
    const personal = await boss.db
      .from("mod_crm_accounts")
      .select("id")
      .eq("scope_id", boss.id);
    expect(personal.data ?? []).toEqual([]);
    const kept = await single<unknown[]>(
      admin.from("mod_crm_accounts").select("id").eq("scope_id", boss.id),
    );
    expect(kept.length).toBeGreaterThan(0);
  });

  it("all staff share the company CRM, workspace member or not", async () => {
    const ok = await single<boolean>(staff2.db.rpc("mod_crm_access_ok", {}));
    expect(ok).toBe(true);
    const st = await single<{
      scope_id: string;
      company: boolean;
      role: string;
    }>(staff2.db.rpc("mod_crm_ensure_scope", {}));
    expect(st).toMatchObject({ scope_id: org, company: true, role: "admin" });
    const acc = await single<{ id: string }>(
      staff2.db
        .from("mod_crm_accounts")
        .insert({ scope_id: org, name: `Shared ${run}` })
        .select("id")
        .single(),
    );
    const seen = await staff.db
      .from("mod_crm_accounts")
      .select("id")
      .eq("id", acc.id);
    expect(seen.data).toHaveLength(1);
    // Per-person rows belong to the staff member, not the CRM's owner.
    const viewed = await staff2.db.rpc("mod_crm_mark_viewed", {
      _scope: org,
      _object: "account",
      _id: acc.id,
    });
    expect(viewed.error).toBeNull();
    const members = await single<{ user_id: string; role: string }[]>(
      staff2.db.rpc("mod_crm_workspace_members", { _scope: org }),
    );
    const roles = new Map(members.map((m) => [m.user_id, m.role]));
    expect(roles.get(staff.id)).toBe("admin");
    expect(roles.get(staff2.id)).toBe("admin");
  });

  it("Roles & Permissions narrows staff in the company CRM (not mod_crm_set_member)", async () => {
    const set = await staff.db.rpc("mod_crm_set_member", {
      _scope: org,
      _user: staff2.id,
      _role: "read_only",
    });
    expect(set.error?.message).toMatch(/Roles & Permissions/);
    await setCrmRole(staff2.id, "read_only");
    const st = await single<{ role: string }>(
      staff2.db.rpc("mod_crm_ensure_scope", {}),
    );
    expect(st.role).toBe("read_only");
    const write = await staff2.db
      .from("mod_crm_accounts")
      .insert({ scope_id: org, name: "Read-only write" });
    expect(write.error).not.toBeNull();
    const settings = await staff2.db
      .from("mod_crm_settings")
      .update({ currency_iso_code: "GBP" })
      .eq("scope_id", org)
      .select("scope_id");
    expect(settings.data ?? []).toEqual([]);
  });

  it("sign-ups keep arriving in the company CRM", async () => {
    const c = await user("staffmode-buyer", CUSTOMER);
    const contact = await single<{ scope_id: string }>(
      admin
        .from("mod_crm_contacts")
        .select("scope_id")
        .eq("linked_user_id", c.id)
        .single(),
    );
    expect(contact.scope_id).toBe(org);
  });

  it("switching to everyone gives members their CRMs back", async () => {
    await single(staff.db.rpc("mod_crm_set_access", { _access: "everyone" }));
    const st = await single<{ role: string }>(
      rep.db.rpc("mod_crm_ensure_scope", { _org: org }),
    );
    expect(st.role).toBe("rep");
    const personal = await boss.db
      .from("mod_crm_accounts")
      .select("id")
      .eq("scope_id", boss.id);
    expect((personal.data ?? []).length).toBeGreaterThan(0);
    // Back to the default.
    await single(staff.db.rpc("mod_crm_set_access", { _access: "staff" }));
  });
});

describe("cases (1.2)", () => {
  // Access is back to the staff-only default; `org` is the company CRM.
  let buyer: User;
  let buyerOrg: string;
  let buyerContact: string;
  let buyerAccount: string;
  let caseId: string;

  beforeAll(async () => {
    buyer = await user("case-buyer", CUSTOMER);
    buyerOrg = await workspace(buyer, `Buyer Co ${run}`);
    const contact = await single<{ id: string; account_id: string | null }>(
      admin
        .from("mod_crm_contacts")
        .select("id, account_id")
        .eq("scope_id", org)
        .eq("linked_user_id", buyer.id)
        .single(),
    );
    buyerContact = contact.id;
    const account = await single<{ id: string }>(
      admin
        .from("mod_crm_accounts")
        .select("id")
        .eq("scope_id", org)
        .eq("linked_org_id", buyerOrg)
        .single(),
    );
    buyerAccount = account.id;
  });

  it("seeds case picklists for the company CRM", async () => {
    const values = await single<
      { field: string; value: string; is_closed: boolean }[]
    >(
      staff.db
        .from("mod_crm_picklist_values")
        .select("field, value, is_closed")
        .eq("scope_id", org)
        .eq("object", "case"),
    );
    const status = values.filter((v) => v.field === "status");
    expect(status.map((v) => v.value)).toEqual(
      expect.arrayContaining([
        "New",
        "Working",
        "Waiting on Customer",
        "Escalated",
        "Closed",
      ]),
    );
    expect(status.find((v) => v.value === "Closed")?.is_closed).toBe(true);
    expect(
      values.some((v) => v.field === "origin" && v.value === "Portal"),
    ).toBe(true);
  });

  it("numbers cases, defaults the account from the contact, derives closed fields", async () => {
    const a = await single<{
      id: string;
      case_number: string;
      status: string;
      account_id: string | null;
      is_closed: boolean;
      closed_date: string | null;
    }>(
      staff.db
        .from("mod_crm_cases")
        .insert({
          scope_id: org,
          subject: `Printer offline ${run}`,
          contact_id: buyerContact,
          labels: ["bug", "bug", " "],
        })
        .select(
          "id, case_number, status, account_id, is_closed, closed_date, labels",
        )
        .single(),
    );
    caseId = a.id;
    expect(a.case_number).toMatch(/^\d{8}$/);
    expect(a.status).toBe("New");
    expect(a.account_id).toBe(buyerAccount);
    expect(a.is_closed).toBe(false);
    expect(a).toMatchObject({ labels: ["bug"] });

    const b = await single<{ case_number: string }>(
      staff.db
        .from("mod_crm_cases")
        .insert({ scope_id: org, subject: `Second ${run}` })
        .select("case_number")
        .single(),
    );
    expect(Number(b.case_number)).toBe(Number(a.case_number) + 1);

    const closed = await single<{
      is_closed: boolean;
      closed_date: string | null;
      case_number: string;
    }>(
      staff.db
        .from("mod_crm_cases")
        .update({ status: "Closed", case_number: "99999999" })
        .eq("id", caseId)
        .select("is_closed, closed_date, case_number")
        .single(),
    );
    expect(closed.is_closed).toBe(true);
    expect(closed.closed_date).not.toBeNull();
    expect(closed.case_number).toBe(a.case_number);

    const reopened = await single<{
      is_closed: boolean;
      closed_date: string | null;
    }>(
      staff.db
        .from("mod_crm_cases")
        .update({ status: "Working" })
        .eq("id", caseId)
        .select("is_closed, closed_date")
        .single(),
    );
    expect(reopened).toEqual({ is_closed: false, closed_date: null });

    const bad = await staff.db
      .from("mod_crm_cases")
      .update({ status: "Nope" })
      .eq("id", caseId);
    expect(bad.error).not.toBeNull();
  });

  it("staff comment; clients can't claim another origin; the timeline shows them", async () => {
    const c = await single<{
      origin: string;
      is_published: boolean;
      created_by: string;
    }>(
      staff.db
        .from("mod_crm_case_comments")
        .insert({
          scope_id: org,
          case_id: caseId,
          comment_body: "We're on it.",
          is_published: true,
          origin: "portal",
        })
        .select("origin, is_published, created_by")
        .single(),
    );
    expect(c).toEqual({
      origin: "crm",
      is_published: true,
      created_by: staff.id,
    });
    await single(
      staff.db.from("mod_crm_case_comments").insert({
        scope_id: org,
        case_id: caseId,
        comment_body: "Internal: check the firmware.",
      }),
    );
    const timeline = await single<
      { kind: string; meta: { published: boolean } }[]
    >(staff.db.rpc("mod_crm_timeline", { _object: "case", _id: caseId }));
    const comments = timeline.filter((t) => t.kind === "case_comment");
    expect(comments).toHaveLength(2);
    expect(comments.map((t) => t.meta.published).sort()).toEqual([false, true]);
    const hits = await single<{ object: string; id: string }[]>(
      staff.db.rpc("mod_crm_search", { _scope: org, _q: "Printer offline" }),
    );
    expect(hits.some((h) => h.object === "case" && h.id === caseId)).toBe(true);
  });

  it("customers never read or write cases directly", async () => {
    const cases = await buyer.db
      .from("mod_crm_cases")
      .select("id")
      .eq("id", caseId);
    expect(cases.data ?? []).toEqual([]);
    const comments = await buyer.db
      .from("mod_crm_case_comments")
      .select("id")
      .eq("case_id", caseId);
    expect(comments.data ?? []).toEqual([]);
    const insert = await buyer.db
      .from("mod_crm_cases")
      .insert({ scope_id: org, subject: "Direct write" });
    expect(insert.error).not.toBeNull();
    const comment = await buyer.db.from("mod_crm_case_comments").insert({
      scope_id: org,
      case_id: caseId,
      comment_body: "Direct",
    });
    expect(comment.error).not.toBeNull();
  });

  it("customer identity: the caller's contact and accounts in the company CRM", async () => {
    const mine = await single<
      { scope_id: string; contact_id: string; account_ids: string[] }[]
    >(buyer.db.rpc("mod_crm_customer_identity", {}));
    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatchObject({ scope_id: org, contact_id: buyerContact });
    expect(mine[0]?.account_ids).toContain(buyerAccount);
    // Staff are employees, not contacts.
    const staffs = await single<unknown[]>(
      staff.db.rpc("mod_crm_customer_identity", {}),
    );
    expect(staffs).toEqual([]);
    // Hosts may turn anonymous sign-ins off (enable_anonymous_sign_ins =
    // false); there is no anonymous user to check then.
    let anonClient: Awaited<ReturnType<typeof anonymousUser>>;
    try {
      anonClient = await anonymousUser();
    } catch (error) {
      if (/anonymous sign-ins are disabled/i.test(String(error))) return;
      throw error;
    }
    const anon = untyped(anonClient);
    const { data: u } = await anon.auth.getUser();
    if (u.user) createdUserIds.push(u.user.id);
    const none = await anon.rpc("mod_crm_customer_identity", {});
    expect(none.data ?? []).toEqual([]);
  });

  it("assigning a case notifies the new owner through the notifications contract", async () => {
    // Owners are staff in the (staff-only) company CRM.
    const other = await user("case-agent", CUSTOMER);
    await admin.from("profiles").update({ is_staff: true }).eq("id", other.id);
    await single(
      staff.db
        .from("mod_crm_cases")
        .update({ owner_id: other.id })
        .eq("id", caseId),
    );
    const notes = await single<
      {
        category: string;
        url: string;
        entity_type: string;
        entity_id: string;
      }[]
    >(
      other.db
        .from("mod_notifications")
        .select("category, url, entity_type, entity_id")
        .eq("entity_id", caseId),
    );
    expect(notes).toEqual([
      {
        category: "crm.case.assigned",
        url: `/a/crm/cases/${caseId}`,
        entity_type: "case",
        entity_id: caseId,
      },
    ]);
    const cats = await single<{ key: string; audience: string }[]>(
      staff.db
        .from("mod_notifications_categories")
        .select("key, audience")
        .eq("module", "crm"),
    );
    expect(cats.map((c) => c.key).sort()).toEqual([
      "crm.case.assigned",
      "crm.record.assigned",
    ]);
  });

  it("record links: system code registers them, staff read them, customers can't", async () => {
    const reg = await admin.rpc("mod_crm_register_record_link", {
      _module: `rls-${run}`,
      _object: "contact",
      _label: "Portal access",
      _href_template: "/a/client-portal/staff/access?contact={id}",
    });
    expect(reg.error).toBeNull();
    const byClient = await staff.db.rpc("mod_crm_register_record_link", {
      _module: `rls-${run}`,
      _object: "contact",
      _label: "Hijack",
      _href_template: "/x",
    });
    expect(byClient.error?.code).toBe("42501");
    const seen = await single<{ label: string }[]>(
      staff.db
        .from("mod_crm_record_links")
        .select("label")
        .eq("module", `rls-${run}`),
    );
    expect(seen).toEqual([{ label: "Portal access" }]);
    const hidden = await buyer.db
      .from("mod_crm_record_links")
      .select("label")
      .eq("module", `rls-${run}`);
    expect(hidden.data ?? []).toEqual([]);
    const bad = await admin.rpc("mod_crm_register_record_link", {
      _module: `rls-${run}`,
      _object: "contact",
      _label: "Evil",
      _href_template: "//evil.example/{id}",
    });
    expect(bad.error).not.toBeNull();
    await single(
      admin.rpc("mod_crm_unregister_module", { _module: `rls-${run}` }),
    );
  });
});

describe("workspace ↔ Account (1.4)", () => {
  // `org` is the company CRM; `staff` is its admin.
  const SALES = `sales${run}.test`;
  const TWIN = `twin${run}.test`;

  async function accountOf(orgId: string) {
    return single<{ id: string; name: string }>(
      admin
        .from("mod_crm_accounts")
        .select("id, name")
        .eq("scope_id", org)
        .eq("linked_org_id", orgId)
        .single(),
    );
  }

  it("a client's new workspace adopts the one Account sales made for its domain", async () => {
    const sales = await single<{ id: string }>(
      staff.db
        .from("mod_crm_accounts")
        .insert({ scope_id: org, name: `Sales Co ${run}`, hs_domain: SALES })
        .select("id")
        .single(),
    );
    const founder = await user("adopter", SALES);
    const ws = await workspace(founder, `Adopter Co ${run}`);
    const linked = await accountOf(ws);
    expect(linked.id).toBe(sales.id);
    const atDomain = await single<unknown[]>(
      admin
        .from("mod_crm_accounts")
        .select("id")
        .eq("scope_id", org)
        .eq("hs_domain", SALES),
    );
    expect(atDomain).toHaveLength(1);
  });

  it("two Accounts at the same domain: no guessing, a new Account", async () => {
    for (const n of [1, 2]) {
      await single(
        staff.db
          .from("mod_crm_accounts")
          .insert({ scope_id: org, name: `Twin ${n} ${run}`, hs_domain: TWIN })
          .select("id")
          .single(),
      );
    }
    const founder = await user("twin", TWIN);
    const ws = await workspace(founder, `Twin Co ${run}`);
    const linked = await accountOf(ws);
    expect(linked.name).toBe(`Twin Co ${run}`);
  });

  it("a workspace staff set up (no owner yet) is a customer Account", async (ctx) => {
    const created = await staff.db.rpc("staff_create_workspace", {
      _name: `Staff Made ${run}`,
    });
    if (created.error?.code === "PGRST202") {
      ctx.skip(); // kit < 2.11
      return;
    }
    expect(created.error).toBeNull();
    const id = (created.data as { id: string }).id;
    const linked = await accountOf(id);
    expect(linked.name).toBe(`Staff Made ${run}`);
    await admin.from("organizations").delete().eq("id", id);
  });

  it("renaming a linked Account renames the workspace", async (ctx) => {
    const founder = await user("renamer", CUSTOMER);
    const ws = await workspace(founder, `Before ${run}`);
    const acc = await accountOf(ws);
    const upd = await staff.db
      .from("mod_crm_accounts")
      .update({ name: `After ${run}` })
      .eq("id", acc.id);
    expect(upd.error).toBeNull();
    const o = await single<{ name: string }>(
      admin.from("organizations").select("name").eq("id", ws).single(),
    );
    if (o.name === `Before ${run}`) {
      ctx.skip(); // kit < 2.11 has no staff_rename_workspace
      return;
    }
    expect(o.name).toBe(`After ${run}`);
  });

  it("a role change relabels the contact ↔ Account association", async () => {
    const founder = await user("roleowner", CUSTOMER);
    const ws = await workspace(founder, `Roles Co ${run}`);
    const mate = await user("rolemate", CUSTOMER);
    await join(ws, mate, "member");
    await admin
      .from("memberships")
      .update({ role: "admin" })
      .eq("org_id", ws)
      .eq("user_id", mate.id);
    const acc = await accountOf(ws);
    const contact = await single<{ id: string }>(
      admin
        .from("mod_crm_contacts")
        .select("id")
        .eq("scope_id", org)
        .eq("linked_user_id", mate.id)
        .single(),
    );
    const labels = await single<{ label: string }[]>(
      admin
        .from("mod_crm_associations")
        .select("label")
        .eq("from_id", contact.id)
        .eq("to_id", acc.id)
        .eq("source", "membership"),
    );
    expect(labels.map((l) => l.label)).toEqual(["Admin"]);
  });

  it("a case's Opportunity must belong to its Account", async () => {
    const a = await user("oppa", CUSTOMER);
    const wsA = await workspace(a, `Opp A ${run}`);
    const accA = await accountOf(wsA);
    const b = await user("oppb", CUSTOMER);
    const wsB = await workspace(b, `Opp B ${run}`);
    const accB = await accountOf(wsB);
    const opp = await single<{ id: string }>(
      staff.db
        .from("mod_crm_opportunities")
        .insert({
          scope_id: org,
          name: `Engagement ${run}`,
          account_id: accA.id,
          close_date: "2030-01-01",
          stage_name: "Propose",
        })
        .select("id")
        .single(),
    );

    // No account: takes the Opportunity's.
    const filled = await single<{ account_id: string }>(
      staff.db
        .from("mod_crm_cases")
        .insert({ scope_id: org, subject: "Via opp", opportunity_id: opp.id })
        .select("account_id")
        .single(),
    );
    expect(filled.account_id).toBe(accA.id);

    // Another account's Opportunity: refused.
    const bad = await staff.db.from("mod_crm_cases").insert({
      scope_id: org,
      subject: "Mismatch",
      account_id: accB.id,
      opportunity_id: opp.id,
    });
    expect(bad.error?.code).toBe("23514");
  });
});

describe("client tasks (1.5)", () => {
  // `org` is the company CRM (staff only since 1.1); `staff` is its admin.
  interface Flags {
    assigned_to_client: boolean;
    visible_to_client: boolean;
  }
  const flags = (id: string) =>
    single<Flags>(
      staff.db
        .from("mod_crm_tasks")
        .select("assigned_to_client, visible_to_client")
        .eq("id", id)
        .single(),
    );
  const task = (extra: Record<string, unknown> = {}) =>
    single<{ id: string }>(
      staff.db
        .from("mod_crm_tasks")
        .insert({ scope_id: org, subject: `Client task ${run}`, ...extra })
        .select("id")
        .single(),
    );

  it("both checkboxes default to unchecked", async () => {
    const t = await task();
    expect(await flags(t.id)).toEqual({
      assigned_to_client: false,
      visible_to_client: false,
    });
  });

  it("assigning to the client makes the task visible (insert and update)", async () => {
    const a = await task({ assigned_to_client: true });
    expect(await flags(a.id)).toEqual({
      assigned_to_client: true,
      visible_to_client: true,
    });

    const b = await task();
    await single(
      staff.db
        .from("mod_crm_tasks")
        .update({ assigned_to_client: true })
        .eq("id", b.id)
        .select("id"),
    );
    expect((await flags(b.id)).visible_to_client).toBe(true);

    // An assigned task can't be hidden while it stays assigned.
    await single(
      staff.db
        .from("mod_crm_tasks")
        .update({ visible_to_client: false })
        .eq("id", b.id)
        .select("id"),
    );
    expect((await flags(b.id)).visible_to_client).toBe(true);
  });

  it("a task can be visible without being assigned", async () => {
    const t = await task({ visible_to_client: true });
    expect(await flags(t.id)).toEqual({
      assigned_to_client: false,
      visible_to_client: true,
    });
  });
});

describe("security fixes (1.5.1)", () => {
  // `org` is the company CRM (staff only); `staff` is its admin and an admin
  // of its workspace; `boss` owns the workspace but isn't staff.
  let sRep: User;
  let sRep2: User;
  let sViewer: User;
  // Staff with a narrower CRM role who administer the company workspace:
  // the 001 "admins" policies used to match them.
  let demoted: User;

  const errCode = (r: { error: { code?: string } | null }) => r.error?.code;

  async function staffUser(tag: string, role: string) {
    const u = await user(tag);
    await admin.from("profiles").update({ is_staff: true }).eq("id", u.id);
    await setCrmRole(u.id, role);
    return u;
  }

  async function setAccess(access: "staff" | "everyone") {
    await single(staff.db.rpc("mod_crm_set_access", { _access: access }));
  }

  beforeAll(async () => {
    await setAccess("staff");
    sRep = await staffUser("sec-rep", "rep");
    sRep2 = await staffUser("sec-rep2", "rep");
    sViewer = await staffUser("sec-viewer", "read_only");
    demoted = await user("sec-demoted");
    await admin
      .from("profiles")
      .update({ is_staff: true })
      .eq("id", demoted.id);
    await join(org, demoted, "admin");
    await setCrmRole(demoted.id, "rep");
  });

  afterAll(async () => {
    await admin
      .from("mod_crm_settings")
      .update({ visibility: {} })
      .eq("scope_id", org);
    await admin.from("mod_crm_site").update({ access: "staff" }).eq("id", true);
  });

  it("#19 no client picks the company CRM; only staff change its settings", async () => {
    await setAccess("everyone");
    try {
      // A personal-CRM owner can't make their CRM the company CRM.
      const solo = await user("sec-solo", CUSTOMER);
      await single(solo.db.rpc("mod_crm_ensure_scope", {}));
      const grab = await solo.db
        .from("mod_crm_settings")
        .update({ receives_signups: true })
        .eq("scope_id", solo.id)
        .select("scope_id");
      expect(errCode(grab)).toBe("42501");
      // Their other settings still save.
      const own = await solo.db
        .from("mod_crm_settings")
        .update({ currency_iso_code: "EUR" })
        .eq("scope_id", solo.id)
        .select("scope_id");
      expect(own.error).toBeNull();
      expect(own.data).toHaveLength(1);

      // The (non-staff) owner of the company CRM's workspace is its CRM
      // admin in "everyone" mode, but can't change how sign-ups land.
      const byBoss = await boss.db
        .from("mod_crm_settings")
        .update({ employee_domains: [CUSTOMER] })
        .eq("scope_id", org)
        .select("scope_id");
      expect(errCode(byBoss)).toBe("42501");
      const off = await boss.db
        .from("mod_crm_settings")
        .update({ receives_signups: false })
        .eq("scope_id", org)
        .select("scope_id");
      expect(errCode(off)).toBe("42501");
    } finally {
      await setAccess("staff");
    }

    // Staff admins change settings, but receives_signups only through
    // mod_crm_set_operator_crm.
    const ok = await staff.db
      .from("mod_crm_settings")
      .update({ currency_iso_code: "USD" })
      .eq("scope_id", org)
      .select("scope_id");
    expect(ok.data).toHaveLength(1);
    const direct = await staff.db
      .from("mod_crm_settings")
      .update({ receives_signups: false })
      .eq("scope_id", org)
      .select("scope_id");
    expect(errCode(direct)).toBe("42501");
    const still = await single<{ receives_signups: boolean }>(
      admin
        .from("mod_crm_settings")
        .select("receives_signups")
        .eq("scope_id", org)
        .single(),
    );
    expect(still.receives_signups).toBe(true);
  });

  it("#19/#20 a demoted workspace admin can't write settings or config", async () => {
    const st = await single<{ role: string }>(
      demoted.db.rpc("mod_crm_ensure_scope", {}),
    );
    expect(st.role).toBe("rep");
    const settings = await demoted.db
      .from("mod_crm_settings")
      .update({ currency_iso_code: "GBP" })
      .eq("scope_id", org)
      .select("scope_id");
    expect(settings.data ?? []).toEqual([]);
    const pick = await demoted.db.from("mod_crm_picklist_values").insert({
      scope_id: org,
      object: "lead",
      field: "lead_source",
      value: `Demoted ${run}`,
      label: "Demoted",
    });
    expect(pick.error).not.toBeNull();
  });

  it("#20 nobody resets their own role override; writes go through mod_crm_set_member", async () => {
    const clear = await demoted.db
      .from("mod_crm_member_roles")
      .update({ role: null })
      .eq("scope_id", org)
      .eq("user_id", demoted.id)
      .select("user_id");
    expect(clear.data ?? []).toEqual([]);
    const del = await demoted.db
      .from("mod_crm_member_roles")
      .delete()
      .eq("scope_id", org)
      .eq("user_id", demoted.id)
      .select("user_id");
    expect(del.data ?? []).toEqual([]);
    const self = await demoted.db.rpc("mod_crm_set_member", {
      _scope: org,
      _user: demoted.id,
      _role: null,
    });
    expect(self.error).not.toBeNull();
    const st = await single<{ role: string }>(
      demoted.db.rpc("mod_crm_ensure_scope", {}),
    );
    expect(st.role).toBe("rep");

    // Not even a CRM admin writes the table directly.
    const ins = await staff.db
      .from("mod_crm_member_roles")
      .insert({ scope_id: org, user_id: sRep2.id, role: "manager" });
    expect(ins.error).not.toBeNull();
    const upd = await staff.db
      .from("mod_crm_member_roles")
      .update({ role: "manager" })
      .eq("scope_id", org)
      .eq("user_id", sRep2.id)
      .select("user_id");
    expect(upd.data ?? []).toEqual([]);
    // Company-CRM roles live in Roles & Permissions now (CRM 1.7).
    const viaRpc = await staff.db.rpc("mod_crm_set_member", {
      _scope: org,
      _user: sRep2.id,
      _role: "rep",
    });
    expect(viaRpc.error?.message).toMatch(/Roles & Permissions/);
  });

  it("#21 merge needs a duplicate and applies values as the caller", async () => {
    const contact = (n: string) =>
      single<{ id: string }>(
        sRep.db
          .from("mod_crm_contacts")
          .insert({ scope_id: org, last_name: `${n} ${run}` })
          .select("id")
          .single(),
      );
    const master = await contact("Merge master");
    const empty = await sRep.db.rpc("mod_crm_merge", {
      _object: "contact",
      _master: master.id,
      _losers: [],
    });
    expect(empty.error).not.toBeNull();
    const self = await sRep.db.rpc("mod_crm_merge", {
      _object: "contact",
      _master: master.id,
      _losers: [master.id],
      _values: { billing_plan: "Enterprise" },
    });
    expect(self.error).not.toBeNull();

    // System columns are refused outright…
    for (const values of [
      { owner_id: sRep2.id },
      { linked_user_id: sRep2.id },
      { scope_id: org },
      { not_a_column: 1 },
    ]) {
      const loser = await contact("Merge loser");
      const r = await sRep.db.rpc("mod_crm_merge", {
        _object: "contact",
        _master: master.id,
        _losers: [loser.id],
        _values: values,
      });
      expect([values, errCode(r)]).toEqual([values, "42501"]);
    }
    // …custom fields are validated…
    const l1 = await contact("Merge loser");
    const bad = await sRep.db.rpc("mod_crm_merge", {
      _object: "contact",
      _master: master.id,
      _losers: [l1.id],
      _values: { custom_fields: { Nope__c: 1 } },
    });
    expect(bad.error?.message).toMatch(/unknown custom field/i);
    // …protected fields keep their value, and ordinary fields apply.
    const ok = await sRep.db.rpc("mod_crm_merge", {
      _object: "contact",
      _master: master.id,
      _losers: [l1.id],
      _values: {
        title: "CTO",
        billing_plan: "Enterprise",
        signed_up_at: "2020-01-01T00:00:00Z",
        account_deleted: true,
      },
    });
    expect(ok.error).toBeNull();
    const after = await single<Record<string, unknown>>(
      admin
        .from("mod_crm_contacts")
        .select("title, billing_plan, signed_up_at, account_deleted, owner_id")
        .eq("id", master.id)
        .single(),
    );
    expect(after).toEqual({
      title: "CTO",
      billing_plan: null,
      signed_up_at: null,
      account_deleted: false,
      owner_id: sRep.id,
    });
  });

  it("#22 private records hide their history, events, email and timeline", async () => {
    await single(
      staff.db
        .from("mod_crm_settings")
        .update({ visibility: { opportunity: "private" } })
        .eq("scope_id", org)
        .select("scope_id"),
    );
    try {
      const opp = await single<{ id: string }>(
        sRep.db
          .from("mod_crm_opportunities")
          .insert({
            scope_id: org,
            name: `Secret deal ${run}`,
            close_date: "2030-01-01",
            stage_name: "Qualify",
            amount: 100,
          })
          .select("id")
          .single(),
      );
      await single(
        sRep.db
          .from("mod_crm_opportunities")
          .update({ amount: 250 })
          .eq("id", opp.id)
          .select("id"),
      );
      const logged = await sRep.db.rpc("mod_crm_log_event", {
        _scope: org,
        _kind: "call",
        _title: "Pricing call",
        _body: null,
        _url: null,
        _contact: null,
        _account: null,
        _lead: null,
        _source: "test",
        _source_id: `secret-${run}`,
        _opportunity: opp.id,
      });
      expect(logged.error).toBeNull();
      const mail = await admin.from("mod_crm_email_messages").insert({
        scope_id: org,
        subject: `Secret mail ${run}`,
        opportunity_id: opp.id,
      });
      expect(mail.error).toBeNull();

      const seen = async (u: User) => ({
        history: (
          await single<unknown[]>(
            u.db
              .from("mod_crm_field_history")
              .select("id")
              .eq("record_id", opp.id),
          )
        ).length,
        events: (
          await single<unknown[]>(
            u.db
              .from("mod_crm_activity_events")
              .select("id")
              .eq("opportunity_id", opp.id),
          )
        ).length,
        email: (
          await single<unknown[]>(
            u.db
              .from("mod_crm_email_messages")
              .select("id")
              .eq("opportunity_id", opp.id),
          )
        ).length,
        timeline: (
          await single<unknown[]>(
            u.db.rpc("mod_crm_timeline", {
              _object: "opportunity",
              _id: opp.id,
            }),
          )
        ).length,
      });
      const mine = await seen(sRep);
      expect(mine.history).toBeGreaterThan(0);
      expect(mine.events).toBe(1);
      expect(mine.email).toBe(1);
      expect(mine.timeline).toBeGreaterThan(0);
      expect(await seen(sRep2)).toEqual({
        history: 0,
        events: 0,
        email: 0,
        timeline: 0,
      });
      expect((await seen(staff)).events).toBe(1);

      // Nor can another rep post to its timeline.
      const post = await sRep2.db.rpc("mod_crm_log_event", {
        _scope: org,
        _kind: "call",
        _title: "Snoop",
        _body: null,
        _url: null,
        _contact: null,
        _account: null,
        _lead: null,
        _source: "test",
        _source_id: `snoop-${run}`,
        _opportunity: opp.id,
      });
      expect(errCode(post)).toBe("42501");
    } finally {
      await staff.db
        .from("mod_crm_settings")
        .update({ visibility: {} })
        .eq("scope_id", org);
    }

    // is_private works the same under public_rw.
    const priv = await single<{ id: string }>(
      sRep.db
        .from("mod_crm_opportunities")
        .insert({
          scope_id: org,
          name: `Private deal ${run}`,
          close_date: "2030-01-01",
          stage_name: "Qualify",
          is_private: true,
        })
        .select("id")
        .single(),
    );
    await sRep.db
      .from("mod_crm_opportunities")
      .update({ amount: 10 })
      .eq("id", priv.id);
    const theirs = await single<unknown[]>(
      sRep2.db
        .from("mod_crm_field_history")
        .select("id")
        .eq("record_id", priv.id),
    );
    expect(theirs).toEqual([]);
  });

  it("#23 binning and restoring a record needs the delete permission", async () => {
    const acc = await single<{ id: string }>(
      sRep.db
        .from("mod_crm_accounts")
        .insert({ scope_id: org, name: `Bin me ${run}` })
        .select("id")
        .single(),
    );
    // public_rw: another rep edits it, but can't bin it.
    const edit = await sRep2.db
      .from("mod_crm_accounts")
      .update({ phone: "555-0100" })
      .eq("id", acc.id)
      .select("id");
    expect(edit.data).toHaveLength(1);
    const bin = await sRep2.db
      .from("mod_crm_accounts")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", acc.id);
    expect(errCode(bin)).toBe("42501");
    // The owner can, and can restore it.
    const own = await sRep.db
      .from("mod_crm_accounts")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", acc.id);
    expect(own.error).toBeNull();
    const restore = await sRep.db
      .from("mod_crm_accounts")
      .update({ deleted_at: null })
      .eq("id", acc.id);
    expect(restore.error).toBeNull();
    // Admins bin anyone's.
    const byAdmin = await staff.db
      .from("mod_crm_accounts")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", acc.id);
    expect(byAdmin.error).toBeNull();
  });

  it("#24 merge moves cases; privacy delete and the purge remove them", async () => {
    const [master, loser] = await Promise.all(
      ["Case master", "Case loser"].map((n) =>
        single<{ id: string }>(
          staff.db
            .from("mod_crm_contacts")
            .insert({ scope_id: org, last_name: `${n} ${run}` })
            .select("id")
            .single(),
        ),
      ),
    );
    if (!master || !loser) throw new Error("setup");
    const kase = await single<{ id: string }>(
      staff.db
        .from("mod_crm_cases")
        .insert({
          scope_id: org,
          subject: `Merge case ${run}`,
          contact_id: loser.id,
        })
        .select("id")
        .single(),
    );
    await single(
      staff.db.rpc("mod_crm_merge", {
        _object: "contact",
        _master: master.id,
        _losers: [loser.id],
      }),
    );
    const moved = await single<{ contact_id: string }>(
      admin
        .from("mod_crm_cases")
        .select("contact_id")
        .eq("id", kase.id)
        .single(),
    );
    expect(moved.contact_id).toBe(master.id);

    const person = await single<{ id: string }>(
      staff.db
        .from("mod_crm_contacts")
        .insert({
          scope_id: org,
          last_name: `Forget ${run}`,
          email: `forget-${run}@${CUSTOMER}`,
        })
        .select("id")
        .single(),
    );
    const theirCase = await single<{ id: string }>(
      staff.db
        .from("mod_crm_cases")
        .insert({
          scope_id: org,
          subject: `Personal ${run}`,
          contact_id: person.id,
        })
        .select("id")
        .single(),
    );
    await single(
      staff.db
        .from("mod_crm_case_comments")
        .insert({
          scope_id: org,
          case_id: theirCase.id,
          comment_body: "My address is…",
        })
        .select("id"),
    );
    await single(
      staff.db.rpc("mod_crm_delete_person", {
        _object: "contact",
        _id: person.id,
      }),
    );
    const gone = await single<unknown[]>(
      admin.from("mod_crm_cases").select("id").eq("id", theirCase.id),
    );
    expect(gone).toEqual([]);
    const comments = await single<unknown[]>(
      admin
        .from("mod_crm_case_comments")
        .select("id")
        .eq("case_id", theirCase.id),
    );
    expect(comments).toEqual([]);

    const old = await single<{ id: string }>(
      staff.db
        .from("mod_crm_cases")
        .insert({ scope_id: org, subject: `Old binned ${run}` })
        .select("id")
        .single(),
    );
    await admin
      .from("mod_crm_cases")
      .update({ deleted_at: new Date(Date.now() - 31 * 864e5).toISOString() })
      .eq("id", old.id);
    const purged = await single<{ recycle_bin_cases: number }>(
      staff.db.rpc("mod_crm_purge", { _scope: org }),
    );
    expect(purged.recycle_bin_cases).toBeGreaterThan(0);
    const left = await single<unknown[]>(
      admin.from("mod_crm_cases").select("id").eq("id", old.id),
    );
    expect(left).toEqual([]);
  });

  it("#25 read-only members can't add timeline items or forge audit entries", async () => {
    const audits = async () => {
      const { count, error } = await admin
        .from("mod_crm_audit_log")
        .select("*", { count: "exact", head: true })
        .eq("scope_id", org);
      if (error) throw error as Error;
      return count ?? 0;
    };
    const before = await audits();

    const ev = await sViewer.db.rpc("mod_crm_log_event", {
      _scope: org,
      _kind: "call",
      _title: "Forged",
      _body: null,
      _url: null,
      _contact: null,
      _account: null,
      _lead: null,
      _source: "test",
      _source_id: `forged-${run}`,
    });
    expect(errCode(ev)).toBe("42501");

    for (const [who, action] of [
      [sViewer, "member.update"],
      [sViewer, "import"],
      [sRep, "record.merge"],
      [sRep, "privacy.delete_person"],
    ] as const) {
      const r = await who.db.rpc("mod_crm_audit", {
        _scope: org,
        _action: action,
        _details: {},
      });
      expect([action, errCode(r)]).toEqual([action, "42501"]);
    }
    expect(await audits()).toBe(before);

    // The browser's own entries still record.
    const exp = await sViewer.db.rpc("mod_crm_audit", {
      _scope: org,
      _action: "export.all",
      _details: { Account: 1 },
    });
    expect(exp.error).toBeNull();
    const imp = await sRep.db.rpc("mod_crm_audit", {
      _scope: org,
      _action: "import",
      _object: "account",
      _details: { created: 0 },
    });
    expect(imp.error).toBeNull();
    expect(await audits()).toBe(before + 2);
  });

  it("search treats % and _ literally and caps the result", async () => {
    for (const name of [`Wild${run} 5%`, `Wild${run} 5x`]) {
      await single(
        sRep.db
          .from("mod_crm_accounts")
          .insert({ scope_id: org, name })
          .select("id"),
      );
    }
    const search = (q: string, limit?: number) =>
      single<{ object: string; title: string }[]>(
        sRep.db.rpc("mod_crm_search", {
          _scope: org,
          _q: q,
          ...(limit ? { _limit: limit } : {}),
        }),
      );
    expect((await search(`wild${run} 5%`)).map((h) => h.title)).toEqual([
      `Wild${run} 5%`,
    ]);
    expect(await search(`wild${run} 5_`)).toEqual([]);

    await single(
      sRep.db
        .from("mod_crm_accounts")
        .insert(
          Array.from({ length: 12 }, (_, i) => ({
            scope_id: org,
            name: `Cap${run} ${i}`,
          })),
        )
        .select("id"),
    );
    const capped = await search(`cap${run}`, 1000);
    expect(capped.filter((h) => h.object === "account")).toHaveLength(10);
    const all = await search("", 1000);
    expect(all.length).toBeLessThanOrEqual(50);
  });
});
