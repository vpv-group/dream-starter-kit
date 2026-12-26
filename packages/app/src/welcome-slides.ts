import type { Onboarding } from "@acme/cms";

import type { KeyValueStorage } from "./nav/native-nav-store";

/**
 * The native app's welcome slides (/admin → Channels → App Onboarding): what a
 * screen draws, worked out from the CMS documents. Pure, so it's unit-tested;
 * the hook around it is hooks/use-welcome-slides.ts.
 */
export interface WelcomeSlide {
  id: string;
  /** "brand": the app icon over a centered heading. "picture": see below. */
  layout: "brand" | "picture";
  title: string;
  body: string | null;
  /** Picture slides only; null draws the built-in phone. */
  image: { url: string; alt: string; aspectRatio: number | null } | null;
  /** Small label on the picture. */
  pictureLabel: string | null;
  /** The large line under the picture. */
  highlight: string | null;
  /** A text link to a page on the website or elsewhere. */
  link: { label: string; url: string } | null;
  backgroundColor: string | null;
}

/** #RGB or #RRGGBB. */
export const HEX_COLOR = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

const text = (v: string | null | undefined): string | null => {
  const trimmed = v?.trim() ?? "";
  return trimmed === "" ? null : trimmed;
};

/** An http(s) URL, resolved against the site; null for anything else. */
function webUrl(value: string, siteUrl: string): string | null {
  try {
    const url = new URL(value, siteUrl);
    return url.protocol === "https:" || url.protocol === "http:"
      ? url.toString()
      : null;
  } catch {
    return null;
  }
}

type Destination = NonNullable<Onboarding["secondaryCta"]>["destination"];

/** Website paths of the content a link can name; the rest has no public page. */
const LIST_PAGES: Record<string, string> = {
  videos: "/videos",
  audio: "/audio",
};
const DETAIL_PAGES = new Set(["posts", "events", "locations"]);

function destinationUrl(d: Destination, siteUrl: string): string | null {
  if (d?.type === "url") {
    // A bare "example.com" would otherwise become a page of this site.
    const url = text(d.url);
    return url && /^https?:\/\//i.test(url) ? webUrl(url, siteUrl) : null;
  }
  if (d?.type === "appScreen") {
    const screen = text(d.screen);
    if (!screen) return null;
    return webUrl(`/${screen.replace(/^\/+/, "")}`, siteUrl);
  }
  const page = d?.page;
  if (!page) return null;
  const list = LIST_PAGES[page.relationTo];
  if (list) return webUrl(list, siteUrl);
  // An id alone means the reader may not see it (a draft, or deleted).
  if (typeof page.value === "number" || !("slug" in page.value)) return null;
  const { slug } = page.value;
  if (!slug) return null;
  if (page.relationTo === "pages") {
    return webUrl(slug === "home" ? "/" : `/${slug}`, siteUrl);
  }
  return DETAIL_PAGES.has(page.relationTo)
    ? webUrl(`/${page.relationTo}/${slug}`, siteUrl)
    : null;
}

function slideImage(
  image: Onboarding["image"],
  cmsUrl: string,
): WelcomeSlide["image"] {
  if (!image || typeof image === "number") return null;
  // The app can't draw these.
  if (!image.mimeType?.startsWith("image/")) return null;
  if (image.mimeType === "image/svg+xml") return null;
  // The 768px copy is plenty for a phone; small uploads don't have one.
  const src = image.sizes?.card?.url ?? image.url;
  const url = src ? webUrl(src, cmsUrl) : null;
  if (!url) return null;
  return {
    url,
    alt: image.alt,
    aspectRatio:
      image.width && image.height ? image.width / image.height : null,
  };
}

export function toWelcomeSlides(
  docs: Onboarding[],
  { siteUrl, cmsUrl }: { siteUrl: string; cmsUrl: string },
): WelcomeSlide[] {
  return docs.map((doc) => {
    const picture = doc.layout === "picture";
    const label = text(doc.secondaryCta?.label);
    const url = destinationUrl(doc.secondaryCta?.destination, siteUrl);
    return {
      id: String(doc.id),
      layout: picture ? "picture" : "brand",
      title: doc.title,
      body: text(doc.body),
      image: picture ? slideImage(doc.image, cmsUrl) : null,
      pictureLabel: picture ? text(doc.pictureLabel) : null,
      highlight: picture ? text(doc.highlight) : null,
      link: label && url ? { label, url } : null,
      backgroundColor:
        doc.backgroundColor && HEX_COLOR.test(doc.backgroundColor)
          ? doc.backgroundColor
          : null,
    };
  });
}

/** Whether light text reads better than dark on a hex color (WCAG contrast). */
export function needsLightText(hex: string): boolean {
  const full = hex.length === 4 ? hex.replace(/[0-9a-f]/gi, (c) => c + c) : hex;
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((i) => {
    const c = parseInt(full.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  // Where white and black text have the same contrast.
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 0.179;
}

/**
 * The slides last shown, so the app opens on them without waiting and still
 * has them offline. Bump the version when WelcomeSlide changes shape.
 */
const cacheKey = (cmsUrl: string) => `welcome-slides:v1:${cmsUrl}`;

export async function loadWelcomeSlides(
  storage: KeyValueStorage,
  cmsUrl: string,
): Promise<WelcomeSlide[] | null> {
  try {
    const raw = await storage.getItem(cacheKey(cmsUrl));
    const slides: unknown = raw ? JSON.parse(raw) : null;
    return Array.isArray(slides) ? (slides as WelcomeSlide[]) : null;
  } catch {
    return null;
  }
}

export async function saveWelcomeSlides(
  storage: KeyValueStorage,
  cmsUrl: string,
  slides: WelcomeSlide[],
): Promise<void> {
  try {
    await storage.setItem(cacheKey(cmsUrl), JSON.stringify(slides));
  } catch {
    /* best-effort: the next launch asks the network */
  }
}
