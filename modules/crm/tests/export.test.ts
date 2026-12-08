import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { describe, expect, it } from "vitest";

import type { LookupIndex } from "../src/data/import";
import { CRM_OBJECTS, mergeCustomFields, parseCsv } from "../src";
import { buildExportFiles, exportId } from "../src/data/export";
import { autoMap, planImport } from "../src/data/import";

const uuid = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const OWNER = uuid(900);

const territory = {
  object: "account",
  api_name: "Territory__c",
  label: "Territory",
  type: "text",
  required: false,
  help_text: null,
  section: "Additional Information",
  picklist_values: [],
  show_in_list: false,
  sort_order: 0,
  is_active: true,
  hubspot_property: null,
};

function exportFixture() {
  return buildExportFiles({
    records: {
      account: [
        {
          id: uuid(1),
          name: "Acme, Inc.",
          type: "Prospect",
          owner_id: OWNER,
          sf_id: "001A",
          custom_fields: { Territory__c: "West" },
        },
        {
          id: uuid(2),
          name: "Globex",
          type: "Customer - Direct",
          owner_id: OWNER,
          hs_object_id: "hs-9",
          custom_fields: {},
        },
      ],
      contact: [
        {
          id: uuid(3),
          first_name: "Ada",
          last_name: "Lovelace",
          email: "ada@acme.test",
          account_id: uuid(1),
          owner_id: OWNER,
        },
        {
          id: uuid(4),
          last_name: "Okafor",
          account_id: uuid(2),
          reports_to_id: uuid(3),
          owner_id: OWNER,
        },
      ],
      opportunity: [
        {
          id: uuid(5),
          name: "Acme deal",
          account_id: uuid(1),
          contact_id: uuid(3),
          amount: 1200,
          close_date: "2026-12-31",
          stage_name: "Propose",
          owner_id: OWNER,
        },
      ],
      task: [
        {
          id: uuid(6),
          subject: "=cmd|' /C calc'!A0",
          contact_id: uuid(3),
          status: "Not Started",
          priority: "High",
        },
      ],
    },
    fields: { account: mergeCustomFields("account", [territory]) },
    memberEmails: new Map([[OWNER, "avery@co.test"]]),
    tables: {
      associations: [
        {
          id: uuid(7),
          from_object: "contact",
          from_id: uuid(3),
          to_object: "account",
          to_id: uuid(2),
          label: "Partner",
        },
      ],
      empty: [],
    },
    exportedAt: "2026-11-19T00:00:00.000Z",
    workspace: { name: "Brightline", currency: "USD" },
  });
}

const indexOf = (rows: string[][]): LookupIndex => {
  const [h = [], ...body] = rows;
  const id = h.indexOf("Id");
  const name = h.includes("Name") ? h.indexOf("Name") : h.indexOf("LastName");
  return {
    bySfId: new Map(body.map((r, i) => [r[id] ?? "", uuid(100 + i)])),
    byHsId: new Map(),
    byTitle: new Map(
      body.map((r, i) => [(r[name] ?? "").toLowerCase(), uuid(100 + i)]),
    ),
  };
};

describe("export everything", () => {
  const files = exportFixture();

  it("writes one Salesforce file per object, Dream tables and a manifest", () => {
    expect(Object.keys(files).sort()).toEqual(
      [
        "Account.csv",
        "Case.csv",
        "Contact.csv",
        "Event.csv",
        "Lead.csv",
        "Note.csv",
        "Opportunity.csv",
        "Task.csv",
        "dream/associations.csv",
        "manifest.json",
      ].sort(),
    );
    const manifest = JSON.parse(files["manifest.json"] ?? "{}") as {
      files: Record<string, number>;
    };
    expect(manifest.files["Account.csv"]).toBe(2);
    expect(manifest.files["dream/associations.csv"]).toBe(1);
  });

  it("uses Salesforce Ids for records and lookups, with owner emails and custom fields", () => {
    const [header = [], acme = [], globex = []] = parseCsv(
      files["Account.csv"] ?? "",
    );
    expect(header).toEqual(
      expect.arrayContaining([
        "Id",
        "Name",
        "Type",
        "OwnerId",
        "Territory__c",
        "OwnerEmail",
        "HubSpotId",
      ]),
    );
    const col = (row: string[], h: string) => row[header.indexOf(h)];
    expect(col(acme, "Id")).toBe("001A");
    expect(col(acme, "Name")).toBe("Acme, Inc.");
    expect(col(acme, "Territory__c")).toBe("West");
    expect(col(acme, "OwnerEmail")).toBe("avery@co.test");
    expect(col(globex, "Id")).toBe(uuid(2));
    expect(col(globex, "HubSpotId")).toBe("hs-9");
    const [ch = [], ada = []] = parseCsv(files["Contact.csv"] ?? "");
    expect(ada[ch.indexOf("AccountId")]).toBe("001A");
    expect(exportId({ id: "x", sf_id: "" })).toBe("x");
  });

  it("neutralises spreadsheet formulas", () => {
    expect(files["Task.csv"]).toContain("'=cmd|");
  });

  it("re-imports: every column maps and lookups resolve", () => {
    const accountFields = mergeCustomFields("account", [territory]);
    const accounts = parseCsv(files["Account.csv"] ?? "");
    const [ah = [], ...arows] = accounts;
    const amap = autoMap(ah, accountFields, "salesforce");
    expect(Object.entries(amap).filter(([, t]) => t === null)).toEqual([]);
    const contacts = parseCsv(files["Contact.csv"] ?? "");
    const [ch = [], ...crows] = contacts;
    const cmap = autoMap(ch, [...CRM_OBJECTS.contact.fields], "salesforce");
    expect(Object.entries(cmap).filter(([, t]) => t === null)).toEqual([]);

    const empty = {
      bySfId: new Map(),
      byHsId: new Map(),
      byTitle: new Map(),
      byEmail: new Map(),
    };
    const aplan = planImport({
      object: "account",
      headers: ah,
      rows: arows,
      mapping: amap,
      fields: accountFields,
      picklists: { type: new Set(["Prospect", "Customer - Direct"]) },
      existing: empty,
      lookups: {},
      members: new Map([["avery@co.test", OWNER]]),
      matchBy: "external_id_then_key",
      defaultOwnerId: uuid(999),
    });
    expect(aplan.skipped).toEqual([]);
    expect(
      aplan.create.map((r) => [r.values.sf_id, r.values.owner_id, r.custom]),
    ).toEqual([
      ["001A", OWNER, { Territory__c: "West" }],
      [uuid(2), OWNER, { Territory__c: null }],
    ]);

    const cplan = planImport({
      object: "contact",
      headers: ch,
      rows: crows,
      mapping: cmap,
      fields: [...CRM_OBJECTS.contact.fields],
      picklists: {},
      existing: empty,
      lookups: { account: indexOf(accounts), contact: indexOf(contacts) },
      members: new Map([["avery@co.test", OWNER]]),
      matchBy: "external_id_then_key",
      defaultOwnerId: uuid(999),
    });
    expect(cplan.skipped).toEqual([]);
    expect(cplan.create.map((r) => r.values.account_id)).toEqual([
      uuid(100),
      uuid(101),
    ]);
  });

  it("zips and unzips losslessly", () => {
    const zip = zipSync(
      Object.fromEntries(
        Object.entries(files).map(([k, v]) => [k, strToU8(v)]),
      ),
    );
    const back = unzipSync(zip);
    expect(strFromU8(back["Account.csv"] ?? new Uint8Array())).toBe(
      files["Account.csv"],
    );
  });
});
