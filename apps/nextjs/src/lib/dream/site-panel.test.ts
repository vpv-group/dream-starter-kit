import { describe, expect, it } from "vitest";

import type { ConnectionsSummary } from "~/lib/admin/connections/types";
import { registryDetailsFromReply } from "./site-core";
import {
  hasRegistryDetails,
  registryDetailsOf,
  sitePanelView,
} from "./site-panel";

const HREF = "/admin/connections";
const SUMMARY: ConnectionsSummary = {
  total: 6,
  connected: 4,
  requiredMissing: 0,
  errors: 0,
};
const EMPTY = {
  siteKind: null,
  licenseSource: null,
  licenseUntil: null,
  productionDomain: null,
};

describe("sitePanelView", () => {
  it("without registry details the panel is unchanged", () => {
    expect(sitePanelView(EMPTY, SUMMARY, HREF)).toEqual({
      kind: null,
      lines: [],
      connections: null,
    });
    expect(hasRegistryDetails(EMPTY)).toBe(false);
  });

  it("production on the owner's plan, until a date", () => {
    expect(
      sitePanelView(
        {
          ...EMPTY,
          siteKind: "production",
          licenseSource: "owner",
          licenseUntil: "2027-03-01T00:00:00.000Z",
        },
        SUMMARY,
        HREF,
      ),
    ).toEqual({
      kind: { label: "Production", pillStyle: "success" },
      lines: ["License: your plan until Mar 1, 2027"],
      connections: { text: "4 of 6 connected", href: HREF },
    });
  });

  it("the owner's plan under its older name, and with no end date", () => {
    for (const licenseSource of ["owner", "owner_plan"]) {
      expect(
        sitePanelView(
          { ...EMPTY, siteKind: "production", licenseSource },
          null,
          HREF,
        ).lines,
      ).toEqual(["License: your plan"]);
    }
  });

  it("staging names its production site; an assigned license", () => {
    const view = sitePanelView(
      {
        siteKind: "staging",
        licenseSource: "assigned",
        licenseUntil: null,
        productionDomain: "www.acme.com",
      },
      null,
      HREF,
    );
    expect(view.kind).toEqual({ label: "Staging", pillStyle: "warning" });
    expect(view.lines).toEqual([
      "Staging site for www.acme.com",
      "License: assigned from another account",
    ]);
    expect(view.connections).toBeNull();
  });

  it("free has no end date; unknown sources and kinds stay generic", () => {
    expect(
      sitePanelView(
        {
          ...EMPTY,
          siteKind: "production",
          licenseSource: "free",
          licenseUntil: "2027-03-01T00:00:00.000Z",
        },
        null,
        HREF,
      ).lines,
    ).toEqual(["License: Free"]);
    const other = sitePanelView(
      {
        ...EMPTY,
        siteKind: "something-new",
        licenseSource: "some_other_source",
        licenseUntil: "2027-03-01T00:00:00.000Z",
      },
      { ...SUMMARY, requiredMissing: 1, errors: 2 },
      HREF,
    );
    expect(other.kind).toBeNull();
    expect(other.lines).toEqual(["License: a provided plan until Mar 1, 2027"]);
    expect(
      sitePanelView(
        { ...EMPTY, siteKind: "production", licenseSource: "another_source" },
        null,
        HREF,
      ).lines,
    ).toEqual(["License: a provided plan"]);
    expect(other.connections?.text).toBe(
      "4 of 6 connected · 1 required missing · 2 errors",
    );
  });

  it("an empty connections run shows no summary", () => {
    expect(
      sitePanelView(
        { ...EMPTY, siteKind: "production" },
        { total: 0, connected: 0, requiredMissing: 0, errors: 0 },
        HREF,
      ).connections,
    ).toBeNull();
  });
});

/**
 * The shared contract with the registry (packages/mod-kit/contracts): the
 * panel must read the replies it documents, so the wording never depends
 * on a value the registry doesn't send.
 */
describe("site registry contract → the panel", async () => {
  const { default: contract } =
    (await import("../../../../../packages/mod-kit/contracts/site-registry.json")) as {
      default: {
        register: { response: { body: unknown } };
        heartbeat: { response: { body: unknown } };
      };
    };
  const linesFor = (reply: unknown) => {
    const details = registryDetailsFromReply(reply);
    if (!details) throw new Error("the reply carries no site details");
    return sitePanelView(details, null, HREF);
  };

  it("a new site's registration reply: production, the free license", () => {
    const view = linesFor(contract.register.response.body);
    expect(view.kind?.label).toBe("Production");
    expect(view.lines).toEqual(["License: Free"]);
  });

  it("a check-in reply for a staging site on the owner's plan", () => {
    const view = linesFor(contract.heartbeat.response.body);
    expect(view.kind?.label).toBe("Staging");
    expect(view.lines).toEqual([
      "Staging site for app.example.com",
      "License: your plan",
    ]);
  });
});

describe("registryDetailsOf", () => {
  it("reads the global's fields, ignoring empty or wrong values", () => {
    expect(registryDetailsOf(null)).toEqual(EMPTY);
    expect(
      registryDetailsOf({
        siteKind: "staging",
        licenseSource: "",
        licenseUntil: 5,
        productionDomain: "www.acme.com",
        licenseKey: "never read",
      }),
    ).toEqual({
      ...EMPTY,
      siteKind: "staging",
      productionDomain: "www.acme.com",
    });
  });
});
