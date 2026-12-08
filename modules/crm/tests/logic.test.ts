import { describe, expect, it } from "vitest";

import type { FilterBuilder } from "../src";
import {
  applyFilters,
  buildQuerySpec,
  CRM_OBJECTS,
  csvCell,
  daysBetween,
  formatCurrency,
  formatDate,
  initials,
  listStateToParams,
  parseCsv,
  parseListState,
  percentChange,
  relativeDay,
  sanitizeSearch,
  str,
  toCsv,
} from "../src";
import {
  markdownPreview,
  parseInline,
  parseMarkdown,
  safeHref,
} from "../src/data/markdown";

const ctx = { userId: "u1", today: "2026-11-19" };

describe("list state", () => {
  it("parses and round-trips URL params, dropping unknown columns", () => {
    const p = new URLSearchParams(
      "view=my_open&q=acme&sort=-close_date&page=3&size=25&f=stage_name.in.Propose|Negotiate&f=evil;drop.eq.1",
    );
    const s = parseListState("opportunity", p);
    expect(s).toMatchObject({
      view: "my_open",
      q: "acme",
      sort: { column: "close_date", asc: false },
      page: 3,
      pageSize: 25,
      filters: [
        { column: "stage_name", op: "in", value: ["Propose", "Negotiate"] },
      ],
    });
    expect(
      parseListState("opportunity", listStateToParams("opportunity", s)),
    ).toEqual(s);
  });

  it("falls back to safe defaults", () => {
    const s = parseListState(
      "lead",
      new URLSearchParams("view=nope&page=-4&size=7&sort=password"),
    );
    expect(s).toMatchObject({
      view: "open",
      page: 1,
      pageSize: 10,
      sort: undefined,
    });
  });

  it("builds a query spec from the view, search and paging", () => {
    const s = parseListState(
      "opportunity",
      new URLSearchParams("view=my_open&q=a,b(c)&page=2"),
    );
    const spec = buildQuerySpec("opportunity", s, ctx);
    expect(spec.filters).toEqual([
      { column: "owner_id", op: "eq", value: "u1" },
      { column: "is_closed", op: "eq", value: "false" },
    ]);
    expect(spec.or).toBe("name.ilike.*a b c*,next_step.ilike.*a b c*");
    expect(spec.range).toEqual([10, 19]);
    expect(spec.order).toEqual({ column: "close_date", asc: true });
  });

  it("closing-this-month uses the current month", () => {
    const s = parseListState(
      "opportunity",
      new URLSearchParams("view=closing_this_month"),
    );
    const spec = buildQuerySpec("opportunity", s, ctx);
    expect(spec.filters).toContainEqual({
      column: "close_date",
      op: "gte",
      value: "2026-11-01",
    });
    expect(spec.filters).toContainEqual({
      column: "close_date",
      op: "lte",
      value: "2026-11-30",
    });
  });

  it("applies filters to a builder", () => {
    const calls: string[] = [];
    const qb: FilterBuilder<unknown> = new Proxy(
      {},
      {
        get:
          (_t, op: string) =>
          (...args: unknown[]) => {
            calls.push(`${op}:${JSON.stringify(args)}`);
            return qb;
          },
      },
    ) as FilterBuilder<unknown>;
    applyFilters(qb as never, {
      filters: [
        { column: "type", op: "in", value: ["A"] },
        { column: "website", op: "not_null" },
      ],
      or: "name.ilike.*x*",
      order: { column: "name", asc: true },
      range: [0, 9],
      recent: false,
    });
    expect(calls).toEqual([
      'in:["type",["A"]]',
      'not:["website","is",null]',
      'or:["name.ilike.*x*"]',
    ]);
  });

  it("sanitizes search terms for PostgREST", () => {
    expect(sanitizeSearch('  a,(b)*"c"%:d  ')).toBe("a b c d");
  });
});

describe("csv", () => {
  it("quotes and neutralises spreadsheet formulas", () => {
    expect(csvCell('say "hi", ok')).toBe('"say ""hi"", ok"');
    expect(csvCell("=HYPERLINK(1)")).toBe("'=HYPERLINK(1)");
    expect(csvCell("-12.5")).toBe("-12.5");
    expect(csvCell(null)).toBe("");
    expect(csvCell(true)).toBe("true");
  });

  it("writes Salesforce headers and Id = sf_id when known", () => {
    const fields = CRM_OBJECTS.account.fields.filter((f) =>
      ["name", "annual_revenue"].includes(f.column),
    );
    const csv = toCsv(
      [
        { id: "d1", sf_id: "001A", name: "Acme", annual_revenue: 10 },
        { id: "d2", sf_id: null, name: "Beta, Inc", annual_revenue: null },
      ],
      fields,
    );
    expect(csv).toBe(
      'Id,Name,AnnualRevenue\r\n001A,Acme,10\r\nd2,"Beta, Inc",\r\n',
    );
  });

  it("round-trips through the parser", () => {
    const rows = parseCsv('﻿a,b\r\n"x, y","he said ""no"""\n\n1,\n');
    expect(rows).toEqual([
      ["a", "b"],
      ["x, y", 'he said "no"'],
      ["1", ""],
    ]);
  });
});

describe("markdown", () => {
  it("parses headings, lists and inline marks", () => {
    const blocks = parseMarkdown(
      "# Title\n\nSome **bold** and *em*.\n- one\n- two\n1. first",
    );
    expect(blocks.map((b) => b.t)).toEqual(["h", "p", "ul", "ol"]);
    expect(parseInline("**b** `c`")).toEqual([
      { t: "strong", c: [{ t: "text", v: "b" }] },
      { t: "text", v: " " },
      { t: "code", v: "c" },
    ]);
  });

  it("never produces unsafe links or markup", () => {
    expect(safeHref("javascript:alert(1)")).toBeNull();
    const js = parseInline("[x](javascript:alert(1))");
    expect(js.every((n) => n.t === "text")).toBe(true);
    expect(js.map((n) => (n.t === "text" ? n.v : "")).join("")).toBe(
      "[x](javascript:alert(1))",
    );
    expect(parseInline("<img src=x onerror=alert(1)>")).toEqual([
      { t: "text", v: "<img src=x onerror=alert(1)>" },
    ]);
    expect(parseInline("[ok](https://a.example)")[0]).toMatchObject({
      t: "link",
      href: "https://a.example",
    });
  });

  it("makes plain previews", () => {
    expect(
      markdownPreview("## Next\n- **Send** [quote](https://x.example)", 20),
    ).toBe("Next Send quote");
  });
});

describe("format", () => {
  it("formats money, dates and deltas", () => {
    expect(formatCurrency(1234.5, "USD")).toBe("$1,235");
    expect(formatCurrency(1234.5, "USD", { cents: true })).toBe("$1,234.50");
    expect(formatCurrency(null)).toBe("");
    expect(formatDate("2026-12-12")).toBe("Dec 12, 2026");
    expect(daysBetween("2026-11-19", "2026-12-13")).toBe(24);
    expect(relativeDay("2026-11-20", "2026-11-19")).toBe("Tomorrow");
    expect(relativeDay("2026-12-13", "2026-11-19")).toBe("In 24 days");
    expect(percentChange(110, 100)).toBeCloseTo(10);
    expect(percentChange(5, 0)).toBeNull();
    expect(initials("Avery  Brooks")).toBe("AB");
    expect(str({ a: 1 })).toBe('{"a":1}');
  });
});
