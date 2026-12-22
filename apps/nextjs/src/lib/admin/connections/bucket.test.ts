import { describe, expect, it } from "vitest";

import { classifyHeadBucketError } from "./bucket";

describe("classifyHeadBucketError", () => {
  it("sorts the store's answers", () => {
    expect(classifyHeadBucketError({ name: "NotFound" })).toBe("missing");
    expect(classifyHeadBucketError({ name: "NoSuchBucket" })).toBe("missing");
    expect(
      classifyHeadBucketError({ $metadata: { httpStatusCode: 404 } }),
    ).toBe("missing");
    expect(classifyHeadBucketError({ name: "Forbidden" })).toBe("denied");
    expect(
      classifyHeadBucketError({ $metadata: { httpStatusCode: 403 } }),
    ).toBe("denied");
    expect(
      classifyHeadBucketError({ $metadata: { httpStatusCode: 401 } }),
    ).toBe("denied");
  });

  it("leaves no answer at all to the caller", () => {
    expect(classifyHeadBucketError(new Error("ECONNREFUSED"))).toBeNull();
    expect(classifyHeadBucketError({ name: "TimeoutError" })).toBeNull();
    expect(classifyHeadBucketError(null)).toBeNull();
  });
});
