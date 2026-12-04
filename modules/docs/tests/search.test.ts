import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  INDEX_TTL_MS,
  indexDoc,
  loadDocsIndex,
  resetDocsIndex,
  scoreDocs,
} from "../src/server/search";

const body = (text: string) => ({
  root: { children: [{ children: [{ text }] }] },
});

const doc = (n: number, extra: Record<string, unknown> = {}) => ({
  id: n,
  title: `Page ${n}`,
  slug: `page-${n}`,
  body: body(`body of page ${n}`),
  ...extra,
});

function fakePayload(total: number, perPage = 100) {
  const find = vi.fn(({ page }: { page: number }) => {
    const start = (page - 1) * perPage;
    const docs = Array.from(
      { length: Math.max(0, Math.min(perPage, total - start)) },
      (_, i) => doc(start + i + 1),
    );
    return Promise.resolve({ docs, hasNextPage: start + perPage < total });
  });
  return { find } as unknown as Parameters<typeof loadDocsIndex>[0] & {
    find: typeof find;
  };
}

describe("scoreDocs", () => {
  const docs = [
    indexDoc(doc(1, { title: "Webhooks", body: body("sending events") })),
    indexDoc(doc(2, { title: "Auth", body: body("webhooks are signed") })),
    indexDoc(doc(3, { title: "Billing", body: body("plans") })),
  ];

  it("ranks a title match above a body match", () => {
    expect(scoreDocs("webhooks", docs, 8).map((d) => d.slug)).toEqual([
      "page-1",
      "page-2",
    ]);
  });

  it("returns nothing for an empty or unmatched query", () => {
    expect(scoreDocs("   ", docs, 8)).toEqual([]);
    expect(scoreDocs("zzz", docs, 8)).toEqual([]);
  });

  it("honours k", () => {
    expect(scoreDocs("webhooks", docs, 1)).toHaveLength(1);
  });
});

describe("loadDocsIndex", () => {
  beforeEach(() => resetDocsIndex());

  it("reads every page of results, not just the first 500 docs", async () => {
    const payload = fakePayload(1250);
    const docs = await loadDocsIndex(payload);
    expect(docs).toHaveLength(1250);
    expect(payload.find).toHaveBeenCalledTimes(13);
  });

  it("serves a burst from the cache and refreshes after the TTL", async () => {
    const payload = fakePayload(3);
    await loadDocsIndex(payload, 1_000);
    await loadDocsIndex(payload, 1_000 + INDEX_TTL_MS - 1);
    expect(payload.find).toHaveBeenCalledTimes(1);
    await loadDocsIndex(payload, 1_000 + INDEX_TTL_MS);
    expect(payload.find).toHaveBeenCalledTimes(2);
  });
});
