import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import {
  buildRecordSchema,
  CRM_OBJECTS,
  mergeCustomFields,
  META_COLUMNS,
  objectBySlug,
  quickCreateFields,
  splitCustom,
  toSfApiName,
} from "../src";

/** Row columns per table, read from the generated database types. */
function dbColumns(): Map<string, Set<string>> {
  const src = readFileSync(
    new URL("../src/db/database.types.ts", import.meta.url),
    "utf8",
  );
  const out = new Map<string, Set<string>>();
  const re = /\n {6}(mod_crm_[a-z_]+): \{\n {8}Row: \{\n([\s\S]*?)\n {8}\};/g;
  for (const m of src.matchAll(re)) {
    const cols = [...(m[2] ?? "").matchAll(/^ {10}([a-z_0-9]+):/gm)].map(
      (c) => c[1] ?? "",
    );
    out.set(m[1] ?? "", new Set(cols));
  }
  return out;
}

describe("registry", () => {
  const tables = dbColumns();

  it("matches the database: every field is a real column", () => {
    for (const obj of Object.values(CRM_OBJECTS)) {
      const cols = tables.get(obj.table);
      expect(cols, obj.table).toBeDefined();
      for (const fd of obj.fields) {
        expect(cols?.has(fd.column), `${obj.table}.${fd.column}`).toBe(true);
      }
    }
  });

  it("covers every business column (no silent gaps)", () => {
    const ignored = new Set<string>(META_COLUMNS);
    for (const obj of Object.values(CRM_OBJECTS)) {
      const fields = new Set(obj.fields.map((fd) => fd.column));
      for (const col of tables.get(obj.table) ?? []) {
        if (ignored.has(col) || col.startsWith("sf_") || col.startsWith("hs_"))
          continue;
        expect(
          fields.has(col),
          `${obj.table}.${col} has no registry field`,
        ).toBe(true);
      }
    }
  });

  it("has unique columns and sections that exist", () => {
    for (const obj of Object.values(CRM_OBJECTS)) {
      const cols = obj.fields.map((fd) => fd.column);
      expect(new Set(cols).size, obj.key).toBe(cols.length);
      for (const fd of obj.fields) expect(obj.sections).toContain(fd.section);
      expect(objectBySlug(obj.slug)).toBe(obj);
      expect(cols).toContain(obj.titleField);
    }
  });

  it("uses Salesforce API names", () => {
    expect(toSfApiName("annual_revenue")).toBe("AnnualRevenue");
    const acc = CRM_OBJECTS.account.fields;
    expect(acc.find((f) => f.column === "billing_postal_code")?.sfApiName).toBe(
      "BillingPostalCode",
    );
    expect(acc.find((f) => f.column === "owner_id")?.sfApiName).toBe("OwnerId");
    expect(
      CRM_OBJECTS.task.fields.find((f) => f.column === "contact_id")?.sfApiName,
    ).toBe("WhoId");
    expect(
      CRM_OBJECTS.lead.fields.find((f) => f.column === "postal_code")
        ?.sfApiName,
    ).toBe("PostalCode");
    const taskField = (col: string) =>
      CRM_OBJECTS.task.fields.find((f) => f.column === col);
    expect(taskField("assigned_to_client")?.sfApiName).toBe(
      "Assigned_to_Client__c",
    );
    expect(taskField("visible_to_client")?.sfApiName).toBe(
      "Visible_to_Client__c",
    );
    // Dream-only fields are custom (__c) in Salesforce terms.
    for (const obj of Object.values(CRM_OBJECTS))
      for (const fd of obj.fields)
        if (fd.column.startsWith("billing_") && !fd.addressGroup)
          expect(fd.sfApiName).toMatch(/__c$/);
  });

  it("puts every required field in the quick-create form", () => {
    for (const obj of Object.values(CRM_OBJECTS)) {
      const quick = quickCreateFields(obj.fields).map((f) => f.column);
      for (const fd of obj.fields.filter((f) => f.required && !f.readOnly))
        expect(quick, `${obj.key}.${fd.column}`).toContain(fd.column);
    }
  });
});

describe("record schema", () => {
  const fields = mergeCustomFields("lead", [
    {
      object: "lead",
      api_name: "Territory__c",
      label: "Territory",
      type: "text",
      required: true,
      help_text: null,
      section: "Additional Information",
      picklist_values: [],
      show_in_list: false,
      sort_order: 0,
      is_active: true,
      hubspot_property: null,
    },
  ]);
  const schema = buildRecordSchema(fields);

  it("validates required, email and custom fields", () => {
    const bad = schema.safeParse({
      last_name: "",
      company: "Acme",
      status: "New",
      email: "nope",
    });
    expect(bad.success).toBe(false);
    const issues = bad.error?.issues.map((i) => i.path.join(".")) ?? [];
    expect(issues).toEqual(
      expect.arrayContaining(["last_name", "email", "Territory__c"]),
    );

    const ok = schema.safeParse({
      last_name: "Lovelace",
      company: "Engines",
      status: "New",
      email: "ada@example.com",
      annual_revenue: "1200.50",
      Territory__c: "West",
    });
    expect(ok.success).toBe(true);
    expect(ok.data?.annual_revenue).toBe(1200.5);
  });

  it("treats blank optional fields as null and drops read-only ones", () => {
    const r = schema.parse({
      last_name: "X",
      company: "Y",
      status: "New",
      Territory__c: "W",
      phone: "  ",
      is_converted: true,
    });
    expect(r.phone).toBeNull();
    expect("is_converted" in r).toBe(false);
  });

  it("splits custom fields into custom_fields", () => {
    const { columns, custom } = splitCustom(
      { last_name: "X", Territory__c: "W" },
      fields,
    );
    expect(columns).toEqual({ last_name: "X" });
    expect(custom).toEqual({ Territory__c: "W" });
  });
});

describe("required messages", () => {
  it("says which field is required", () => {
    const schema = buildRecordSchema(mergeCustomFields("account", []));
    const r = schema.safeParse({ name: "" });
    expect(r.error?.issues.find((i) => i.path[0] === "name")?.message).toBe(
      "Account Name is required",
    );
  });
});
