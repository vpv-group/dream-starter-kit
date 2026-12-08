/**
 * SECURITY DEFINER functions vs. anonymous callers. Runs with the kit's
 * `pnpm test:rls`, like crm.test.ts.
 *
 * Every function in `public` is callable over the REST API
 * (POST /rest/v1/rpc/<fn>) by the `anon` role, and module SQL can't REVOKE.
 * The kit's own definer-guards suite flags definer functions whose body never
 * calls auth.uid()/auth.role()/auth.jwt(); CRM functions often check their
 * caller through a helper instead (mod_crm_internal(), mod_crm_role(),
 * mod_crm_can()), which that scan can't see. This suite:
 *
 *  1. reads the migrations and fails on any definer function with no auth.*
 *     call in its latest body that isn't on GUARDED_BY_HELPER below (so a new
 *     function must either check its caller or be reviewed onto the list);
 *  2. calls every listed function — and the ones 009_definer_guards.sql
 *     fixed — as `anon` and as a Supabase anonymous-user session against a
 *     real operator CRM, and checks each call is refused or returns nothing,
 *     with no row written.
 */
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  anonClient,
  anonymousUser,
  createUser,
  signIn,
  admin as typedAdmin,
} from "@acme/rls-tests/helpers";

const untyped = (c: unknown) => c as SupabaseClient;
const admin = untyped(typedAdmin);

const PREFIX = "mod_crm_";

/**
 * A fresh anonymous (Turnstile) user, or null when the app has anonymous
 * sign-ins turned off (future.dev does): then there's no anonymous session to
 * probe, and the refusal itself is the protection. The `anon` role is still
 * checked either way.
 */
async function anonymousUserOrNull() {
  return anonymousUser().catch((e: unknown) => {
    if ((e as { code?: string }).code === "anonymous_provider_disabled") {
      return null;
    }
    throw e;
  });
}

/**
 * Definer functions with no auth.* call of their own, each checked through a
 * helper that does. Every entry needs a CASES entry below, which proves it.
 */
const GUARDED_BY_HELPER: Record<string, string> = {
  mod_crm_backfill_cases: "mod_crm_internal()",
  mod_crm_backfill_signups:
    "mod_crm_sync_workspace() has no row for non-members; then mod_crm_internal() or mod_crm_can(admin)",
  mod_crm_delete_person: "mod_crm_can(scope, 'workspace', 'admin')",
  mod_crm_ensure_account: "mod_crm_internal()",
  mod_crm_ensure_contact: "mod_crm_internal()",
  mod_crm_link_membership: "mod_crm_internal()",
  mod_crm_merge_records:
    "mod_crm_can(write) on the master, mod_crm_can(delete) on each duplicate",
  mod_crm_purge: "mod_crm_internal() or mod_crm_can(admin)",
  mod_crm_refresh_billing:
    "returns 0 unless mod_crm_internal() or mod_crm_role()",
  mod_crm_register_connector: "mod_crm_internal()",
  mod_crm_register_record_link: "mod_crm_internal()",
  mod_crm_round_robin_next: "mod_crm_internal() or mod_crm_role()",
  mod_crm_seed_case_picklists: "mod_crm_internal()",
  mod_crm_seed_picklists: "mod_crm_internal()",
  mod_crm_set_member: "mod_crm_can(scope, 'workspace', 'admin')",
  mod_crm_staff_admin: "mod_crm_is_staff() and mod_crm_access_ok() (auth.uid)",
  mod_crm_staff_member: "mod_crm_is_staff() and mod_crm_access_ok() (auth.uid)",
  mod_crm_unregister_module: "mod_crm_internal()",
  mod_crm_workspace_members: "returns nothing unless mod_crm_role()",
};

// ---------------------------------------------------------------------------
// 1. Static: the latest definition of each function in the migrations.

interface FnDef {
  definer: boolean;
  trigger: boolean;
  body: string;
}

function latestDefinitions(): Map<string, FnDef> {
  const dir = fileURLToPath(
    new URL("../../supabase/migrations", import.meta.url),
  );
  const defs = new Map<string, FnDef>();
  const files = readdirSync(dir)
    .filter((f) => f.endsWith(".sql"))
    .sort();
  for (const file of files) {
    const sql = readFileSync(`${dir}/${file}`, "utf8");
    const events: { at: number; apply: () => void }[] = [];
    const create =
      /create\s+or\s+replace\s+function\s+public\.(\w+)\s*\(([\s\S]*?)\)\s*returns\s+([\s\S]*?)\bas\s+\$\$([\s\S]*?)\$\$/gi;
    for (const m of sql.matchAll(create)) {
      const [, name = "", , header = "", body = ""] = m;
      if (!name.startsWith(PREFIX)) continue;
      events.push({
        at: m.index,
        apply: () =>
          defs.set(name, {
            definer: /\bsecurity\s+definer\b/i.test(header),
            trigger: /^\s*trigger\b/i.test(header),
            body,
          }),
      });
    }
    const drop = /drop\s+function\s+(?:if\s+exists\s+)?public\.(\w+)/gi;
    for (const m of sql.matchAll(drop)) {
      const name = m[1] ?? "";
      events.push({ at: m.index, apply: () => defs.delete(name) });
    }
    events.sort((a, b) => a.at - b.at).forEach((e) => e.apply());
  }
  return defs;
}

const AUTH_CALL = /auth\.(uid|role|jwt)\s*\(/i;

describe("definer functions anon can call over the API", () => {
  const defs = latestDefinitions();
  const unguarded = [...defs]
    .filter(([, d]) => d.definer && !d.trigger && !AUTH_CALL.test(d.body))
    .map(([name]) => name)
    .sort();

  it("parses the migrations", () => {
    // Sanity: the scan found the CRM's definer functions.
    expect([...defs.values()].filter((d) => d.definer).length).toBeGreaterThan(
      40,
    );
  });

  it("check their caller, or are on the reviewed helper-guarded list", () => {
    expect(unguarded.filter((n) => !(n in GUARDED_BY_HELPER))).toEqual([]);
  });

  it("the helper-guarded list has no stale entries", () => {
    expect(
      Object.keys(GUARDED_BY_HELPER).filter((n) => !unguarded.includes(n)),
    ).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 2. Dynamic: call each one as anon and as an anonymous-user session.

const run = `${Date.now()}${Math.round(Math.random() * 1e4)}`;
const STAFF_DOMAIN = `guard${run}.test`;
const createdUserIds: string[] = [];

interface Fixture {
  scope: string;
  staffId: string;
  staffEmail: string;
  clientId: string;
  orgId: string;
  contactId: string;
}
let fx: Fixture;

type Expect = { refused: true } | { returns: unknown };
const refused: Expect = { refused: true };
const returns = (value: unknown): Expect => ({ returns: value });
const ZERO = "00000000-0000-0000-0000-000000000000";

/** Args + expected outcome for anonymous callers. */
const CASES: Record<string, { args: (f: Fixture) => object; expect: Expect }> =
  {
    // Guarded through a helper (GUARDED_BY_HELPER).
    mod_crm_backfill_cases: { args: () => ({}), expect: refused },
    mod_crm_backfill_signups: { args: () => ({}), expect: returns({}) },
    mod_crm_delete_person: {
      args: (f) => ({ _object: "contact", _id: f.contactId }),
      expect: refused,
    },
    // 1.6.0: checks auth.uid() itself (not helper-guarded); anon and
    // anonymous sessions are refused before any lookup.
    mod_crm_delete_case_comment: {
      args: () => ({ _comment: ZERO }),
      expect: refused,
    },
    mod_crm_ensure_account: {
      args: (f) => ({ _org: f.orgId }),
      expect: refused,
    },
    mod_crm_ensure_contact: {
      args: (f) => ({ _user: f.clientId }),
      expect: refused,
    },
    mod_crm_link_membership: {
      args: (f) => ({
        _org: f.orgId,
        _user: f.clientId,
        _role: "member",
        _at: null,
      }),
      expect: refused,
    },
    mod_crm_log_event: {
      args: (f) => ({
        _scope: f.scope,
        _kind: "probe",
        _title: "probe",
        _body: null,
        _url: null,
        _contact: f.contactId,
        _account: null,
        _lead: null,
        _source: "probe",
        _source_id: `probe-${run}`,
      }),
      expect: returns(null),
    },
    // An invoker function since 1.5.1; refused by mod_crm_merge_records.
    mod_crm_merge: {
      args: (f) => ({
        _object: "contact",
        _master: f.contactId,
        _losers: [ZERO],
      }),
      expect: refused,
    },
    mod_crm_merge_records: {
      args: (f) => ({
        _object: "contact",
        _master: f.contactId,
        _losers: [ZERO],
      }),
      expect: refused,
    },
    mod_crm_purge: { args: (f) => ({ _scope: f.scope }), expect: refused },
    mod_crm_refresh_billing: {
      args: (f) => ({ _scope: f.scope }),
      expect: returns(0),
    },
    mod_crm_register_connector: {
      args: () => ({ _slug: `probe-${run}`, _name: "Probe" }),
      expect: refused,
    },
    mod_crm_register_record_link: {
      args: () => ({
        _module: `probe-${run}`,
        _object: "contact",
        _label: "Probe",
        _href_template: "/x",
      }),
      expect: refused,
    },
    mod_crm_round_robin_next: {
      args: (f) => ({ _scope: f.scope }),
      expect: refused,
    },
    mod_crm_seed_case_picklists: {
      args: (f) => ({ _scope: f.scope }),
      expect: refused,
    },
    mod_crm_seed_picklists: {
      args: (f) => ({ _scope: f.scope }),
      expect: refused,
    },
    mod_crm_set_member: {
      args: (f) => ({ _scope: f.scope, _user: f.staffId, _role: "rep" }),
      expect: refused,
    },
    mod_crm_staff_admin: {
      args: (f) => ({ _scope: f.scope }),
      expect: returns(false),
    },
    mod_crm_staff_member: {
      args: (f) => ({ _scope: f.scope }),
      expect: returns(false),
    },
    mod_crm_unregister_module: {
      args: () => ({ _module: "crm" }),
      expect: refused,
    },
    mod_crm_workspace_members: {
      args: (f) => ({ _scope: f.scope }),
      expect: returns([]),
    },
    // Fixed by 009_definer_guards.sql — each answered anyone before.
    mod_crm_sync_workspace: {
      args: () => ({}),
      expect: returns(
        expect.objectContaining({ scope_id: null, employee_domains: null }),
      ),
    },
    mod_crm_company_scope: { args: () => ({}), expect: returns(null) },
    mod_crm_access_mode: { args: () => ({}), expect: returns(null) },
    mod_crm_scope_has_member: {
      args: (f) => ({ _scope: f.scope, _user: f.staffId }),
      expect: returns(false),
    },
    mod_crm_is_employee: {
      args: (f) => ({
        _scope: f.scope,
        _user: f.staffId,
        _email: f.staffEmail,
      }),
      expect: returns(false),
    },
    mod_crm_is_employee_email: {
      args: (f) => ({ _scope: f.scope, _email: f.staffEmail }),
      expect: returns(false),
    },
    mod_crm_log_sync_error: {
      args: () => ({ _source: "probe", _details: "anonymous caller" }),
      expect: refused,
    },
  };

async function single<T>(
  q: PromiseLike<{ data: unknown; error: unknown }>,
): Promise<T> {
  const { data, error } = await q;
  if (error) throw error as Error;
  return data as T;
}

async function rowCount(table: string, scope?: string): Promise<number> {
  let q = admin.from(table).select("*", { count: "exact", head: true });
  if (scope) q = q.eq("scope_id", scope);
  const { count, error } = await q;
  if (error) throw error as Error;
  return count ?? 0;
}

/** What an anonymous caller must not change. */
async function snapshot(f: Fixture) {
  return {
    settings: await single(
      admin
        .from("mod_crm_settings")
        .select("*")
        .eq("scope_id", f.scope)
        .single(),
    ),
    contact: await single(
      admin.from("mod_crm_contacts").select("*").eq("id", f.contactId).single(),
    ),
    syncErrors: await rowCount("mod_crm_sync_errors"),
    activity: await rowCount("mod_crm_activity_events", f.scope),
    audit: await rowCount("mod_crm_audit_log", f.scope),
    picklists: await rowCount("mod_crm_picklist_values", f.scope),
    memberRoles: await rowCount("mod_crm_member_roles", f.scope),
    contacts: await rowCount("mod_crm_contacts", f.scope),
    accounts: await rowCount("mod_crm_accounts", f.scope),
    connectors: await rowCount("mod_crm_connectors"),
    recordLinks: await rowCount("mod_crm_record_links"),
  };
}

let anonymous: SupabaseClient | null = null;

beforeAll(async () => {
  const staffEmail = `staff-${run}@${STAFF_DOMAIN}`;
  const staffId = await createUser(staffEmail);
  createdUserIds.push(staffId);
  await admin.from("profiles").update({ is_staff: true }).eq("id", staffId);
  const staff = untyped(await signIn(staffEmail));
  const st = await single<{ scope_id: string }>(
    staff.rpc("mod_crm_ensure_scope", {}),
  );

  const clientEmail = `client-${run}@cust${run}.test`;
  const clientId = await createUser(clientEmail);
  createdUserIds.push(clientId);
  const client = untyped(await signIn(clientEmail));
  const ws = await single<{ id: string }>(
    client.rpc("create_workspace", {
      _name: `Guard ${run}`,
      _slug: `guard-${run}`,
    }),
  );
  const contact = await single<{ id: string }>(
    admin
      .from("mod_crm_contacts")
      .select("id")
      .eq("scope_id", st.scope_id)
      .eq("linked_user_id", clientId)
      .single(),
  );
  fx = {
    scope: st.scope_id,
    staffId,
    staffEmail,
    clientId,
    orgId: ws.id,
    contactId: contact.id,
  };

  const anon = await anonymousUserOrNull();
  if (anon) {
    anonymous = untyped(anon);
    const { data } = await anonymous.auth.getUser();
    if (data.user) createdUserIds.push(data.user.id);
  }
});

afterAll(async () => {
  const { data: owned } = await admin
    .from("memberships")
    .select("org_id")
    .in("user_id", createdUserIds)
    .eq("role", "owner");
  const orgIds = [
    ...new Set(((owned ?? []) as { org_id: string }[]).map((r) => r.org_id)),
  ];
  if (orgIds.length > 0)
    await admin.from("organizations").delete().in("id", orgIds);
  for (const id of createdUserIds) await admin.auth.admin.deleteUser(id);
});

describe("anonymous callers get nothing from CRM definer functions", () => {
  it("every helper-guarded function has a case", () => {
    expect(Object.keys(GUARDED_BY_HELPER).filter((n) => !(n in CASES))).toEqual(
      [],
    );
  });

  for (const who of ["anon", "anonymous user"] as const) {
    it(`as ${who}: refused or empty, and nothing written`, async (ctx) => {
      const db = who === "anon" ? untyped(anonClient()) : anonymous;
      // Anonymous sign-ins are off in this app: nothing to probe.
      if (!db) {
        ctx.skip();
        return;
      }
      const before = await snapshot(fx);
      const outcomes: Record<string, unknown> = {};
      const expected: Record<string, unknown> = {};
      for (const [fn, c] of Object.entries(CASES)) {
        const { data, error } = (await db.rpc(fn, c.args(fx))) as {
          data: unknown;
          error: { code: string; message: string } | null;
        };
        if ("refused" in c.expect) {
          outcomes[fn] = error ? `error ${error.code}` : { data };
          expected[fn] = "error 42501";
        } else {
          outcomes[fn] = error ? `error ${error.code}: ${error.message}` : data;
          expected[fn] = c.expect.returns;
        }
      }
      expect(outcomes).toEqual(expected);
      expect(await snapshot(fx)).toEqual(before);
    });
  }

  it("a signed-in outsider can't probe the operator CRM either", async () => {
    const email = `outsider-${run}@out${run}.test`;
    const id = await createUser(email);
    createdUserIds.push(id);
    const db = untyped(await signIn(email));
    const sync = await single<{ scope_id: string | null }>(
      db.rpc("mod_crm_sync_workspace", {}),
    );
    expect(sync.scope_id).toBeNull();
    for (const [fn, args] of [
      ["mod_crm_scope_has_member", { _scope: fx.scope, _user: fx.staffId }],
      [
        "mod_crm_is_employee",
        { _scope: fx.scope, _user: fx.staffId, _email: fx.staffEmail },
      ],
      [
        "mod_crm_is_employee_email",
        { _scope: fx.scope, _email: fx.staffEmail },
      ],
    ] as const) {
      const r = await db.rpc(fn, args);
      expect([fn, r.error, r.data]).toEqual([fn, null, false]);
    }
    const write = await db.rpc("mod_crm_log_sync_error", {
      _source: "x",
      _details: "x",
    });
    expect(write.error?.code).toBe("42501");
  });

  it("CRM members still get answers", async () => {
    const staff = untyped(await signIn(fx.staffEmail));
    const sync = await single<{ scope_id: string }>(
      staff.rpc("mod_crm_sync_workspace", {}),
    );
    expect(sync.scope_id).toBe(fx.scope);
    expect(
      await single<boolean>(
        staff.rpc("mod_crm_scope_has_member", {
          _scope: fx.scope,
          _user: fx.staffId,
        }),
      ),
    ).toBe(true);
    expect(
      await single<boolean>(
        staff.rpc("mod_crm_staff_member", { _scope: fx.scope }),
      ),
    ).toBe(true);
  });
});
