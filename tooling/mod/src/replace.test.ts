import { describe, expect, it } from "vitest";

import { deregisterHostMigration } from "./lifecycle";
import {
  carryPins,
  isConnectorConfig,
  payloadMigrationsToDeregister,
  planReplacements,
  readReplacesFromConfig,
  ReplaceError,
} from "./replace";

describe("reading a config", () => {
  it("reads replaces and whether it's a connector", () => {
    const text = `export default defineModule({
  slug: "slack",
  kind: "connector",
  requires: [],
  replaces: ["chat-adapter-slack", 'old-slack'],
  adapters: [{ for: "chat", server: true }],
});`;
    expect(readReplacesFromConfig(text)).toEqual([
      "chat-adapter-slack",
      "old-slack",
    ]);
    expect(isConnectorConfig(text)).toBe(true);
    expect(readReplacesFromConfig(`requires: ["chat"],`)).toEqual([]);
    // Before kit 2.21: an adapter or a settings tab makes it a connector.
    expect(
      isConnectorConfig(`  cms: {\n    settingsTabFor: "chat",\n  },`),
    ).toBe(true);
    expect(isConnectorConfig(`  adapter: { for: "billing" },`)).toBe(true);
    expect(isConnectorConfig(`  requires: ["chat"],`)).toBe(false);
  });
});

describe("planReplacements", () => {
  const chat = { slug: "chat", requires: [], tables: ["mod_chat_threads"] };
  const oldSlack = {
    slug: "chat-adapter-slack",
    requires: ["chat"],
    tables: [],
  };
  const slack = {
    slug: "slack",
    replaces: ["chat-adapter-slack"],
    connector: true,
  };

  it("replaces an installed, table-less module nothing else needs", () => {
    expect(planReplacements([slack], [chat, oldSlack])).toEqual([
      { slug: "chat-adapter-slack", by: "slack" },
    ]);
    // Nothing installed to replace: nothing to do.
    expect(planReplacements([slack], [chat])).toEqual([]);
  });

  it("refuses while another installed module requires it", () => {
    const helper = {
      slug: "slack-helper",
      requires: ["chat-adapter-slack"],
      tables: [],
    };
    expect(() => planReplacements([slack], [chat, oldSlack, helper])).toThrow(
      'slack replaces "chat-adapter-slack", which slack-helper still requires — update or remove it first',
    );
  });

  it("refuses a connector replacing a module with tables", () => {
    let err: unknown;
    try {
      planReplacements([{ ...slack, replaces: ["chat"] }], [chat]);
    } catch (e) {
      err = e;
    }
    expect(err).toBeInstanceOf(ReplaceError);
    expect((err as ReplaceError).problems).toEqual([
      'slack replaces "chat", which has tables (mod_chat_threads) — a connector can only replace a module without tables',
    ]);
  });
});

describe("carrying migration pins", () => {
  it("copies the old module's pins to the new keys, keeping both", () => {
    const pin = {
      version: "20261201000000",
      sha256: "abc",
      target: "20261201000000_mod_github_001_initial.sql",
    };
    const other = { ...pin, version: "20261202000000", sha256: "def" };
    const next = carryPins(
      {
        pins: {
          "projects-adapter-github/001_initial.sql": pin,
          "projects-adapter-github-x/001_initial.sql": other,
          "github/002_more.sql": other,
        },
      },
      "projects-adapter-github",
      "github",
    );
    expect(next.pins).toEqual({
      "projects-adapter-github/001_initial.sql": pin,
      "projects-adapter-github-x/001_initial.sql": other,
      "github/001_initial.sql": pin,
      "github/002_more.sql": other,
    });
  });

  it("never overwrites a pin the new module already has", () => {
    const old = { version: "1", sha256: "a", target: "a.sql" };
    const mine = { version: "2", sha256: "b", target: "b.sql" };
    expect(
      carryPins({ pins: { "a/x.sql": old, "b/x.sql": mine } }, "a", "b").pins[
        "b/x.sql"
      ],
    ).toBe(mine);
  });
});

describe("Payload migrations of a replaced module", () => {
  it("keeps the ones the new module ships under the same name", () => {
    expect(
      payloadMigrationsToDeregister(
        ["20260613_025126_ext_chat_adapter_slack_initial", "20261204_x"],
        ["20260613_025126_ext_chat_adapter_slack_initial", "20261210_new"],
      ),
    ).toEqual(["20261204_x"]);
    const index = `import * as migration_20261204_x from './20261204_x';

export const migrations = [
  {
    up: migration_20261204_x.up,
    down: migration_20261204_x.down,
    name: '20261204_x',
  },
];
`;
    expect(deregisterHostMigration(index, "20261204_x")).toBe(
      "\nexport const migrations = [\n];\n",
    );
  });
});
