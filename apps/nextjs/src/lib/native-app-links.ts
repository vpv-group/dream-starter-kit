/**
 * Verified links between this site and its native app (iOS Universal Links,
 * Android App Links), so an auth email's link opens the app when it's
 * installed and the website when it isn't. docs/AUTH.md → Email links open
 * the app.
 *
 * The site proves it trusts the app by serving two files:
 *   /.well-known/apple-app-site-association  (iOS: the app's Team ID + bundle id)
 *   /.well-known/assetlinks.json             (Android: package + signing cert)
 * and the app claims the same host (`associatedDomains` / `intentFilters` in
 * apps/expo/app.config.ts, from EXPO_PUBLIC_APP_LINK_HOSTS). iOS and Android
 * check both sides, so another app can't claim these links.
 *
 * Only the paths below open the app; every other page stays on the website.
 */
import type { NativeAppInfo } from "@acme/app";

/** Pages an email links to that the app can finish itself. */
export const APP_LINK_PATHS = ["/confirm-email"] as const;

const APPLE_APP_ID_RE = /^[A-Z0-9]{10}\.[A-Za-z0-9.-]+$/;
const ANDROID_PACKAGE_RE = /^[a-zA-Z][\w]*(\.[a-zA-Z][\w]*)+$/;
const SHA256_FINGERPRINT_RE = /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/;

/** Splits a comma list, trimming and dropping empties. */
function list(value: string | undefined): string[] {
  return (value ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

/**
 * The apple-app-site-association document, or null when no valid app id is
 * configured (the route then answers 404). App ids are "<TeamID>.<bundle id>",
 * e.g. "ABCDE12345.com.example.app" (NATIVE_IOS_APP_IDS).
 */
export function appleAppSiteAssociation(appIdsEnv: string | undefined) {
  const appIDs = list(appIdsEnv).filter((id) => APPLE_APP_ID_RE.test(id));
  if (appIDs.length === 0) return null;
  return {
    applinks: {
      details: [
        {
          appIDs,
          components: APP_LINK_PATHS.map((path) => ({
            "/": path,
            comment: "Auth email links the app can finish",
          })),
        },
      ],
    },
  };
}

/**
 * The Digital Asset Links statement list for Android, or null when the
 * package or its signing certificate fingerprints aren't configured
 * (NATIVE_ANDROID_PACKAGE, NATIVE_ANDROID_CERT_SHA256 — the SHA-256 of the
 * app signing key, from Play Console or `eas credentials`).
 */
export function androidAssetLinks(
  packageEnv: string | undefined,
  fingerprintsEnv: string | undefined,
) {
  const packageName = packageEnv?.trim() ?? "";
  const fingerprints = list(fingerprintsEnv)
    .map((f) => f.toUpperCase())
    .filter((f) => SHA256_FINGERPRINT_RE.test(f));
  if (!ANDROID_PACKAGE_RE.test(packageName) || fingerprints.length === 0) {
    return null;
  }
  return [
    {
      relation: ["delegate_permission/common.handle_all_urls"],
      target: {
        namespace: "android_app",
        package_name: packageName,
        sha256_cert_fingerprints: fingerprints,
      },
    },
  ];
}

const URL_SCHEME_RE = /^[a-z][a-z0-9+.-]*$/i;

/**
 * What /confirm-email needs to offer "Open the app" on a phone browser: only
 * platforms whose verified links are configured (nothing set = the page signs
 * in on the website right away, as on a site with no app).
 */
export function nativeAppInfo(env: {
  NATIVE_IOS_APP_IDS?: string;
  NATIVE_ANDROID_PACKAGE?: string;
  NATIVE_ANDROID_CERT_SHA256?: string;
  NATIVE_APP_SCHEME?: string;
}): NativeAppInfo {
  const scheme = env.NATIVE_APP_SCHEME?.trim() ?? "";
  const android = androidAssetLinks(
    env.NATIVE_ANDROID_PACKAGE,
    env.NATIVE_ANDROID_CERT_SHA256,
  );
  return {
    ios: appleAppSiteAssociation(env.NATIVE_IOS_APP_IDS)
      ? { scheme: URL_SCHEME_RE.test(scheme) ? scheme : null }
      : null,
    android: android?.[0]
      ? { packageName: android[0].target.package_name }
      : null,
  };
}
