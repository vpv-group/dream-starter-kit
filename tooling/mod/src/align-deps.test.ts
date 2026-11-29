import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

import type { Manifest } from "./align-deps";
import {
  alignInstalledModules,
  alignManifest,
  highestCompatible,
  hostSpecs,
  peerSpecs,
  readAlignTargets,
} from "./align-deps";

describe("hostSpecs", () => {
  it("keeps the spec the app's packages agree on, skipping workspace links", () => {
    const host = hostSpecs([
      {
        dependencies: { "expo-router": "~58.0.33", "@acme/ui": "workspace:*" },
      },
      { dependencies: { "expo-router": "~58.0.33", zod: "catalog:" } },
      { devDependencies: { typescript: "catalog:" } },
    ]);
    expect(Object.fromEntries(host)).toEqual({
      "expo-router": "~58.0.33",
      zod: "catalog:",
      typescript: "catalog:",
    });
  });

  it("drops a package the app's own packages disagree on", () => {
    const host = hostSpecs([
      { dependencies: { lodash: "^4.17.0" } },
      { dependencies: { lodash: "^4.18.0" } },
    ]);
    expect(host.has("lodash")).toBe(false);
  });
});

describe("alignManifest", () => {
  const host = new Map([
    ["expo-router", "~58.0.33"],
    ["zod", "catalog:"],
  ]);

  it("moves the module to the app's specs, catalog included", () => {
    const mod: Manifest = {
      dependencies: {
        "expo-router": "~58.0.30",
        zod: "4.6.7",
        "expo-document-picker": "~58.0.5",
        "@acme/api": "workspace:*",
      },
    };
    expect(alignManifest(mod, host)).toEqual([
      "expo-router: ~58.0.30 → ~58.0.33",
      "zod: 4.6.7 → catalog:",
    ]);
    expect(mod.dependencies).toEqual({
      "expo-router": "~58.0.33",
      zod: "catalog:",
      "expo-document-picker": "~58.0.5",
      "@acme/api": "workspace:*",
    });
  });

  it("changes nothing when the module already matches", () => {
    const mod: Manifest = { devDependencies: { "expo-router": "~58.0.33" } };
    expect(alignManifest(mod, host)).toEqual([]);
  });
});

describe("highestCompatible", () => {
  it("picks the highest spec within one major", () => {
    expect(highestCompatible(["^7.0.1", "^7.1.0", "~7.0.9"])).toBe("^7.1.0");
  });

  it("prefers the wider range for the same version", () => {
    expect(highestCompatible(["7.1.0", "~7.1.0", "^7.1.0"])).toBe("^7.1.0");
  });

  it("keeps 0.x on one minor", () => {
    expect(highestCompatible(["^0.4.1", "^0.4.3"])).toBe("^0.4.3");
    expect(highestCompatible(["^0.4.1", "^0.5.0"])).toBeUndefined();
  });

  it("leaves a different major or an unusual spec alone", () => {
    expect(highestCompatible(["^6.0.0", "^7.0.0"])).toBeUndefined();
    expect(highestCompatible(["^7.0.0", ">=7.1.0"])).toBeUndefined();
    expect(highestCompatible(["^7.0.0", "^7.1.0-beta.1"])).toBeUndefined();
  });
});

describe("peerSpecs", () => {
  it("covers only packages the app doesn't declare and modules disagree on", () => {
    const peers = peerSpecs(
      [
        {
          dependencies: {
            "@stripe/stripe-js": "^7.0.0",
            "expo-router": "~58.0.30",
            lodash: "^4.17.0",
          },
        },
        {
          dependencies: {
            "@stripe/stripe-js": "^7.1.0",
            "expo-router": "~58.0.20",
            "@acme/api": "workspace:*",
          },
        },
      ],
      new Set(["expo-router"]),
    );
    expect(Object.fromEntries(peers)).toEqual({
      "@stripe/stripe-js": "^7.1.0",
    });
  });
});

describe("alignInstalledModules", () => {
  it("rewrites only modules that differ, keeping the file's layout", () => {
    const root = mkdtempSync(path.join(tmpdir(), "align-"));
    const write = (rel: string, json: unknown) => {
      mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
      writeFileSync(path.join(root, rel), `${JSON.stringify(json, null, 2)}\n`);
    };
    write("package.json", { devDependencies: { prettier: "catalog:" } });
    write("apps/expo/package.json", {
      dependencies: { "expo-router": "~58.0.33" },
    });
    write("modules/projects/package.json", {
      name: "@acme/mod-projects",
      dependencies: { "expo-router": "~58.0.30" },
      peerDependencies: { "expo-router": "*" },
    });
    write("modules/crm/package.json", {
      dependencies: { "expo-router": "~58.0.33" },
    });

    expect(alignInstalledModules(root)).toEqual([
      { slug: "projects", changes: ["expo-router: ~58.0.30 → ~58.0.33"] },
    ]);
    expect(
      readFileSync(path.join(root, "modules/projects/package.json"), "utf8"),
    ).toBe(
      `${JSON.stringify(
        {
          name: "@acme/mod-projects",
          dependencies: { "expo-router": "~58.0.33" },
          peerDependencies: { "expo-router": "*" },
        },
        null,
        2,
      )}\n`,
    );
    expect(alignInstalledModules(root)).toEqual([]);
  });

  it("moves modules to each other's highest compatible spec", () => {
    const root = mkdtempSync(path.join(tmpdir(), "align-"));
    const write = (rel: string, json: unknown) => {
      mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
      writeFileSync(path.join(root, rel), `${JSON.stringify(json, null, 2)}\n`);
    };
    write("package.json", { devDependencies: { prettier: "catalog:" } });
    write("modules/payments/package.json", {
      dependencies: { "@stripe/stripe-js": "^7.0.0", stripe: "^19.0.0" },
    });
    write("modules/billing-adapter-stripe/package.json", {
      dependencies: { "@stripe/stripe-js": "^7.1.0", stripe: "^20.0.0" },
    });

    expect(alignInstalledModules(root)).toEqual([
      { slug: "payments", changes: ["@stripe/stripe-js: ^7.0.0 → ^7.1.0"] },
    ]);
    // A major-version split is left for a person (sherif reports it).
    const payments = JSON.parse(
      readFileSync(path.join(root, "modules/payments/package.json"), "utf8"),
    ) as Manifest;
    expect(payments.dependencies?.stripe).toBe("^19.0.0");
  });
});

describe("readAlignTargets", () => {
  it("lets an incoming module replace its installed copy", () => {
    const root = mkdtempSync(path.join(tmpdir(), "align-"));
    const write = (rel: string, json: unknown) => {
      mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
      writeFileSync(path.join(root, rel), `${JSON.stringify(json, null, 2)}\n`);
    };
    write("package.json", {});
    write("modules/crm/package.json", {
      dependencies: { "@ai-sdk/react": "^4.0.100" },
    });
    write("modules/chat/package.json", {
      dependencies: { "@ai-sdk/react": "^4.0.150" },
    });
    write("incoming/chat/package.json", {
      dependencies: { "@ai-sdk/react": "^4.0.189" },
    });

    expect(readAlignTargets(root).get("@ai-sdk/react")).toBe("^4.0.150");
    expect(
      readAlignTargets(root, { chat: path.join(root, "incoming/chat") }).get(
        "@ai-sdk/react",
      ),
    ).toBe("^4.0.189");
  });
});
