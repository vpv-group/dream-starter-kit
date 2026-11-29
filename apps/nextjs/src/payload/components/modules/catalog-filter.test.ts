import { describe, expect, it } from "vitest";

import type { CatalogEntry } from "./use-modules-admin";
import { filterCatalog } from "./catalog-filter";

const entries: CatalogEntry[] = [
  {
    slug: "crm",
    name: "CRM",
    description: "Contacts and deals",
    repo: "x/crm",
  },
  { slug: "forms-pro", name: "Forms Pro", access: "paid" },
  { slug: "reminders", name: "Reminders", repo: "x/reminders" },
];
const none = new Set<string>();

describe("filterCatalog", () => {
  it("searches name, slug and description, ignoring case", () => {
    expect(
      filterCatalog(entries, "DEALS", "all", none).map((e) => e.slug),
    ).toEqual(["crm"]);
    expect(
      filterCatalog(entries, "forms-", "all", none).map((e) => e.slug),
    ).toEqual(["forms-pro"]);
  });

  it("filters free, paid and not installed", () => {
    expect(filterCatalog(entries, "", "paid", none).map((e) => e.slug)).toEqual(
      ["forms-pro"],
    );
    expect(filterCatalog(entries, "", "free", none)).toHaveLength(2);
    expect(
      filterCatalog(entries, "", "not-installed", new Set(["reminders"])).map(
        (e) => e.slug,
      ),
    ).toEqual(["crm", "forms-pro"]);
  });
});
