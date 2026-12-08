/**
 * CRM MCP tools (src/server/mcp) without a database: names, input schemas,
 * who sees which tool, the partner-grant filter, and the pure helpers.
 * The tools against a live database are in tests/rls/mcp.test.ts.
 */
import { describe, expect, it } from "vitest";
import { z } from "zod";

import { McpToolError } from "@acme/mod-kit/mcp";

import type { CrmGrant, CrmRole } from "../src/server/mcp/authz";
import type { CrmMeta, PicklistRow } from "../src/server/mcp/shared";
import {
  afterCondition,
  filterCondition,
  treeAnd,
} from "../src/data/list-query";
import {
  BULK_FIELDS,
  BULK_UPDATE_FIELDS,
  mergeCustomFields,
  toApiName,
} from "../src/registry";
import { mcp, tools } from "../src/server/mcp";
import { limitToGrant, roleAllows, toolVisible } from "../src/server/mcp/authz";
import { domainOf, validateValues } from "../src/server/mcp/records";
import { quarterOf } from "../src/server/mcp/reports";
import { recordUrl, TOOL_ACCESS } from "../src/server/mcp/shared";

const byName = (name: string) => {
  const t = tools.find((x) => x.name === name);
  if (!t) throw new Error(`no tool ${name}`);
  return t;
};

const staff = (
  role: CrmRole | null,
  scopeId: string | null = "s1",
): CrmGrant => ({
  kind: "staff",
  userId: "u1",
  role,
  scopeId,
});

const partner: CrmGrant = {
  kind: "partner",
  userId: "p1",
  role: "rep",
  scopeId: "s1",
  accountIds: ["a1", "a2"],
  contactIds: ["c1"],
  opportunityIds: [],
};

const visibleTo = (grant: CrmGrant | null) =>
  tools.filter((t) => !t.visible || t.visible(grant)).map((t) => t.name);

const ALL = [
  // context
  "crm_whoami",
  "crm_describe",
  "crm_list_members",
  // records
  "crm_search",
  "crm_list_records",
  "crm_get_records",
  "crm_create_record",
  "crm_update_record",
  "crm_upsert_record",
  "crm_delete_records",
  "crm_recycle_bin",
  "crm_bulk_update",
  "crm_assign_owner",
  "crm_convert_lead",
  "crm_merge_records",
  "crm_associate",
  // accounts
  "crm_get_account",
  // activities
  "crm_list_tasks",
  "crm_complete_task",
  "crm_log_activity",
  "crm_update_note",
  "crm_get_timeline",
  "crm_case_comment",
  // reports
  "crm_pipeline_summary",
  "crm_report",
  // admin
  "crm_manage_picklist",
  "crm_manage_custom_field",
  "crm_set_member_role",
  "crm_update_settings",
  "crm_import",
  "crm_data_action",
  "crm_audit_log",
];

const ADMIN_ONLY = [
  "crm_manage_picklist",
  "crm_manage_custom_field",
  "crm_set_member_role",
  "crm_update_settings",
  "crm_import",
  "crm_data_action",
  "crm_audit_log",
];

describe("tool list", () => {
  it("is the planned set, every name prefixed crm_ and unique", () => {
    const names = tools.map((t) => t.name);
    expect(new Set(names).size).toBe(names.length);
    expect([...names].sort()).toEqual([...ALL].sort());
    for (const n of names) expect(n).toMatch(/^crm_[a-z_]+$/);
  });

  it("exports the extension with instructions and authorize", () => {
    expect(mcp.tools).toBe(tools);
    expect(mcp.instructions).toMatch(/crm_search/);
    expect(typeof mcp.authorize).toBe("function");
  });

  it("every tool acts as the caller and declares its access", () => {
    for (const t of tools) {
      expect(t.asCaller, t.name).toBe(true);
      expect(TOOL_ACCESS.get(t.name), t.name).toBeDefined();
      expect(t.title.length, t.name).toBeGreaterThan(0);
      expect(t.description.length, t.name).toBeGreaterThan(40);
    }
  });

  it("read tools are read-only and never destructive; write tools aren't read-only", () => {
    for (const t of tools) {
      const access = TOOL_ACCESS.get(t.name);
      if (access?.action === "read") expect(t.readOnly, t.name).toBe(true);
      else if (t.name !== "crm_audit_log")
        expect(t.readOnly, t.name).toBeFalsy();
      if (t.readOnly) expect(t.destructive, t.name).toBeFalsy();
    }
  });

  it("marks deletes, merges, purges and data tools destructive", () => {
    for (const name of [
      "crm_delete_records",
      "crm_recycle_bin",
      "crm_merge_records",
      "crm_case_comment",
      "crm_data_action",
    ])
      expect(byName(name).destructive, name).toBe(true);
    for (const name of ["crm_create_record", "crm_log_activity", "crm_search"])
      expect(byName(name).destructive, name).toBeFalsy();
  });

  it("marks repeatable writes idempotent", () => {
    for (const name of [
      "crm_update_record",
      "crm_bulk_update",
      "crm_assign_owner",
      "crm_complete_task",
      "crm_set_member_role",
      "crm_update_settings",
    ])
      expect(byName(name).idempotent, name).toBe(true);
    for (const name of ["crm_create_record", "crm_log_activity", "crm_import"])
      expect(byName(name).idempotent, name).toBeFalsy();
  });
});

describe("input schemas", () => {
  it("convert to JSON Schema", () => {
    for (const t of tools) {
      const schema = z.toJSONSchema(z.object(t.inputSchema), { io: "input" });
      expect(schema.type, t.name).toBe("object");
    }
  });

  it("list tools page at most 100 records", () => {
    for (const name of [
      "crm_list_records",
      "crm_list_tasks",
      "crm_audit_log",
    ]) {
      const s = z.object(byName(name).inputSchema);
      expect(s.safeParse({ object: "account", limit: 100 }).success, name).toBe(
        true,
      );
      expect(s.safeParse({ object: "account", limit: 101 }).success, name).toBe(
        false,
      );
    }
  });

  it("rejects bad input with a message", () => {
    const create = z.object(byName("crm_create_record").inputSchema);
    expect(create.safeParse({ object: "widget", values: {} }).success).toBe(
      false,
    );
    expect(
      create.safeParse({ object: "account", values: { name: "Acme" } }).success,
    ).toBe(true);

    const get = z.object(byName("crm_get_records").inputSchema);
    const bad = get.safeParse({ object: "account", ids: ["not-a-uuid"] });
    expect(bad.success).toBe(false);
    expect(bad.error?.issues[0]?.path).toEqual(["ids", 0]);
    expect(get.safeParse({ object: "account", ids: [] }).success).toBe(false);

    const bulk = z.object(byName("crm_bulk_update").inputSchema);
    const ids = Array.from(
      { length: 501 },
      () => "00000000-0000-4000-8000-000000000000",
    );
    expect(
      bulk.safeParse({ object: "account", ids, field: "industry", value: "x" })
        .success,
    ).toBe(false);

    const search = z.object(byName("crm_search").inputSchema);
    expect(search.safeParse({ query: "a" }).success).toBe(false);

    const imp = z.object(byName("crm_import").inputSchema);
    const parsed = imp.parse({
      object: "contact",
      rows: [{ Email: "a@b.test" }],
    });
    expect(parsed.dry_run).toBe(true);
    expect(imp.safeParse({ object: "case", rows: [{ a: 1 }] }).success).toBe(
      false,
    );

    const settings = z.object(byName("crm_update_settings").inputSchema);
    expect(
      settings.safeParse({ visibility: { account: "secret" } }).success,
    ).toBe(false);
    expect(
      settings.safeParse({ visibility: { opportunity: "private" } }).success,
    ).toBe(true);
  });
});

describe("visibility per role", () => {
  const writes = tools
    .filter((t) => TOOL_ACCESS.get(t.name)?.action !== "read")
    .map((t) => t.name)
    .filter((n) => !ADMIN_ONLY.includes(n));

  it("admin sees every tool", () => {
    expect(visibleTo(staff("admin")).sort()).toEqual([...ALL].sort());
  });

  it("manager and rep see everything but the admin tools", () => {
    for (const role of ["manager", "rep"] as const) {
      const seen = visibleTo(staff(role));
      expect(seen.sort(), role).toEqual(
        ALL.filter((n) => !ADMIN_ONLY.includes(n)).sort(),
      );
    }
  });

  it("read_only sees only reads", () => {
    const seen = visibleTo(staff("read_only"));
    for (const n of writes) expect(seen, n).not.toContain(n);
    for (const n of ADMIN_ONLY) expect(seen, n).not.toContain(n);
    expect(seen).toEqual(
      expect.arrayContaining([
        "crm_search",
        "crm_get_account",
        "crm_report",
        "crm_whoami",
      ]),
    );
    for (const n of seen) expect(byName(n).readOnly, n).toBe(true);
  });

  it("without a CRM only crm_whoami is offered", () => {
    expect(visibleTo(staff(null, null))).toEqual(["crm_whoami"]);
  });

  it("a partner sees only account-scoped tools, never leads or admin", () => {
    const seen = visibleTo(partner);
    expect(seen).toContain("crm_get_account");
    expect(seen).toContain("crm_log_activity");
    for (const n of ["crm_convert_lead", "crm_list_members", ...ADMIN_ONLY])
      expect(seen, n).not.toContain(n);
  });

  it("roleAllows follows the CRM roles", () => {
    expect(roleAllows("read_only", "read")).toBe(true);
    expect(roleAllows("read_only", "write")).toBe(false);
    expect(roleAllows("rep", "delete")).toBe(true);
    expect(roleAllows("manager", "admin")).toBe(false);
    expect(roleAllows("admin", "admin")).toBe(true);
    expect(roleAllows(null, "read")).toBe(false);
    expect(
      toolVisible(
        { object: "account", action: "read", account_scoped: true },
        undefined,
      ),
    ).toBe(false);
  });
});

describe("limitToGrant", () => {
  /** Records the filters applied, like a PostgREST builder would. */
  function fakeBuilder() {
    const calls: [string, ...unknown[]][] = [];
    const b = {
      calls,
      in(column: string, values: readonly unknown[]) {
        calls.push(["in", column, [...values]]);
        return b;
      },
      or(filters: string) {
        calls.push(["or", filters]);
        return b;
      },
    };
    return b;
  }

  it("is a no-op for staff", () => {
    for (const object of [
      "account",
      "contact",
      "lead",
      "task",
      "association",
    ] as const) {
      const b = fakeBuilder();
      expect(limitToGrant(b, object, staff("rep"))).toBe(b);
      expect(b.calls).toEqual([]);
    }
  });

  it("keeps a partner to their accounts", () => {
    const acc = fakeBuilder();
    limitToGrant(acc, "account", partner);
    expect(acc.calls).toEqual([["in", "id", ["a1", "a2"]]]);

    // Contacts: theirs directly, or of their accounts.
    const con = fakeBuilder();
    limitToGrant(con, "contact", partner);
    expect(con.calls).toEqual([["or", "id.in.(c1),account_id.in.(a1,a2)"]]);

    const opp = fakeBuilder();
    limitToGrant(opp, "opportunity", partner);
    expect(opp.calls).toEqual([
      ["or", "account_id.in.(a1,a2),contact_id.in.(c1)"],
    ]);
  });

  it("finds a partner's activities through any link, and no leads", () => {
    const task = fakeBuilder();
    limitToGrant(task, "task", partner);
    expect(task.calls).toEqual([
      [
        "or",
        "account_id.in.(a1,a2),contact_id.in.(c1),opportunity_id.in.(00000000-0000-0000-0000-000000000000)",
      ],
    ]);

    const lead = fakeBuilder();
    limitToGrant(lead, "lead", partner);
    expect(lead.calls).toEqual([
      ["in", "id", ["00000000-0000-0000-0000-000000000000"]],
    ]);

    const assoc = fakeBuilder();
    limitToGrant(assoc, "association", partner);
    expect(assoc.calls[0]?.[1]).toBe(
      "and(from_object.eq.account,from_id.in.(a1,a2)),and(to_object.eq.account,to_id.in.(a1,a2))",
    );
  });

  it("matches nothing for a partner with no accounts", () => {
    const b = fakeBuilder();
    limitToGrant(b, "contact", {
      ...partner,
      accountIds: [],
      contactIds: [],
    });
    expect(b.calls).toEqual([
      [
        "or",
        "id.in.(00000000-0000-0000-0000-000000000000),account_id.in.(00000000-0000-0000-0000-000000000000)",
      ],
    ]);
  });
});

describe("helpers", () => {
  const stage = (value: string): PicklistRow =>
    ({
      object: "opportunity",
      field: "stage_name",
      value,
      is_active: true,
    }) as PicklistRow;
  const meta: CrmMeta = {
    defs: [],
    picklists: [],
    fields: (object) =>
      mergeCustomFields(object, [
        {
          object: "account",
          api_name: "Tier__c",
          label: "Tier",
          type: "picklist",
          picklist_values: ["Gold", "Silver"],
          is_active: true,
          required: false,
          section: "Additional Information",
          sort_order: 1,
        } as never,
      ]),
    values: (object, field) =>
      object === "opportunity" && field === "stage_name"
        ? [stage("Qualify"), stage("Closed Won")]
        : [],
  };

  const fails = (fn: () => unknown) => {
    try {
      fn();
    } catch (e) {
      expect(e).toBeInstanceOf(McpToolError);
      return (e as Error).message;
    }
    throw new Error("expected a tool error");
  };

  it("validateValues accepts known fields and explains unknown ones", () => {
    expect(
      validateValues(
        "account",
        meta,
        { name: "Acme", industry: "Retail" },
        { Tier__c: "Gold" },
        {
          partial: false,
        },
      ),
    ).toEqual({
      columns: { name: "Acme", industry: "Retail" },
      custom: { Tier__c: "Gold" },
    });
    expect(
      fails(() =>
        validateValues("account", meta, { nmae: "x" }, {}, { partial: true }),
      ),
    ).toMatch(/Unknown field "nmae"/);
    expect(
      fails(() =>
        validateValues(
          "account",
          meta,
          { Tier__c: "Gold" },
          {},
          { partial: true },
        ),
      ),
    ).toMatch(/custom_fields/);
    expect(
      fails(() =>
        validateValues(
          "account",
          meta,
          {},
          { Tier__c: "Bronze" },
          { partial: true },
        ),
      ),
    ).toMatch(/isn't allowed/);
    expect(
      fails(() =>
        validateValues(
          "opportunity",
          meta,
          { stage_name: "Won" },
          {},
          { partial: true },
        ),
      ),
    ).toMatch(/Qualify, Closed Won/);
    expect(
      fails(() =>
        validateValues(
          "account",
          meta,
          { created_at: "x" },
          {},
          { partial: true },
        ),
      ),
    ).toMatch(/can't be set/);
  });

  it("domainOf normalizes websites", () => {
    expect(domainOf("https://www.Acme.com/about")).toBe("acme.com");
    expect(domainOf("acme.co.uk")).toBe("acme.co.uk");
    expect(domainOf("not a site")).toBeNull();
  });

  it("recordUrl is /a/crm/<object>/<id> on the app origin", () => {
    expect(
      recordUrl({ origin: "https://app.test/" }, "opportunity", "o1"),
    ).toBe("https://app.test/a/crm/opportunities/o1");
  });

  it("quarterOf gives the calendar quarter", () => {
    expect(quarterOf("2026-11-19")).toEqual({
      from: "2026-10-01",
      to: "2026-12-31",
    });
    expect(quarterOf("2026-02-28")).toEqual({
      from: "2026-01-01",
      to: "2026-03-31",
    });
  });

  it("cursor conditions page by sort value then id, nulls last", () => {
    expect(afterCondition("name", true, "Acme", "i1")).toBe(
      'or(name.gt."Acme",and(name.eq."Acme",id.gt."i1"),name.is.null)',
    );
    expect(afterCondition("name", true, null, "i1")).toBe(
      'and(name.is.null,id.gt."i1")',
    );
    expect(
      treeAnd([
        filterCondition({ column: "stage_name", op: "eq", value: "Qualify" }),
      ]),
    ).toMatch(/stage_name\.eq\./);
  });

  it("the UI's bulk fields are a subset of what the database allows", () => {
    for (const [object, fields] of Object.entries(BULK_FIELDS))
      for (const f of fields as readonly (string | { field: string })[]) {
        const name = typeof f === "string" ? f : f.field;
        expect(
          BULK_UPDATE_FIELDS[object as keyof typeof BULK_UPDATE_FIELDS],
          name,
        ).toContain(name);
      }
  });

  it("custom field API names follow the UI", () => {
    expect(toApiName("Renewal Date")).toBe("Renewal_Date__c");
  });
});
