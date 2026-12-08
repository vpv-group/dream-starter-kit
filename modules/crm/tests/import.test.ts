import { describe, expect, it } from "vitest";

import type { ExistingIndex, LookupIndex } from "../src/data/import";
import { CRM_OBJECTS, mergeCustomFields, parseCsv } from "../src";
import {
  autoMap,
  coerce,
  parseDate,
  planImport,
  referencedObjects,
} from "../src/data/import";

const empty = (): ExistingIndex => ({
  bySfId: new Map(),
  byHsId: new Map(),
  byTitle: new Map(),
  byEmail: new Map(),
});
const idx = (
  entries: Partial<Record<keyof LookupIndex, [string, string][]>>,
): LookupIndex => ({
  bySfId: new Map(entries.bySfId ?? []),
  byHsId: new Map(entries.byHsId ?? []),
  byTitle: new Map(entries.byTitle ?? []),
});

const accountFields = mergeCustomFields("account", [
  {
    object: "account",
    api_name: "Tier__c",
    label: "Tier",
    type: "picklist",
    required: false,
    help_text: null,
    section: "Additional Information",
    picklist_values: ["Gold", "Silver"],
    show_in_list: false,
    sort_order: 0,
    is_active: true,
    hubspot_property: null,
  },
]);

describe("autoMap", () => {
  it("maps Salesforce Data Export headers", () => {
    const m = autoMap(
      ["Id", "Name", "Type", "BillingCity", "OwnerId", "Tier__c", "Region__c"],
      accountFields,
      "salesforce",
    );
    expect(m).toEqual({
      Id: "sf_id",
      Name: "name",
      Type: "type",
      BillingCity: "billing_city",
      OwnerId: "owner_id",
      Tier__c: "Tier__c",
      Region__c: null,
    });
  });

  it("maps HubSpot property names and owner emails", () => {
    const m = autoMap(
      ["Record ID", "name", "domain", "city", "industry", "Owner Email"],
      accountFields,
      "hubspot",
    );
    expect(m["Record ID"]).toBe("hs_object_id");
    expect(m.name).toBe("name");
    expect(m.city).toBe("billing_city");
    expect(m.industry).toBe("industry");
    expect(m["Owner Email"]).toBe("owner_email");
  });

  it("leaves polymorphic Who/What ids unmapped", () => {
    const m = autoMap(
      ["WhoId", "WhatId", "Subject"],
      [...CRM_OBJECTS.task.fields],
      "salesforce",
    );
    expect(m).toEqual({ WhoId: null, WhatId: null, Subject: "subject" });
  });
});

describe("coerce", () => {
  const f = (column: string) => {
    const fd =
      CRM_OBJECTS.opportunity.fields.find((x) => x.column === column) ??
      CRM_OBJECTS.lead.fields.find((x) => x.column === column);
    if (!fd) throw new Error(`no field ${column}`);
    return fd;
  };
  it("parses numbers, dates and booleans", () => {
    expect(coerce(f("amount"), "$1,200.50")).toEqual({ value: 1200.5 });
    expect(coerce(f("close_date"), "12/3/2026")).toEqual({
      value: "2026-12-03",
    });
    expect(coerce(f("is_private"), "Yes")).toEqual({ value: true });
    const bad = coerce(f("amount"), "lots");
    expect("error" in bad && bad.error).toMatch(/isn't a number/);
    expect(parseDate("2026-12-03T10:00:00.000Z")).toBe("2026-12-03");
    expect(parseDate("next week")).toBeNull();
  });
});

describe("planImport", () => {
  const csv = parseCsv(
    [
      "Id,Name,Type,Tier__c,BillingCity,Owner Email",
      "001A,Northwind Traders,Customer - Direct,Gold,Nashville,jordan@co.test",
      "001B,Adventure Works,Prospect,,Phoenix,",
      ",,Prospect,,Nowhere,",
      "001C,Coho Vineyard,Partner,,Napa,",
      "001A,Northwind Again,Prospect,,Nashville,",
      "001D,Fourth Coffee,Prospect,Platinum,Seattle,",
    ].join("\n"),
  );
  const [headers = [], ...rows] = csv;
  const mapping = autoMap(headers, accountFields, "salesforce");
  const plan = planImport({
    object: "account",
    headers,
    rows,
    mapping,
    fields: accountFields,
    picklists: { type: new Set(["Prospect", "Customer - Direct"]) },
    existing: {
      ...empty(),
      bySfId: new Map([["001A", "00000000-0000-4000-8000-0000000000a1"]]),
    },
    lookups: {},
    members: new Map([
      ["jordan@co.test", "00000000-0000-4000-8000-0000000000b1"],
    ]),
    matchBy: "external_id_then_key",
    defaultOwnerId: "00000000-0000-4000-8000-0000000000b2",
  });

  it("creates, updates and explains skips", () => {
    expect(plan.update.map((r) => [r.title, r.id, r.values.owner_id])).toEqual([
      [
        "Northwind Traders",
        "00000000-0000-4000-8000-0000000000a1",
        "00000000-0000-4000-8000-0000000000b1",
      ],
    ]);
    expect(
      plan.create.map((r) => [r.title, r.values.owner_id, r.values.sf_id]),
    ).toEqual([
      ["Adventure Works", "00000000-0000-4000-8000-0000000000b2", "001B"],
    ]);
    expect(plan.update[0]?.custom).toEqual({ Tier__c: "Gold" });
    const reasons = Object.fromEntries(
      plan.skipped.map((s) => [s.row, s.reason]),
    );
    expect(reasons[4]).toMatch(/Account Name is required/);
    expect(reasons[5]).toMatch(/Type "Partner" isn't a Type value/);
    expect(reasons[6]).toMatch(/Salesforce Id 001A is also in row 2/);
    expect(reasons[7]).toMatch(/Tier "Platinum"/);
    expect(plan.unknownValues).toEqual([
      { field: "type", value: "Partner" },
      { field: "Tier__c", value: "Platinum" },
    ]);
  });

  it("resolves lookups by Salesforce id or name", () => {
    const fields = [...CRM_OBJECTS.contact.fields];
    expect(referencedObjects(fields)).toEqual(["account", "contact"]);
    const p = planImport({
      object: "contact",
      headers: ["LastName", "AccountId", "Email"],
      rows: [
        ["Chen", "001A", "maya@n.test"],
        ["Okafor", "Acme Logistics", "dan@a.test"],
        ["Ghost", "001Z", ""],
      ],
      mapping: {
        LastName: "last_name",
        AccountId: "account_id",
        Email: "email",
      },
      fields,
      picklists: {},
      existing: {
        ...empty(),
        byEmail: new Map([
          ["dan@a.test", "00000000-0000-4000-8000-0000000000c2"],
        ]),
      },
      lookups: {
        account: idx({
          bySfId: [["001A", "00000000-0000-4000-8000-0000000000a1"]],
          byTitle: [["acme logistics", "00000000-0000-4000-8000-0000000000a2"]],
        }),
      },
      members: new Map(),
      matchBy: "external_id_then_key",
      defaultOwnerId: "00000000-0000-4000-8000-0000000000b2",
    });
    expect(p.create[0]?.values.account_id).toBe(
      "00000000-0000-4000-8000-0000000000a1",
    );
    expect(p.update[0]).toMatchObject({
      id: "00000000-0000-4000-8000-0000000000c2",
      values: { account_id: "00000000-0000-4000-8000-0000000000a2" },
    });
    expect(p.skipped[0]?.reason).toMatch(/doesn't match an? account/);
  });
});
