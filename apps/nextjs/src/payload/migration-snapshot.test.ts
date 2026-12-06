import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { SanitizedConfig } from "payload";
import { BasePayload } from "payload";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { findRepoRoot, readLock, repoIdentity } from "@acme/mod-tools";

/**
 * The committed Payload migrations match the config.
 *
 * `pnpm cms:migrate:create` writes a migration from the difference between
 * the schema the Payload config builds and the newest `.json` snapshot in
 * ./migrations. It never reads the database. This test builds the same
 * schema and expects it to equal that snapshot. It writes no files and needs
 * no database.
 *
 * It fails when:
 * - a list, global or field changed without a migration. `next dev` hides
 *   that, because it creates tables itself; production runs only the
 *   committed migrations;
 * - the newest snapshot is stale, so the next migration would repeat or undo
 *   SQL another migration already ships: two branches each added a migration,
 *   or a module left the kit (docs/MODULES.md → Payload snapshots after
 *   parallel branches).
 *
 * It compares the two snapshots itself. Asking drizzle-kit for the SQL would
 * stall the test run: when something might be a rename, drizzle-kit waits for
 * an answer at the terminal.
 *
 * It fails only for the kit itself: the kit's repository, with no module
 * added to it. Anywhere else the newest snapshot differs by design, and the
 * test reports the difference as a warning:
 * - a module added from a registry brings its migrations without a snapshot
 *   (an app, and the kit's own CI when it tests an official module);
 * - a kit update brings snapshots that don't know the app's own lists.
 */

const HERE = path.dirname(fileURLToPath(import.meta.url));
const MIGRATIONS_DIR = path.join(HERE, "migrations");
const KIT_REPO = "vpv-group/dream-starter-kit";

/** Snapshot keys that identify the file, not the schema. */
const BOOKKEEPING = new Set(["id", "prevId", "_meta", "version", "dialect"]);

/** The kit's repository (CI or a clone of it) with only its own modules. */
function isKitItself(): boolean {
  const repoRoot = findRepoRoot(HERE);
  try {
    if (repoIdentity(repoRoot) !== KIT_REPO) return false;
  } catch {
    return false; // no GITHUB_REPOSITORY and no git origin remote
  }
  return Object.values(readLock(repoRoot).modules).every(
    (mod) => mod.source === "local",
  );
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const short = (value: unknown) => {
  const text = String(JSON.stringify(value));
  return text.length > 60 ? `${text.slice(0, 57)}…` : text;
};

/**
 * One line per difference: `+` the config has it and the snapshot doesn't,
 * `-` the reverse, `~` both have it with different values. A table that is
 * missing on one side is one line, not one per column.
 */
function diffSnapshots(
  snapshot: unknown,
  config: unknown,
  at: string[] = [],
): string[] {
  if (!isRecord(snapshot) || !isRecord(config)) {
    return JSON.stringify(snapshot) === JSON.stringify(config)
      ? []
      : [`~ ${at.join(" › ")}: ${short(snapshot)} → ${short(config)}`];
  }
  const keys = new Set([...Object.keys(snapshot), ...Object.keys(config)]);
  return [...keys].sort().flatMap((key) => {
    if (at.length === 0 && BOOKKEEPING.has(key)) return [];
    const here = [...at, key];
    if (!(key in config)) return [`- ${here.join(" › ")}`];
    if (!(key in snapshot)) return [`+ ${here.join(" › ")}`];
    return diffSnapshots(snapshot[key], config[key], here);
  });
}

interface DrizzleSnapshot {
  version: string;
}

/** The parts of the Postgres adapter `migrate:create` itself uses. */
interface MigrationAdapter {
  requireDrizzleKit: () => {
    generateDrizzleJson: (schema: unknown) => DrizzleSnapshot;
    upSnapshot?: (snapshot: DrizzleSnapshot) => DrizzleSnapshot;
  };
  schema: unknown;
}

let snapshotFile: string | undefined;
let differences: string[] = [];

beforeAll(async () => {
  // Payload's migrate CLI sets this, and the kit's schema hooks read it
  // (payload/contract-pending.ts): the schema is then the real one, without
  // the tables and columns kept only for the previous release's code.
  vi.stubEnv("PAYLOAD_MIGRATING", "true");

  const loaded: SanitizedConfig = await (
    await import("../payload.config")
  ).default;
  // Without the email adapter (with SMTP set it would connect at start;
  // Payload then logs emails to the console) and without telemetry, so the
  // test makes no network call. The unit tests run without PAYLOAD_SECRET,
  // and the schema doesn't depend on it, so a placeholder stands in.
  const { email: _email, ...rest } = loaded;
  const config = {
    ...rest,
    secret: loaded.secret || "migration-snapshot-test",
    telemetry: false,
  } as SanitizedConfig;
  // The same start as `payload migrate:create`: the schema is built, and no
  // database connection is opened.
  const payload = await new BasePayload().init({
    config,
    disableDBConnect: true,
    disableOnInit: true,
  });
  const adapter = payload.db as unknown as MigrationAdapter;
  const { generateDrizzleJson, upSnapshot } = adapter.requireDrizzleKit();
  // Through JSON, as `migrate:create` writes it to a file: that drops the
  // keys drizzle-kit leaves undefined.
  const fromConfig = JSON.parse(
    JSON.stringify(generateDrizzleJson(adapter.schema)),
  ) as DrizzleSnapshot;

  // The newest snapshot by file name, as `migrate:create` picks it.
  snapshotFile = readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith(".json"))
    .sort()
    .at(-1);
  if (!snapshotFile) return;
  let committed = JSON.parse(
    readFileSync(path.join(MIGRATIONS_DIR, snapshotFile), "utf8"),
  ) as DrizzleSnapshot;
  if (upSnapshot && committed.version < fromConfig.version) {
    committed = upSnapshot(committed);
  }
  differences = diffSnapshots(committed, fromConfig);
}, 120_000);

afterAll(() => {
  vi.unstubAllEnvs();
});

describe("diffSnapshots", () => {
  const table = (columns: Record<string, unknown>) => ({ columns });

  it("reports nothing for equal snapshots, whatever their ids", () => {
    const tables = { "cms.posts": table({ title: { type: "varchar" } }) };
    expect(
      diffSnapshots({ id: "a", prevId: "0", tables }, { id: "b", tables }),
    ).toEqual([]);
  });

  it("reports added, removed and changed parts", () => {
    expect(
      diffSnapshots(
        {
          enums: { "cms.enum_old": { values: ["a"] } },
          tables: {
            "cms.gone": table({ id: { type: "serial" } }),
            "cms.posts": table({
              icon: { type: "varchar" },
              title: { type: "varchar", notNull: false },
            }),
          },
        },
        {
          enums: {},
          tables: {
            "cms.posts": table({
              iconRenamed: { type: "varchar" },
              title: { type: "varchar", notNull: true },
            }),
          },
        },
      ),
    ).toEqual([
      "- enums › cms.enum_old",
      "- tables › cms.gone",
      "- tables › cms.posts › columns › icon",
      "+ tables › cms.posts › columns › iconRenamed",
      "~ tables › cms.posts › columns › title › notNull: false → true",
    ]);
  });
});

describe("Payload migrations", () => {
  it("have a schema snapshot to compare against", () => {
    expect(snapshotFile).toBeDefined();
  });

  it("match the config (pnpm cms:migrate:create would write nothing)", () => {
    if (differences.length === 0) return;

    const inKit = isKitItself();
    const shown = differences.slice(0, inKit ? 30 : 8);
    const report = [
      `The Payload config differs from the newest snapshot (${snapshotFile}) in ${differences.length} place(s).`,
      "`+` the config has it and the snapshot doesn't, `-` the reverse, `~` it changed:",
      ...shown.map((line) => `  ${line}`),
      ...(differences.length > shown.length
        ? [`  … and ${differences.length - shown.length} more`]
        : []),
    ].join("\n");

    if (!inKit) {
      console.warn(
        `[cms-migrations] ${report}\nReported, not failed: a module from a registry or a kit update can cause this. Check it before your next \`pnpm cms:migrate:create\`, which would write these as SQL.`,
      );
      return;
    }
    expect.fail(
      [
        report,
        "",
        "Fix:",
        "- You changed a list, global or field: run `pnpm cms:migrate:create <name>`",
        "  (a module's own: `pnpm mod payload-migrate <slug> <desc>`) and commit the files.",
        "- Existing migrations already ship this change, or a module left the kit:",
        "  commit an empty `sync_snapshot_*` migration that carries the new snapshot",
        "  (docs/MODULES.md → Payload snapshots after parallel branches).",
      ].join("\n"),
    );
  });
});
