import { describe, expect, it } from "vitest";

import {
  androidAssetLinks,
  APP_LINK_PATHS,
  appleAppSiteAssociation,
} from "./native-app-links";

const FP =
  "AA:BB:CC:DD:EE:FF:00:11:22:33:44:55:66:77:88:99:AA:BB:CC:DD:EE:FF:00:11:22:33:44:55:66:77:88:99";

describe("appleAppSiteAssociation", () => {
  it("is null until an app id is configured", () => {
    expect(appleAppSiteAssociation(undefined)).toBeNull();
    expect(appleAppSiteAssociation("")).toBeNull();
    expect(appleAppSiteAssociation("not-an-app-id")).toBeNull();
  });

  it("lists valid app ids and claims only the app link paths", () => {
    const doc = appleAppSiteAssociation(
      " ABCDE12345.com.example.app , bad, FGHIJ67890.com.example.beta",
    );
    expect(doc?.applinks.details[0]?.appIDs).toEqual([
      "ABCDE12345.com.example.app",
      "FGHIJ67890.com.example.beta",
    ]);
    expect(doc?.applinks.details[0]?.components.map((c) => c["/"])).toEqual([
      ...APP_LINK_PATHS,
    ]);
  });
});

describe("androidAssetLinks", () => {
  it("is null without a package and a valid fingerprint", () => {
    expect(androidAssetLinks(undefined, FP)).toBeNull();
    expect(androidAssetLinks("com.example.app", undefined)).toBeNull();
    expect(androidAssetLinks("com.example.app", "AB:CD")).toBeNull();
    expect(androidAssetLinks("not a package", FP)).toBeNull();
  });

  it("delegates URL handling to the app, fingerprints uppercased", () => {
    expect(androidAssetLinks("com.example.app", FP.toLowerCase())).toEqual([
      {
        relation: ["delegate_permission/common.handle_all_urls"],
        target: {
          namespace: "android_app",
          package_name: "com.example.app",
          sha256_cert_fingerprints: [FP],
        },
      },
    ]);
  });
});
