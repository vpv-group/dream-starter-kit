/**
 * SECURITY DEFINER functions vs. anonymous callers. Runs with the kit's
 * `pnpm test:rls`, like portal.test.ts.
 *
 * Every function in `public` is callable over the REST API
 * (POST /rest/v1/rpc/<fn>) by the `anon` role, and module SQL can't REVOKE.
 * The kit's own definer-guards suite flags definer functions whose body never
 * calls auth.uid()/auth.role()/auth.jwt(); portal functions often check their
 * caller through a helper instead (mod_client_portal_assert_client(),
 * _is_staff(), _internal(), _identity()), which that scan can't see. This
 * suite:
 *
 *  1. reads the migrations and fails on any definer function with no auth.*
 *     call in its latest body that isn't on GUARDED_BY_HELPER below (so a new
 *     function must either check its caller or be reviewed onto the list);
 *  2. calls every listed function — and the ones 008_definer_guards.sql
 *     fixed — as `anon` and as a Supabase anonymous-user session against a
 *     real portal (company CRM, an enabled client account, a ticket), and
 *     checks each call is refused or returns nothing, with no row written.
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

const PREFIX = "mod_client_portal_";

/**
 * Definer functions with no auth.* call of their own, each checked through a
 * helper that does. Every entry needs a CASES entry below, which proves it.
 */
const GUARDED_BY_HELPER: Record<string, string> = {
  mod_client_portal_account_name:
    "_is_staff() or the account is in _identity()",
  mod_client_portal_add_case_comment: "_assert_client()",
  mod_client_portal_after_client_reply: "_internal()",
  mod_client_portal_assert_client: "raises unless _identity() has a row",
  mod_client_portal_can_see: "_is_staff() or _identity()",
  mod_client_portal_case: "_assert_client(), or _staff_sees_case() (014)",
  mod_client_portal_cases: "_assert_client(), or _is_staff() (014)",
  mod_client_portal_contact_name: "_can_see()",
  mod_client_portal_create_case: "_assert_client()",
  mod_client_portal_crm_internal:
    "_internal(), a trigger, or the portal flag its own definer functions set",
  mod_client_portal_respond_quote: "_assert_client()",
  mod_client_portal_set_account: "_is_staff()",
  mod_client_portal_set_case_open: "_assert_client()",
  mod_client_portal_set_contact: "_is_staff()",
  mod_client_portal_status_view:
    "no check needed: returns the display label of a status name, no records",
  mod_client_portal_submit_form: "_assert_client()",
  mod_client_portal_thread_to_case: "_is_staff()",
  mod_client_portal_create_client_workspace: "_is_staff()",
  mod_client_portal_create_opportunity_project: "_is_staff()",
  mod_client_portal_consistency: "_is_staff()",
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
    // Sanity: the scan found the portal's definer functions.
    expect([...defs.values()].filter((d) => d.definer).length).toBeGreaterThan(
      30,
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
const createdUserIds: string[] = [];

interface Fixture {
  scope: string;
  staffId: string;
  staffEmail: string;
  accountId: string;
  contactId: string;
  caseId: string;
  caseRow: Record<string, unknown>;
  replyAddress: string;
}
let fx: Fixture;
let originalSite: Record<string, unknown>;

type Expect = { refused: true } | { returns: unknown };
const refused: Expect = { refused: true };
const returns = (value: unknown): Expect => ({ returns: value });
const ZERO = "00000000-0000-0000-0000-000000000000";

/** Args + expected outcome for anonymous callers. */
const CASES: Record<string, { args: (f: Fixture) => object; expect: Expect }> =
  {
    // Guarded through a helper (GUARDED_BY_HELPER).
    mod_client_portal_access_ok: { args: () => ({}), expect: returns(false) },
    mod_client_portal_account_name: {
      args: (f) => ({ _account: f.accountId }),
      expect: returns(null),
    },
    mod_client_portal_add_case_comment: {
      args: (f) => ({ _case: f.caseId, _body: "probe" }),
      expect: refused,
    },
    mod_client_portal_after_client_reply: {
      args: (f) => ({ _case: f.caseId }),
      expect: refused,
    },
    mod_client_portal_assert_client: { args: () => ({}), expect: refused },
    mod_client_portal_can_see: {
      args: (f) => ({ _contact: f.contactId, _account: f.accountId }),
      expect: returns(false),
    },
    mod_client_portal_case: {
      args: (f) => ({ _id: f.caseId }),
      expect: refused,
    },
    mod_client_portal_cases: {
      args: () => ({ _filter: "all" }),
      expect: refused,
    },
    // 016: check auth.uid() themselves; listed to prove anonymous callers
    // are refused.
    mod_client_portal_tasks: {
      args: () => ({ _scope: "all", _filter: "all" }),
      expect: refused,
    },
    mod_client_portal_complete_task: {
      args: () => ({ _id: ZERO }),
      expect: refused,
    },
    mod_client_portal_contact_name: {
      args: (f) => ({ _contact: f.contactId }),
      expect: returns(null),
    },
    mod_client_portal_create_case: {
      args: () => ({ _subject: "probe ticket" }),
      expect: refused,
    },
    mod_client_portal_crm_internal: {
      args: () => ({ _on: true }),
      expect: refused,
    },
    mod_client_portal_identity: { args: () => ({}), expect: returns([]) },
    mod_client_portal_respond_quote: {
      args: () => ({ _quote: ZERO, _accept: true, _name: "Probe" }),
      expect: refused,
    },
    mod_client_portal_set_account: {
      args: (f) => ({ _account: f.accountId, _enabled: false }),
      expect: refused,
    },
    mod_client_portal_set_case_open: {
      args: (f) => ({ _case: f.caseId, _open: false }),
      expect: refused,
    },
    mod_client_portal_set_contact: {
      args: (f) => ({ _contact: f.contactId, _status: "disabled" }),
      expect: refused,
    },
    mod_client_portal_status_view: {
      args: () => ({ _status: "New" }),
      expect: returns(expect.objectContaining({ value: "New" })),
    },
    mod_client_portal_submit_form: {
      args: () => ({ _form_id: "probe", _form_title: "Probe", _answers: [] }),
      expect: refused,
    },
    mod_client_portal_thread_to_case: {
      args: () => ({ _thread: ZERO }),
      expect: refused,
    },
    mod_client_portal_create_client_workspace: {
      args: (f) => ({ _account: f.accountId }),
      expect: refused,
    },
    mod_client_portal_create_opportunity_project: {
      args: () => ({ _opportunity: ZERO }),
      expect: refused,
    },
    mod_client_portal_consistency: { args: () => ({}), expect: refused },
    // Fixed by 008_definer_guards.sql — each answered anyone before.
    mod_client_portal_reply_address: {
      args: (f) => ({ _kind: "c", _id: f.caseId }),
      expect: returns(null),
    },
    mod_client_portal_parse_reply_address: {
      args: (f) => ({ _address: f.replyAddress }),
      expect: refused,
    },
    mod_client_portal_person_name: {
      args: (f) => ({ _user: f.staffId }),
      expect: returns(null),
    },
    mod_client_portal_case_json: {
      args: (f) => ({ _c: f.caseRow, _me: null }),
      expect: returns(null),
    },
    mod_client_portal_case_recipient: {
      args: (f) => ({ _case: f.caseRow }),
      expect: returns(null),
    },
    mod_client_portal_pick_owner: {
      args: (f) => ({ _scope: f.scope }),
      expect: refused,
    },
    mod_client_portal_me: { args: () => ({}), expect: refused },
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
    case: await single(
      admin.from("mod_crm_cases").select("*").eq("id", f.caseId).single(),
    ),
    site: await single(
      admin.from("mod_client_portal_site").select("*").eq("id", true).single(),
    ),
    portalAccounts: await single(
      admin
        .from("mod_client_portal_accounts")
        .select("*")
        .eq("account_id", f.accountId),
    ),
    portalContacts: await single(
      admin
        .from("mod_client_portal_contacts")
        .select("*")
        .eq("contact_id", f.contactId),
    ),
    cases: await rowCount("mod_crm_cases", f.scope),
    comments: await rowCount("mod_crm_case_comments", f.scope),
    opportunities: await rowCount("mod_crm_opportunities", f.scope),
    activity: await rowCount("mod_crm_activity_events", f.scope),
    threads: await rowCount("mod_client_portal_threads", f.scope),
    quotes: await rowCount("mod_client_portal_quotes", f.scope),
  };
}

let anonymous: SupabaseClient;

beforeAll(async () => {
  originalSite = await single(
    admin.from("mod_client_portal_site").select("*").eq("id", true).single(),
  );
  const staffEmail = `staff-${run}@guard${run}.test`;
  const staffId = await createUser(staffEmail);
  createdUserIds.push(staffId);
  await admin.from("profiles").update({ is_staff: true }).eq("id", staffId);
  const staff = untyped(await signIn(staffEmail));
  const st = await single<{ scope_id: string }>(
    staff.rpc("mod_crm_ensure_scope", {}),
  );
  await single(
    admin.rpc("mod_client_portal_save_settings", {
      _patch: {
        access: "invited",
        reply_by_email: true,
        inbound_domain: `reply${run}.test`,
        // Round robin off: pick_owner then read the default owner / first
        // staff user, which is what it used to hand anonymous callers.
        assign_round_robin: false,
      },
    }),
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
  const account = await single<{ id: string }>(
    admin
      .from("mod_crm_accounts")
      .select("id")
      .eq("scope_id", st.scope_id)
      .eq("linked_org_id", ws.id)
      .single(),
  );
  const contact = await single<{ id: string }>(
    admin
      .from("mod_crm_contacts")
      .select("id")
      .eq("scope_id", st.scope_id)
      .eq("linked_user_id", clientId)
      .single(),
  );
  await single(
    staff.rpc("mod_client_portal_set_account", {
      _account: account.id,
      _enabled: true,
    }),
  );
  const created = await single<{ id: string }>(
    client.rpc("mod_client_portal_create_case", {
      _subject: "Guard ticket",
      _description: "private details",
    }),
  );
  fx = {
    scope: st.scope_id,
    staffId,
    staffEmail,
    accountId: account.id,
    contactId: contact.id,
    caseId: created.id,
    caseRow: await single(
      admin.from("mod_crm_cases").select("*").eq("id", created.id).single(),
    ),
    replyAddress: await single(
      staff.rpc("mod_client_portal_reply_address", {
        _kind: "c",
        _id: created.id,
      }),
    ),
  };
  expect(fx.replyAddress).toContain(`@reply${run}.test`);

  anonymous = untyped(await anonymousUser());
  const { data } = await anonymous.auth.getUser();
  if (data.user) createdUserIds.push(data.user.id);
});

afterAll(async () => {
  const { id: _id, updated_at: _u, updated_by: _b, ...restore } = originalSite;
  await admin.rpc("mod_client_portal_save_settings", { _patch: restore });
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

describe("anonymous callers get nothing from portal definer functions", () => {
  it("every helper-guarded function has a case", () => {
    expect(Object.keys(GUARDED_BY_HELPER).filter((n) => !(n in CASES))).toEqual(
      [],
    );
  });

  for (const who of ["anon", "anonymous user"] as const) {
    it(`as ${who}: refused or empty, and nothing written`, async () => {
      const db = who === "anon" ? untyped(anonClient()) : anonymous;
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

  it("a signed-in outsider can't mint reply addresses or read names", async () => {
    const email = `outsider-${run}@out${run}.test`;
    const id = await createUser(email);
    createdUserIds.push(id);
    const db = untyped(await signIn(email));
    for (const [fn, args] of [
      ["mod_client_portal_reply_address", { _kind: "c", _id: fx.caseId }],
      ["mod_client_portal_person_name", { _user: fx.staffId }],
      ["mod_client_portal_case_json", { _c: fx.caseRow, _me: null }],
      ["mod_client_portal_case_recipient", { _case: fx.caseRow }],
    ] as const) {
      const r = await db.rpc(fn, args);
      expect([fn, r.error, r.data]).toEqual([fn, null, null]);
    }
    for (const [fn, args] of [
      ["mod_client_portal_pick_owner", { _scope: fx.scope }],
      ["mod_client_portal_parse_reply_address", { _address: fx.replyAddress }],
    ] as const) {
      const r = await db.rpc(fn, args);
      expect([fn, r.error?.code]).toEqual([fn, "42501"]);
    }
  });

  it("the case's client still sees its ticket, names and reply address", async () => {
    const { data: contact } = await admin
      .from("mod_crm_contacts")
      .select("email")
      .eq("id", fx.contactId)
      .single();
    const client = untyped(await signIn((contact as { email: string }).email));
    const ticket = await single<{
      owner_name: string | null;
      reply_address: string | null;
    }>(client.rpc("mod_client_portal_case", { _id: fx.caseId }));
    expect(ticket.owner_name).toBeTruthy();
    expect(ticket.reply_address).toBe(fx.replyAddress);
    const list = await single<{ rows: { id: string }[] }>(
      client.rpc("mod_client_portal_cases", { _filter: "all" }),
    );
    expect(list.rows.map((r) => r.id)).toContain(fx.caseId);
    const me = await single<{ client: { contact_id: string } | null }>(
      client.rpc("mod_client_portal_me", {}),
    );
    expect(me.client?.contact_id).toBe(fx.contactId);
  });
});
