import "server-only";

import { cache } from "react";
import { draftMode } from "next/headers";

import type { AuthSettings } from "@acme/app";
import type {
  Audio as AudioDoc,
  AuthenticationSetting,
  Event as EventDoc,
  Legal,
  Location as LocationDoc,
  Page,
  Photo,
  Post,
  SiteSetting,
  ThemeSetting,
  Video,
} from "@acme/cms";
import { DEFAULT_AUTH_SETTINGS, normalizeAuthSettings } from "@acme/app";
import { APP_NAME } from "@acme/config/constants";

import type { ThemeSettingsInput } from "./theme/defaults";
import { canTextCodes } from "./auth/phone-texts";
import { getViewerEntitlement } from "./billing-entitlement";
import { getPayloadClient } from "./cms/payload-client";
import { getSiteUrl } from "./site-url";

/**
 * Server-side access to Payload via its LOCAL API (in-process, no HTTP) — the
 * right choice for public Server Components (SEO/perf). Client components and
 * the Expo app use the REST hooks in `@acme/app` (use-content) instead.
 *
 * Reads degrade gracefully: if the CMS isn't reachable or hasn't been migrated
 * yet (e.g. a placeholder-env deploy before Payload is configured), the public
 * pages render an empty state rather than 500-ing. The guarded client
 * (lib/cms/payload-client.ts) additionally fails FAST while the CMS is known
 * to be down — one connection attempt per cooldown instead of one per render —
 * and re-runs the DB bootstrap when a fresh deploy's boot attempt failed.
 */
const client = () => getPayloadClient();

const PUBLISHED = { _status: { equals: "published" } };
const publishedSlug = (slug: string) => ({
  and: [{ slug: { equals: slug } }, PUBLISHED],
});

async function safe<T>(fn: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await fn();
  } catch {
    return fallback;
  }
}

/**
 * A page by slug. When Next.js draft mode is enabled (Payload Live Preview via
 * `/next/preview`), this returns the latest DRAFT and bypasses the published-only
 * access control so editors can preview unpublished changes; otherwise it serves
 * the published version only.
 */
export function getPage(slug: string): Promise<Page | null> {
  return safe(async () => {
    const { isEnabled: draft } = await draftMode();
    const payload = await client();
    const { docs } = await payload.find({
      collection: "pages",
      where: draft ? { slug: { equals: slug } } : publishedSlug(slug),
      draft,
      overrideAccess: draft,
      depth: 2,
      limit: 1,
    });
    return docs[0] ?? null;
  }, null);
}

/**
 * All published legal documents, in table-of-contents order (`order` asc,
 * ties by title) — drives the /legal sidebar and index. Staff previewing a
 * draft still see the published list (the TOC is navigation, not content).
 */
export function listLegalPages(): Promise<Legal[]> {
  return safe(async () => {
    const payload = await client();
    const { docs } = await payload.find({
      collection: "legal",
      where: PUBLISHED,
      sort: ["order", "title"],
      depth: 0,
      limit: 100,
    });
    return docs;
  }, []);
}

/**
 * A legal document by slug. Like `getPage`, honors Next.js draft mode
 * (Payload Live Preview): drafts render for editors, published only otherwise.
 */
export function getLegalPage(slug: string): Promise<Legal | null> {
  return safe(async () => {
    const { isEnabled: draft } = await draftMode();
    const payload = await client();
    const { docs } = await payload.find({
      collection: "legal",
      where: draft ? { slug: { equals: slug } } : publishedSlug(slug),
      draft,
      overrideAccess: draft,
      depth: 1,
      limit: 1,
    });
    return docs[0] ?? null;
  }, null);
}

export function listPosts(): Promise<Post[]> {
  return safe(async () => {
    const payload = await client();
    const { docs } = await payload.find({
      collection: "posts",
      where: PUBLISHED,
      sort: "-publishedAt",
      depth: 1,
      limit: 100,
    });
    return docs;
  }, []);
}

/**
 * A post by slug. Like `getPage`, honors Next.js draft mode (Payload Live
 * Preview via `/next/preview`): returns the latest DRAFT and bypasses the
 * published-only access control when previewing; otherwise published only.
 */
export function getPost(slug: string): Promise<Post | null> {
  return safe(async () => {
    const { isEnabled: draft } = await draftMode();
    const payload = await client();
    // Resolve the viewer's entitlement and pass it as Local-API context so
    // `premiumFieldAccess` gates the body for non-entitled viewers (access
    // control strips it server-side). overrideAccess:false (non-draft) keeps
    // both collection + field access live; staff/draft bypass.
    const entitlement = draft
      ? { isPremium: true, isLoggedIn: true }
      : await getViewerEntitlement();
    const { docs } = await payload.find({
      collection: "posts",
      where: draft ? { slug: { equals: slug } } : publishedSlug(slug),
      draft,
      overrideAccess: draft,
      context: entitlement,
      depth: 1,
      limit: 1,
    });
    return docs[0] ?? null;
  }, null);
}

export function listEvents(): Promise<EventDoc[]> {
  return safe(async () => {
    const payload = await client();
    const { docs } = await payload.find({
      collection: "events",
      where: PUBLISHED,
      sort: "startsAt",
      depth: 1,
      limit: 100,
    });
    return docs;
  }, []);
}

/** An event by slug. Honors draft mode for Live Preview (see `getPost`). */
export function getEvent(slug: string): Promise<EventDoc | null> {
  return safe(async () => {
    const { isEnabled: draft } = await draftMode();
    const payload = await client();
    const { docs } = await payload.find({
      collection: "events",
      where: draft ? { slug: { equals: slug } } : publishedSlug(slug),
      draft,
      overrideAccess: draft,
      depth: 1,
      limit: 1,
    });
    return docs[0] ?? null;
  }, null);
}

export function listVideos(): Promise<Video[]> {
  return safe(async () => {
    const payload = await client();
    // Resolve viewer entitlement + run with overrideAccess:false so the
    // premium/members field access on `body`/`url`/`videoFile` actually strips
    // the playable source for non-entitled viewers (Local API bypasses access by
    // default). Mirrors getPost. See payload/access premiumFieldAccess.
    const entitlement = await getViewerEntitlement();
    const { docs } = await payload.find({
      collection: "videos",
      where: PUBLISHED,
      overrideAccess: false,
      context: entitlement,
      depth: 1,
      limit: 100,
    });
    return docs;
  }, []);
}

// audio + photos are draft-less upload collections (no `_status`): list them
// all, newest first — gating is by accessLevel/publishedAt in the app.
export function listAudio(): Promise<AudioDoc[]> {
  return safe(async () => {
    const payload = await client();
    // Entitlement-gated like listVideos: strips body/transcript for non-entitled
    // viewers (the enclosure is protected separately via tokenized feeds).
    const entitlement = await getViewerEntitlement();
    const { docs } = await payload.find({
      collection: "audio",
      sort: "-publishedAt",
      overrideAccess: false,
      context: entitlement,
      depth: 1,
      limit: 100,
    });
    return docs;
  }, []);
}

export function listPhotos(): Promise<Photo[]> {
  return safe(async () => {
    const payload = await client();
    const { docs } = await payload.find({
      collection: "photos",
      sort: "-publishedAt",
      depth: 1,
      limit: 100,
    });
    return docs;
  }, []);
}

export function listLocations(): Promise<LocationDoc[]> {
  return safe(async () => {
    const payload = await client();
    const { docs } = await payload.find({
      collection: "locations",
      where: PUBLISHED,
      depth: 1,
      limit: 100,
    });
    return docs;
  }, []);
}

// Re-exported from the client-safe module so server callers can keep importing
// it from here; the client Live Preview wrapper imports it directly.
export { formatAddress } from "./format-address";

/** A location by slug. Honors draft mode for Live Preview (see `getPost`). */
export function getLocation(slug: string): Promise<LocationDoc | null> {
  return safe(async () => {
    const { isEnabled: draft } = await draftMode();
    const payload = await client();
    const { docs } = await payload.find({
      collection: "locations",
      where: draft ? { slug: { equals: slug } } : publishedSlug(slug),
      draft,
      overrideAccess: draft,
      depth: 1,
      limit: 1,
    });
    return docs[0] ?? null;
  }, null);
}

/**
 * The SiteSettings global. Callers (e.g. the public header) handle failure with
 * their own fallback, so this is allowed to throw if the CMS is unavailable.
 */
export async function getSiteSettings(): Promise<SiteSetting> {
  const { readCachedGlobal } = await import("./cms/cached-reads");
  return readCachedGlobal<SiteSetting>("site-settings", 2);
}

/**
 * The raw theme-settings global, fetched once per request and shared by all
 * theme/branding readers (<ThemeStyle />, the (app) layout's branding, and the
 * route metadata). `cache` dedupes so a single page render hits Payload once,
 * not three times — keeping the global read off the critical render path.
 *
 * Resolves to `null` (never rejects) when the CMS is unreachable/unmigrated.
 * This matters because the cached promise is SHARED by several readers: a
 * rejected cached promise is retained by React's `cache()` without a synchronous
 * rejection handler, surfacing as a noisy `unhandledRejection` on every request
 * when Postgres/Payload is down. Swallowing here keeps the degraded path quiet;
 * callers fall back to defaults via the `null` result.
 */
const themeGlobal = cache(async () => {
  try {
    // Cross-request cached; invalidated when the global is saved.
    const { readCachedGlobal } = await import("./cms/cached-reads");
    return await readCachedGlobal<ThemeSetting>("theme-settings", 1);
  } catch {
    return null;
  }
});

/**
 * The site-wide theme (theme-settings global, published version). Read by
 * <ThemeStyle /> on the front end and by ThemeStyleProvider in the Payload
 * admin. Degrades to `null` if the CMS isn't
 * reachable/migrated — the serializer then falls back to the built-in defaults,
 * so the app is never unthemed.
 */
export function getThemeSettings(): Promise<ThemeSettingsInput | null> {
  return safe(
    async () => (await themeGlobal()) as unknown as ThemeSettingsInput,
    null,
  );
}

/**
 * The front-end authentication config (authentication-settings global),
 * normalized to a complete {@link AuthSettings} with all defaults applied.
 * Cached per request. Degrades to the kit defaults (current behavior) when the
 * CMS is unreachable/unmigrated, so the auth screens always render. Drives the
 * sign-in/sign-up/forgot-password UIs and the public /api/auth/config endpoint.
 */
const authSettingsGlobal = cache(async () => {
  try {
    // Cross-request cached; invalidated when the global is saved.
    const { readCachedGlobal } = await import("./cms/cached-reads");
    return await readCachedGlobal<AuthenticationSetting>(
      "authentication-settings",
      0,
    );
  } catch {
    return null;
  }
});

export async function getAuthSettings(): Promise<AuthSettings> {
  const settings = await getSavedAuthSettings();
  if (settings.phoneSignup === "off" || (await canTextCodes())) return settings;
  return { ...settings, phoneSignup: "off" };
}

/** What staff saved, even where Supabase can't do it (/admin/connections). */
export function getSavedAuthSettings(): Promise<AuthSettings> {
  return safe(
    async () =>
      withWorkspaceUrlPrefix(normalizeAuthSettings(await authSettingsGlobal())),
    withWorkspaceUrlPrefix(DEFAULT_AUTH_SETTINGS),
  );
}

/**
 * A blank `workspaceUrlPrefix` means "use the site's host", resolved here so
 * every consumer (RSC pages and the mobile /api/auth/config) gets a concrete
 * display string like `app.example.com/`.
 */
function withWorkspaceUrlPrefix(s: AuthSettings): AuthSettings {
  if (s.workspaceUrlPrefix) return s;
  const host = siteHost();
  return { ...s, workspaceUrlPrefix: host ? `${host}/` : null };
}

function siteHost(): string | null {
  try {
    return new URL(getSiteUrl()).host || null;
  } catch {
    return null;
  }
}

/** A link resolved from the reusable `linkField` group (see payload/fields/link). */
export interface ResolvedLink {
  url: string;
  /** True when the link points off-site (auto-detected from the url). */
  external: boolean;
  /** Whether to open in a new tab (`target="_blank"`). */
  newTab: boolean;
}

export interface Branding {
  appName: string;
  appIconUrl: string | null;
  logoLightUrl: string | null;
  logoDarkUrl: string | null;
  /** The header logo/wordmark's click target. Falls back to home ("/"). */
  brandLink: ResolvedLink;
}

const mediaUrl = (v: unknown): string | null =>
  v && typeof v === "object" && "url" in v
    ? ((v as { url?: string | null }).url ?? null)
    : null;

/** True when a url points off-site: has a scheme (https:, mailto:, …) or is protocol-relative. */
const isExternalUrl = (url: string): boolean =>
  /^[a-z][a-z0-9+.-]*:/i.test(url) || url.startsWith("//");

/**
 * Normalize a stored `linkField` group into a `ResolvedLink`. A blank url falls
 * back to `fallbackUrl` (default home). Internal vs. external is auto-detected
 * from the url itself.
 */
const resolveLink = (v: unknown, fallbackUrl = "/"): ResolvedLink => {
  const g = (v ?? {}) as { url?: string | null; newTab?: boolean | null };
  const url = g.url?.trim();
  const resolved = url?.length ? url : fallbackUrl;
  return {
    url: resolved,
    external: isExternalUrl(resolved),
    newTab: g.newTab ?? false,
  };
};

/**
 * Branding derived from the theme-settings global (app name + uploaded
 * icon/logos), populated one level deep so media URLs resolve. Degrades to
 * APP_NAME / no images when the CMS is unavailable.
 */
export function getBranding(): Promise<Branding> {
  return safe(
    async () => {
      const g = ((await themeGlobal()) ?? {}) as {
        appName?: string | null;
        appIcon?: unknown;
        logoLight?: unknown;
        logoDark?: unknown;
        brandLink?: unknown;
      };
      const trimmedName = g.appName?.trim();
      return {
        appName: trimmedName?.length ? trimmedName : APP_NAME,
        appIconUrl: mediaUrl(g.appIcon),
        logoLightUrl: mediaUrl(g.logoLight),
        logoDarkUrl: mediaUrl(g.logoDark),
        brandLink: resolveLink(g.brandLink),
      };
    },
    {
      appName: APP_NAME,
      appIconUrl: null,
      logoLightUrl: null,
      logoDarkUrl: null,
      brandLink: { url: "/", external: false, newTab: false },
    },
  );
}
