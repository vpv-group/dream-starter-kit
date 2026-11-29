import type { PayloadRequest } from "payload";
import { describe, expect, it } from "vitest";

import { isWriter, publishedOwnOrStaff, staffOrOwnAuthor } from "./index";

const req = (roles: string[] | null) =>
  ({
    user: roles ? { id: 5, roles } : null,
  }) as unknown as PayloadRequest;
const run = (access: unknown, roles: string[] | null) =>
  (access as (a: { req: PayloadRequest }) => unknown)({ req: req(roles) });

describe("writer access (PLAN §25)", () => {
  it("lets staff and authors create", () => {
    expect(run(isWriter, ["author"])).toBe(true);
    expect(run(isWriter, ["editor"])).toBe(true);
    expect(run(isWriter, ["member"])).toBe(false);
  });

  it("limits an author to their own items", () => {
    expect(run(staffOrOwnAuthor("author"), ["editor"])).toBe(true);
    expect(run(staffOrOwnAuthor("author"), ["author"])).toEqual({
      author: { equals: 5 },
    });
    expect(run(staffOrOwnAuthor("author"), ["member"])).toBe(false);
  });

  it("shows an author published items plus their own drafts", () => {
    expect(run(publishedOwnOrStaff("author"), ["author"])).toEqual({
      or: [{ _status: { equals: "published" } }, { author: { equals: 5 } }],
    });
    expect(run(publishedOwnOrStaff("author"), null)).toEqual({
      _status: { equals: "published" },
    });
    expect(run(publishedOwnOrStaff("author"), ["admin"])).toBe(true);
  });
});
