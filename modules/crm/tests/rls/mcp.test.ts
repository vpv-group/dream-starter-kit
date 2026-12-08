/**
 * CRM MCP tools (src/server/mcp) against the live database, run the way
 * /mcp runs them: `ctx.asCaller()` is a Supabase client acting AS the test
 * user with a token minted from SUPABASE_JWT_SECRET (kit 2.14), so RLS and
 * the triggers decide. Four staff in the company CRM — admin, manager, rep
 * and read_only — cover allowed and denied calls, stamps, private records,
 * per-id bulk results, upsert matching and lead conversion.
 *
 * Runs with the kit's `pnpm test:rls` (local stack, one file at a time);
 * skipped when SUPABASE_JWT_SECRET isn't set.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { BasePayload } from "payload";
import { createClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { z } from "zod";

import type { ModMcpContext } from "@acme/mod-kit/server";
import { mintSupabaseUserToken } from "@acme/mcp";
import {
  ANON_KEY,
  createUser,
  admin as kitAdmin,
  SUPABASE_URL,
  testEmail,
} from "@acme/rls-tests/helpers";

import type { Database } from "../../src/db/database.types";
import type { CrmGrant } from "../../src/server/mcp";
import { authorize, tools } from "../../src/server/mcp";

const secret = process.env.SUPABASE_JWT_SECRET;

type Db = SupabaseClient<Database>;
type Ctx = ModMcpContext<CrmGrant>;
type Result = Record<string, unknown>;
interface Ref {
  id: string;
  object: string;
  title: string;
  url: string;
}

const admin = kitAdmin as unknown as Db;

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
    const { error } = await (admin as unknown as SupabaseClient).rpc(
      "kit_define_role",
      {
        _key: "crm-test-reader",
        _label: "CRM test reader",
        _description: "Made by the CRM's RLS tests.",
        _kind: "staff",
        _based_on: "author",
        _levels: levels,
      },
    );
    if (error) throw new Error(error.message);
    kitRole = "crm-test-reader";
  }
  const { error } = await (admin as unknown as SupabaseClient).rpc(
    "kit_set_user_role",
    {
      _user: userId,
      _role: kitRole,
    },
  );
  if (error) throw new Error(error.message);
}

const ORIGIN = "https://app.test";
const run = Date.now().toString(36);

const ROLES = ["admin", "manager", "rep", "viewer"] as const;
type Who = (typeof ROLES)[number];
const ids: Record<Who, string> = {
  admin: "",
  manager: "",
  rep: "",
  viewer: "",
};
const emails = {} as Record<Who, string>;
const ctx = {} as Record<Who, Ctx>;

// Database-wide state this suite changes, put back in afterAll.
let originalAccess = "staff";
let originalOperators: string[] = [];

function callerClient(userId: string) {
  return createClient<Database>(SUPABASE_URL, ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
    accessToken: () => mintSupabaseUserToken({ secret: secret ?? "", userId }),
  });
}

/** The context /mcp builds: the caller's client, then authorize's grant. */
async function ctxFor(userId: string): Promise<Ctx> {
  const client = callerClient(userId);
  const base: ModMcpContext = {
    userId,
    principal: { kind: "staff", userId, cmsRoles: ["editor"] },
    cmsUser: { id: 1, roles: ["editor"] },
    payload: {} as BasePayload,
    admin: kitAdmin,
    asCaller: () => client as unknown as ReturnType<ModMcpContext["asCaller"]>,
    callerAvailable: true,
    grant: undefined,
    origin: ORIGIN,
    host: {} as ModMcpContext["host"],
  };
  const grant = await authorize(base);
  if (!grant) throw new Error("no grant");
  return { ...base, grant };
}

/** Call a tool as /mcp would: hidden tools refuse, input is parsed. */
async function call<T = Result>(
  who: Who,
  name: string,
  args: Result = {},
): Promise<T> {
  const t = tools.find((x) => x.name === name);
  if (!t) throw new Error(`no tool ${name}`);
  const c = ctx[who];
  if (t.visible && !t.visible(c.grant))
    throw new Error(`${name} is hidden from ${who}`);
  const input = z.object(t.inputSchema).parse(args);
  return (await t.run(input, c)) as T;
}

/** Call a tool directly, skipping `visible`, to prove the database refuses. */
async function force(
  who: Who,
  name: string,
  args: Result = {},
): Promise<Result> {
  const t = tools.find((x) => x.name === name);
  if (!t) throw new Error(`no tool ${name}`);
  return (await t.run(z.object(t.inputSchema).parse(args), ctx[who])) as Result;
}

const visible = (who: Who) =>
  tools
    .filter((t) => !t.visible || t.visible(ctx[who].grant))
    .map((t) => t.name);

const expectRef = (r: Ref | undefined, object: string, slug: string) => {
  if (!r) throw new Error(`no ${object} in the result`);
  expect(r.object).toBe(object);
  expect(typeof r.title).toBe("string");
  expect(r.url).toBe(`${ORIGIN}/a/crm/${slug}/${r.id}`);
};

describe.skipIf(!secret)("CRM MCP tools as the caller", () => {
  let scope = "";

  beforeAll(async () => {
    const site = await admin.from("mod_crm_site").select("access").single();
    originalAccess = site.data?.access ?? "staff";
    const ops = await admin
      .from("mod_crm_settings")
      .select("scope_id")
      .eq("receives_signups", true);
    originalOperators = (ops.data ?? []).map((r) => r.scope_id);
    // This suite's admin opens a fresh company CRM.
    await admin
      .from("mod_crm_settings")
      .update({ receives_signups: false })
      .eq("receives_signups", true)
      .throwOnError();
    await admin
      .from("mod_crm_site")
      .update({ access: "staff" })
      .eq("id", true)
      .throwOnError();

    for (const who of ROLES) {
      emails[who] = testEmail(`crm-mcp-${who}`);
      ids[who] = await createUser(emails[who]);
    }
    await kitAdmin
      .from("profiles")
      .update({ is_staff: true })
      .in("id", Object.values(ids))
      .throwOnError();

    const opened = await callerClient(ids.admin).rpc(
      "mod_crm_ensure_scope",
      {},
    );
    if (opened.error) throw opened.error;
    scope = (opened.data as { scope_id: string }).scope_id;
    const adminDb = callerClient(ids.admin);
    void adminDb;
    // Company-CRM roles come from Roles & Permissions (CRM 1.7).
    for (const [who, role] of [
      ["manager", "manager"],
      ["rep", "rep"],
      ["viewer", "read_only"],
    ] as const) {
      await setCrmRole(ids[who], role);
    }
    for (const who of ROLES) ctx[who] = await ctxFor(ids[who]);
  });

  afterAll(async () => {
    for (const id of Object.values(ids))
      if (id) await kitAdmin.auth.admin.deleteUser(id);
    await admin
      .from("mod_crm_site")
      .update({ access: originalAccess })
      .eq("id", true);
    if (originalOperators.length)
      await admin
        .from("mod_crm_settings")
        .update({ receives_signups: true })
        .in("scope_id", originalOperators);
  });

  describe("authorize and tool lists", () => {
    it("grants each staff member their CRM role in the company CRM", () => {
      expect(ctx.admin.grant).toMatchObject({
        kind: "staff",
        role: "admin",
        scopeId: scope,
      });
      expect(ctx.manager.grant.role).toBe("manager");
      expect(ctx.rep.grant.role).toBe("rep");
      expect(ctx.viewer.grant.role).toBe("read_only");
      for (const who of ROLES) expect(ctx[who].grant.scopeId).toBe(scope);
    });

    it("hides writes from read_only and admin tools from everyone but admin", () => {
      expect(visible("admin")).toContain("crm_update_settings");
      for (const who of ["manager", "rep", "viewer"] as const)
        expect(visible(who)).not.toContain("crm_update_settings");
      expect(visible("rep")).toContain("crm_create_record");
      expect(visible("viewer")).not.toContain("crm_create_record");
      expect(visible("viewer")).toContain("crm_search");
    });

    it("crm_whoami reports the role and permissions", async () => {
      const me = await call("rep", "crm_whoami");
      expect(me).toMatchObject({
        has_crm: true,
        role: "rep",
        user_id: ids.rep,
      });
      const ro = await call("viewer", "crm_whoami");
      expect((ro.can as Record<string, Result>).account).toMatchObject({
        create: "none",
      });
    });

    it("a staff member without a CRM role sees only crm_whoami", async () => {
      const outsider = await createUser(testEmail("crm-mcp-outsider"));
      try {
        const c = await ctxFor(outsider);
        expect(c.grant.role).toBeNull();
        expect(
          tools
            .filter((t) => !t.visible || t.visible(c.grant))
            .map((t) => t.name),
        ).toEqual(["crm_whoami"]);
      } finally {
        await kitAdmin.auth.admin.deleteUser(outsider);
      }
    });
  });

  describe("records", () => {
    let adminAccount: Ref;
    let repAccount: Ref;

    it("creates as the caller, stamped with them", async () => {
      const res = await call<{ record: Ref & Result }>(
        "rep",
        "crm_create_record",
        {
          object: "account",
          values: { name: `Rep Co ${run}`, industry: "Retail" },
        },
      );
      repAccount = res.record;
      expectRef(repAccount, "account", "accounts");
      expect(res.record.owner_id).toBe(ids.rep);
      expect(res.record.created_by).toBe(ids.rep);

      const a = await call<{ record: Ref }>("admin", "crm_create_record", {
        object: "account",
        values: { name: `Admin Co ${run}` },
      });
      adminAccount = a.record;
    });

    it("refuses writes from read_only in the database too", async () => {
      await expect(
        force("viewer", "crm_create_record", {
          object: "account",
          values: { name: `Viewer Co ${run}` },
        }),
      ).rejects.toThrow(/permission|can't|not allowed/i);
    });

    it("explains invalid values before writing", async () => {
      await expect(
        call("rep", "crm_create_record", {
          object: "account",
          values: { nmae: "x" },
        }),
      ).rejects.toThrow(/Unknown field "nmae"/);
    });

    it("finds records with search and get, with urls", async () => {
      const found = await call<{ items: Ref[] }>("viewer", "crm_search", {
        query: `Rep Co ${run}`,
      });
      expect(found.items.map((i) => i.id)).toContain(repAccount.id);
      const got = await call<{ items: Ref[] }>("viewer", "crm_get_records", {
        object: "account",
        ids: [repAccount.id],
      });
      expectRef(got.items[0], "account", "accounts");
    });

    it("bulk edits report a result per id", async () => {
      // Reps edit only their own accounts when accounts are public_ro.
      await call("admin", "crm_update_settings", {
        visibility: { account: "public_ro" },
      });
      const first = await call<{
        changed: number;
        skipped: number;
        results: Result[];
      }>("rep", "crm_bulk_update", {
        object: "account",
        ids: [repAccount.id, adminAccount.id],
        field: "industry",
        value: "Banking",
      });
      expect(first.changed).toBe(1);
      expect(first.skipped).toBe(1);
      const byId = new Map(first.results.map((r) => [r.id, r.result]));
      expect(byId.get(repAccount.id)).toBe("changed");
      expect(byId.get(adminAccount.id)).toBe("skipped");

      const again = await call<{ unchanged: number }>(
        "rep",
        "crm_bulk_update",
        {
          object: "account",
          ids: [repAccount.id],
          field: "industry",
          value: "Banking",
        },
      );
      expect(again.unchanged).toBe(1);

      // read_only (tool hidden; called anyway): every id skipped.
      const ro = await force("viewer", "crm_bulk_update", {
        object: "account",
        ids: [repAccount.id],
        field: "industry",
        value: "Retail",
      });
      expect(ro).toMatchObject({ changed: 0, skipped: 1 });
      await call("admin", "crm_update_settings", {
        visibility: { account: "public_rw" },
      });
    });

    it("managers reassign owners per id", async () => {
      const res = await call<{ changed: number; results: Result[] }>(
        "manager",
        "crm_assign_owner",
        {
          object: "account",
          ids: [adminAccount.id],
          owner: emails.rep,
        },
      );
      expect(res.changed).toBe(1);
      const row = await admin
        .from("mod_crm_accounts")
        .select("owner_id")
        .eq("id", adminAccount.id)
        .single();
      expect(row.data?.owner_id).toBe(ids.rep);
    });

    it("upsert matches contacts by email and accounts by website domain", async () => {
      const email = `Pat.${run}@upsert.test`;
      const made = await call<{ result: string; record: Ref }>(
        "rep",
        "crm_upsert_record",
        {
          object: "contact",
          values: { last_name: "Pat", email },
        },
      );
      expect(made.result).toBe("created");
      const matched = await call<{ result: string; record: Ref & Result }>(
        "rep",
        "crm_upsert_record",
        {
          object: "contact",
          values: { email: email.toUpperCase(), job_title: "CTO" },
        },
      );
      expect(matched.result).toBe("matched");
      expect(matched.record.id).toBe(made.record.id);
      // `title` is the display name; the contact's job title is job_title.
      expect(matched.record.title).toBe("Pat");
      expect(matched.record.job_title).toBe("CTO");

      const acc = await call<{ result: string; record: Ref }>(
        "rep",
        "crm_upsert_record",
        {
          object: "account",
          values: {
            name: `Upsert ${run}`,
            website: `https://www.upsert-${run}.test`,
          },
        },
      );
      expect(acc.result).toBe("created");
      const again = await call<{ result: string; record: Ref }>(
        "rep",
        "crm_upsert_record",
        {
          object: "account",
          values: {
            name: `Upsert ${run} Inc`,
            website: `upsert-${run}.test/about`,
          },
        },
      );
      expect(again).toMatchObject({
        result: "matched",
        record: { id: acc.record.id },
      });
    });

    it("converts a lead into account, contact and opportunity", async () => {
      const lead = await call<{ record: Ref }>("rep", "crm_create_record", {
        object: "lead",
        values: { last_name: "Lee", company: `Lead Co ${run}`, status: "New" },
      });
      const res = await call<{
        account: Ref;
        contact: Ref;
        opportunity: Ref | null;
      }>("rep", "crm_convert_lead", { lead_id: lead.record.id });
      expectRef(res.account, "account", "accounts");
      expectRef(res.contact, "contact", "contacts");
      expect(res.opportunity).not.toBeNull();
      const got = await call<{ items: Result[] }>("rep", "crm_get_records", {
        object: "lead",
        ids: [lead.record.id],
      });
      expect(got.items[0]?.is_converted).toBe(true);
    });

    it("soft-deletes per id and restores from the Recycle Bin", async () => {
      const del = await call<{ deleted: number; results: Result[] }>(
        "rep",
        "crm_delete_records",
        { object: "account", ids: [repAccount.id] },
      );
      expect(del.deleted).toBe(1);
      const restored = await call<{ results: Result[] }>(
        "rep",
        "crm_recycle_bin",
        {
          action: "restore",
          object: "account",
          ids: [repAccount.id],
        },
      );
      expect(restored.results[0]?.id).toBe(repAccount.id);
    });
  });

  describe("case comments", () => {
    it("the author or a manager deletes a comment; others can't", async () => {
      const kase = await call<{ record: Ref }>("rep", "crm_create_record", {
        object: "case",
        values: { subject: `Broken ${run}` },
      });
      expectRef(kase.record, "case", "cases");
      const add = (who: Who) =>
        call<{ comment: { id: string } }>(who, "crm_case_comment", {
          action: "add",
          case_id: kase.record.id,
          body: `From ${who}`,
        });
      const mine = await add("rep");
      const theirs = await add("admin");
      const edited = await call("rep", "crm_case_comment", {
        action: "edit",
        comment_id: mine.comment.id,
        publish: true,
      });
      expect(edited).toMatchObject({ updated: true });

      await expect(
        call("rep", "crm_case_comment", {
          action: "delete",
          comment_id: theirs.comment.id,
        }),
      ).rejects.toThrow(/author|manager|admin/i);
      const del = await call("rep", "crm_case_comment", {
        action: "delete",
        comment_id: mine.comment.id,
      });
      expect(del).toMatchObject({ deleted: true });
      await expect(
        call("rep", "crm_case_comment", {
          action: "delete",
          comment_id: mine.comment.id,
        }),
      ).rejects.toThrow(/No comment/);
      expect(
        await call("manager", "crm_case_comment", {
          action: "delete",
          comment_id: theirs.comment.id,
        }),
      ).toMatchObject({ deleted: true });
      const rows = await admin
        .from("mod_crm_case_comments")
        .select("id, deleted_at")
        .in("id", [mine.comment.id, theirs.comment.id]);
      expect(rows.data?.every((r) => r.deleted_at !== null)).toBe(true);
    });
  });

  describe("private records", () => {
    it("hides other people's private opportunities from reps and read_only", async () => {
      await call("admin", "crm_update_settings", {
        visibility: { opportunity: "private" },
      });
      try {
        const opp = await call<{ record: Ref }>("rep", "crm_create_record", {
          object: "opportunity",
          values: {
            name: `Secret deal ${run}`,
            stage_name: "Qualify",
            close_date: "2030-01-31",
          },
        });
        const asViewer = await call<{ items: Result[]; not_found?: string[] }>(
          "viewer",
          "crm_get_records",
          { object: "opportunity", ids: [opp.record.id] },
        );
        expect(asViewer.items).toEqual([]);
        expect(asViewer.not_found).toEqual([opp.record.id]);
        const search = await call<{ items: Ref[] }>("viewer", "crm_search", {
          query: `Secret deal ${run}`,
        });
        expect(search.items.map((i) => i.id)).not.toContain(opp.record.id);
        const asManager = await call<{ items: Result[] }>(
          "manager",
          "crm_get_records",
          {
            object: "opportunity",
            ids: [opp.record.id],
          },
        );
        expect(asManager.items).toHaveLength(1);
      } finally {
        await call("admin", "crm_update_settings", {
          visibility: { opportunity: "public_rw" },
        });
      }
    });
  });

  describe("admin tools", () => {
    it("refuse non-admins in the database too", async () => {
      await expect(
        force("manager", "crm_update_settings", { currency_iso_code: "EUR" }),
      ).rejects.toThrow(/admin/i);
      await expect(
        force("rep", "crm_set_member_role", {
          member: ids.viewer,
          role: "rep",
        }),
      ).rejects.toThrow();
    });

    it("admin changes settings and picklists", async () => {
      const s = await call<{ settings: Result }>(
        "admin",
        "crm_update_settings",
        {
          currency_iso_code: "EUR",
        },
      );
      expect(s.settings.currency_iso_code).toBe("EUR");
      const p = await call<{ values: Result[] }>(
        "admin",
        "crm_manage_picklist",
        {
          action: "add",
          object: "account",
          field: "industry",
          label: `Space ${run}`,
        },
      );
      expect(p.values.map((v) => v.value)).toContain(`Space ${run}`);
    });

    it("import dry-runs by default, then writes", async () => {
      const rows = [
        {
          "First Name": "Ada",
          "Last Name": "Import",
          Email: `ada.${run}@import.test`,
        },
        { "First Name": "", "Last Name": "", Email: "" },
      ];
      const dry = await call<Result>("admin", "crm_import", {
        object: "contact",
        rows,
      });
      expect(dry).toMatchObject({ dry_run: true, to_create: 1, skipped: 1 });
      const none = await admin
        .from("mod_crm_contacts")
        .select("id")
        .eq("email", `ada.${run}@import.test`);
      expect(none.data).toEqual([]);
      const done = await call<Result>("admin", "crm_import", {
        object: "contact",
        rows,
        dry_run: false,
      });
      expect(done).toMatchObject({ dry_run: false, created: 1 });
    });

    it("the audit log records bulk edits", async () => {
      const log = await call<{ items: Result[] }>("admin", "crm_audit_log", {
        limit: 50,
      });
      expect(log.items.map((i) => i.action)).toEqual(
        expect.arrayContaining(["bulk.edit"]),
      );
    });
  });
});
