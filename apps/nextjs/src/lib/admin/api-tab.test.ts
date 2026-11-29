import type { CollectionConfig, PayloadRequest } from "payload";
import { describe, expect, it } from "vitest";

import { adminOnlyApiTab } from "./api-tab";

const posts: CollectionConfig = { slug: "posts", fields: [] };

function condition(config: CollectionConfig) {
  const tab = config.admin?.components?.views?.edit?.api?.tab as
    { condition?: (a: { req: PayloadRequest }) => boolean } | undefined;
  return (roles: string[]) =>
    tab?.condition?.({
      req: { user: { roles } } as unknown as PayloadRequest,
    });
}

describe("adminOnlyApiTab", () => {
  it("shows the API tab to admins only", () => {
    const check = condition(adminOnlyApiTab(posts));
    expect(check(["admin"])).toBe(true);
    expect(check(["editor"])).toBe(false);
    expect(check(["author"])).toBe(false);
  });

  it("leaves a config that hides the API alone", () => {
    const hidden: CollectionConfig = {
      ...posts,
      admin: { hideAPIURL: true },
    };
    expect(adminOnlyApiTab(hidden)).toBe(hidden);
  });
});
