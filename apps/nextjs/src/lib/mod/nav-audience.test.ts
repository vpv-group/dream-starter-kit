import { describe, expect, it } from "vitest";

import { webNavAudienceAllows } from "./nav-audience";

const rows = [
  { key: "everyone", audience: "everyone" },
  { key: "staff", audience: "staff" },
  { key: "members", audience: "members" },
  { key: "default", audience: null },
];
const visible = (viewer: { isStaff: boolean; previewAsMember: boolean }) =>
  rows.filter((r) => webNavAudienceAllows(r, viewer)).map((r) => r.key);

describe("webNavAudienceAllows", () => {
  it("members see everything but staff-only entries", () => {
    expect(visible({ isStaff: false, previewAsMember: false })).toEqual([
      "everyone",
      "members",
      "default",
    ]);
  });

  it("staff see every entry, members-only ones included", () => {
    expect(visible({ isStaff: true, previewAsMember: false })).toEqual([
      "everyone",
      "staff",
      "members",
      "default",
    ]);
  });

  it("staff previewing an account see exactly the member menu", () => {
    expect(visible({ isStaff: true, previewAsMember: true })).toEqual(
      visible({ isStaff: false, previewAsMember: false }),
    );
  });

  it("a preview flag without staff changes nothing", () => {
    expect(visible({ isStaff: false, previewAsMember: true })).toEqual(
      visible({ isStaff: false, previewAsMember: false }),
    );
  });
});
