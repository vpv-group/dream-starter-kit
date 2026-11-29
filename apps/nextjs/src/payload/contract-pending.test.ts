/* eslint-disable no-restricted-properties, turbo/no-undeclared-env-vars -- the hook reads raw process.env (Payload's own PAYLOAD_MIGRATING) */
import {
  getTableConfig,
  pgTable,
  serial,
} from "@payloadcms/db-postgres/drizzle/pg-core";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  keepContractPendingColumns,
  keepContractPendingTables,
} from "./contract-pending";

type HookArgs = Parameters<typeof keepContractPendingTables>[0];

const users = pgTable("users", { id: serial("id").primaryKey() });
const args = () =>
  ({
    schema: { enums: {}, relations: {}, tables: { users } },
  }) as unknown as HookArgs;

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("keepContractPendingTables", () => {
  it("declares device_tokens exactly as its migration created it (dev push)", async () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("PAYLOAD_MIGRATING", "");
    const schema = await keepContractPendingTables(args());
    const table = schema.tables.device_tokens;
    expect(table).toBeDefined();
    const config = getTableConfig(table as never);
    expect(config.schema).toBe("cms");
    expect(config.columns.map((c) => c.name)).toContain("platform");
    expect(config.indexes.map((i) => i.config.name).sort()).toEqual([
      "device_tokens_created_at_idx",
      "device_tokens_token_idx",
      "device_tokens_updated_at_idx",
      "device_tokens_user_idx",
    ]);
    expect(config.foreignKeys.map((f) => f.getName())).toEqual([
      "device_tokens_user_id_users_id_fk",
    ]);
    expect(schema.enums.enum_device_tokens_platform).toBeDefined();
    // The collection schema itself is untouched.
    expect(schema.tables.users).toBe(users);
  });

  it("leaves the schema alone for the migrate commands and production", async () => {
    vi.stubEnv("PAYLOAD_MIGRATING", "true");
    const input = args();
    expect(await keepContractPendingTables(input)).toBe(input.schema);
    vi.stubEnv("PAYLOAD_MIGRATING", "");
    vi.stubEnv("NODE_ENV", "production");
    expect(await keepContractPendingTables(input)).toBe(input.schema);
  });
});

describe("keepContractPendingColumns", () => {
  type ColumnArgs = Parameters<typeof keepContractPendingColumns>[0];
  const comments = pgTable("comments", { id: serial("id").primaryKey() });
  const posts = pgTable("community_posts", { id: serial("id").primaryKey() });
  const run = () => {
    const extendTable = vi.fn();
    void keepContractPendingColumns({
      schema: {
        enums: {},
        relations: {},
        tables: { comments, community_posts: posts },
      },
      extendTable,
    } as unknown as ColumnArgs);
    return extendTable;
  };

  it("keeps the removed counters in the pushed schema (dev push)", () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("PAYLOAD_MIGRATING", "");
    const calls = run().mock.calls.map((call) =>
      Object.keys((call[0] as { columns: Record<string, unknown> }).columns),
    );
    expect(calls).toEqual([["like_count"], ["like_count", "comment_count"]]);
  });

  it("leaves migrations and production alone", () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("PAYLOAD_MIGRATING", "true");
    expect(run()).not.toHaveBeenCalled();
    vi.stubEnv("PAYLOAD_MIGRATING", "");
    vi.stubEnv("NODE_ENV", "production");
    expect(run()).not.toHaveBeenCalled();
  });
});
