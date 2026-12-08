/* eslint-disable @typescript-eslint/require-await -- in-memory fakes implement async interfaces */
import { describe, expect, it } from "vitest";

import type { PushDeps } from "../src/sync/engine";
import type {
  Connection,
  ExternalLink,
  LocalRecord,
  OutboxChange,
  PushResult,
  SyncProvider,
} from "../src/sync/types";
import {
  inScope,
  isEcho,
  runPull,
  runPush,
  statusCategory,
  toLocalPatch,
  toWorkItem,
} from "../src/sync/engine";

const caseRow = (
  over: Partial<LocalRecord & { kind: "case" }> = {},
): LocalRecord & { kind: "case" } => ({
  kind: "case",
  id: "c1",
  case_number: "00001042",
  subject: "Printer offline",
  description: "It blinks.",
  status: "Working",
  priority: "High",
  type: "Problem",
  labels: ["bug"],
  account_id: "a1",
  updated_at: "2026-11-24T10:00:00Z",
  ...over,
});
const comment = (
  over: Partial<LocalRecord & { kind: "case_comment" }> = {},
): LocalRecord & { kind: "case_comment" } => ({
  kind: "case_comment",
  id: "k1",
  case_id: "c1",
  comment_body: "On it",
  is_published: true,
  origin: "crm",
  created_at: "2026-11-24T10:05:00Z",
  ...over,
});
const connection: Connection = {
  id: "conn",
  provider: "fake",
  label: "Fake",
  status: "active",
  direction: "both",
  config: {},
  cursor: null,
};
const change = (over: Partial<OutboxChange> = {}): OutboxChange => ({
  id: 1,
  connection_id: "conn",
  local_kind: "case",
  local_id: "c1",
  op: "upsert",
  changed_fields: [],
  changed_at: "2026-11-24T10:10:00Z",
  ...over,
});

/** An in-memory issue tracker. */
function fakeProvider() {
  const issues = new Map<
    string,
    { title: string; state: string; labels: string[]; comments: string[] }
  >();
  let seq = 0;
  const provider: SyncProvider = {
    slug: "fake",
    push: async (item, link) => {
      if (item.kind === "case") {
        const id = link?.external_id ?? `ISS-${++seq}`;
        issues.set(id, {
          title: item.workItem.title,
          state: item.workItem.statusCategory,
          labels: item.workItem.labels,
          comments: issues.get(id)?.comments ?? [],
        });
        return {
          externalId: id,
          externalUrl: `https://fake.test/${id}`,
          version: String(seq),
        };
      }
      if (!item.parentLink) return null;
      issues.get(item.parentLink.external_id)?.comments.push(item.comment.body);
      return { externalId: `CMT-${++seq}` };
    },
    pull: async (cursor) => ({
      changes: [
        {
          eventKey: "e1",
          kind: "case",
          externalId: "ISS-1",
          version: "9",
          patch: { statusCategory: "done", labels: ["bug", "p1"] },
        },
      ],
      cursor: { since: (cursor as { since?: number } | null)?.since ?? 0 + 1 },
    }),
  };
  return { provider, issues };
}

function memoryDeps(
  changes: OutboxChange[],
  records: Record<string, LocalRecord>,
) {
  const links = new Map<string, ExternalLink>();
  const done: { ids: number[]; error?: string }[] = [];
  const deps: PushDeps = {
    claim: async () => changes,
    load: async (_kind, id) => records[id] ?? null,
    link: async (kind, id) => links.get(`${kind}:${id}`) ?? null,
    saveLink: async (kind, id, r: PushResult) => {
      links.set(`${kind}:${id}`, {
        connection_id: "conn",
        local_kind: kind,
        local_id: id,
        external_id: r.externalId,
        external_url: r.externalUrl ?? null,
        external_version: r.version ?? null,
        last_synced_at: "2026-11-24T10:20:00Z",
      });
    },
    complete: async (ids, error) => {
      done.push({ ids, error });
    },
  };
  return { deps, links, done };
}

const ctx = {
  connection,
  siteUrl: "https://app.test",
  secret: async () => null,
};

describe("work item mapping", () => {
  it("maps a case to tracker fields", () => {
    expect(toWorkItem(caseRow(), {}, "https://app.test/")).toMatchObject({
      title: "Printer offline",
      statusCategory: "in_progress",
      priority: "high",
      labels: ["bug"],
      url: "https://app.test/a/crm/cases/c1",
    });
    expect(toWorkItem(caseRow({ subject: null, priority: null })).title).toBe(
      "Case 00001042",
    );
  });
  it("maps statuses both ways, with overrides", () => {
    expect(statusCategory("Closed")).toBe("done");
    expect(statusCategory("Resolved by phone")).toBe("done");
    expect(
      statusCategory("Escalated", { statusMap: { Escalated: "todo" } }),
    ).toBe("todo");
    expect(
      toLocalPatch({
        eventKey: "x",
        kind: "case",
        externalId: "1",
        patch: { statusCategory: "canceled", priority: "urgent" },
      }),
    ).toEqual({ status: "Closed", priority: "High" });
  });
});

describe("scope and echoes", () => {
  it("filters by type, label and account; comments by visibility", () => {
    expect(inScope(caseRow(), null, { types: ["Question"] })).toBe(false);
    expect(
      inScope(caseRow(), null, { labels: ["bug"], accountIds: ["a1"] }),
    ).toBe(true);
    expect(inScope(comment({ is_published: false }), caseRow())).toBe(false);
    expect(
      inScope(comment({ is_published: false }), caseRow(), { comments: "all" }),
    ).toBe(true);
    expect(
      inScope(comment({ origin: "sync" }), caseRow(), { comments: "all" }),
    ).toBe(false);
  });
  it("treats changes older than the last sync as echoes", () => {
    const link = { last_synced_at: "2026-11-24T10:15:00Z" } as ExternalLink;
    expect(isEcho(change({ changed_at: "2026-11-24T10:14:00Z" }), link)).toBe(
      true,
    );
    expect(isEcho(change({ changed_at: "2026-11-24T10:16:00Z" }), link)).toBe(
      false,
    );
    expect(isEcho(change(), null)).toBe(false);
  });
});

describe("runPush with a fake provider", () => {
  it("creates the issue, then its comment on it; skips internal notes", async () => {
    const { provider, issues } = fakeProvider();
    const records = {
      c1: caseRow(),
      k1: comment(),
      k2: comment({ id: "k2", is_published: false }),
    };
    const { deps, links, done } = memoryDeps(
      [
        change(),
        change({ id: 2, local_kind: "case_comment", local_id: "k1" }),
        change({ id: 3, local_kind: "case_comment", local_id: "k2" }),
      ],
      records,
    );
    const counts = await runPush(provider, ctx, deps);
    expect(counts).toEqual({ pushed: 2, skipped: 1, failed: 0 });
    expect(issues.get("ISS-1")).toMatchObject({
      title: "Printer offline",
      state: "in_progress",
      comments: ["On it"],
    });
    expect(links.get("case:c1")?.external_url).toBe("https://fake.test/ISS-1");
    expect(done.flatMap((d) => d.ids).sort()).toEqual([1, 2, 3]);
  });

  it("records provider errors per change without stopping", async () => {
    const { provider } = fakeProvider();
    const failing: SyncProvider = {
      ...provider,
      push: async () => {
        throw new Error("rate limited");
      },
    };
    const { deps, done } = memoryDeps([change()], { c1: caseRow() });
    expect(await runPush(failing, ctx, deps)).toEqual({
      pushed: 0,
      skipped: 0,
      failed: 1,
    });
    expect(done[0]).toEqual({ ids: [1], error: "rate limited" });
  });
});

describe("runPull", () => {
  it("maps external changes to CRM patches and saves the cursor", async () => {
    const { provider } = fakeProvider();
    const applied: Record<string, unknown>[] = [];
    let saved: unknown = null;
    const counts = await runPull(provider, ctx, {
      apply: async (_c, patch) => {
        applied.push(patch);
        return { status: "applied" };
      },
      saveCursor: async (c) => {
        saved = c;
      },
    });
    expect(counts).toEqual({ applied: 1 });
    expect(applied[0]).toEqual({ status: "Closed", labels: ["bug", "p1"] });
    expect(saved).toEqual({ since: 1 });
  });
});
