import { describe, expect, it } from "vitest";

import type { Onboarding } from "@acme/cms";

import {
  HEX_COLOR,
  loadWelcomeSlides,
  needsLightText,
  saveWelcomeSlides,
  toWelcomeSlides,
} from "./welcome-slides";

const SITES = {
  siteUrl: "https://app.example.com",
  cmsUrl: "https://cms.example.com",
};

const doc = (over: Record<string, unknown> = {}) =>
  ({
    id: 1,
    layout: "picture",
    title: "Title",
    order: 1,
    updatedAt: "",
    createdAt: "",
    ...over,
  }) as Onboarding;

const slide = (over?: Record<string, unknown>) =>
  toWelcomeSlides([doc(over)], SITES)[0];

const linkTo = (destination: Record<string, unknown>) =>
  slide({ secondaryCta: { label: "More", destination } })?.link?.url ?? null;

describe("toWelcomeSlides", () => {
  it("treats blank text as absent", () => {
    expect(slide({ body: "  ", highlight: "", pictureLabel: null })).toEqual({
      id: "1",
      layout: "picture",
      title: "Title",
      body: null,
      image: null,
      pictureLabel: null,
      highlight: null,
      link: null,
      backgroundColor: null,
    });
  });

  it("drops picture-only parts left behind on an app icon slide", () => {
    expect(
      slide({ layout: "brand", highlight: "Free", pictureLabel: "Day 1" }),
    ).toMatchObject({ layout: "brand", highlight: null, pictureLabel: null });
  });

  it("serves the phone-sized picture from the CMS, and skips other files", () => {
    const image = {
      alt: "A phone",
      mimeType: "image/png",
      url: "/cms-api/media/file/a.png",
      width: 900,
      height: 1800,
    };
    expect(slide({ image })?.image).toEqual({
      url: "https://cms.example.com/cms-api/media/file/a.png",
      alt: "A phone",
      aspectRatio: 0.5,
    });
    expect(
      slide({
        image: { ...image, sizes: { card: { url: "https://cdn.test/s.png" } } },
      })?.image?.url,
    ).toBe("https://cdn.test/s.png");
    for (const mimeType of ["image/svg+xml", "video/mp4", null]) {
      expect(slide({ image: { ...image, mimeType } })?.image).toBeNull();
    }
    expect(slide({ image: 12 })?.image).toBeNull();
  });

  it("keeps only a valid background color", () => {
    expect(slide({ backgroundColor: "#FFE" })?.backgroundColor).toBe("#FFE");
    expect(slide({ backgroundColor: "red" })?.backgroundColor).toBeNull();
  });
});

describe("the text link", () => {
  it("needs a label and somewhere to go", () => {
    expect(
      slide({
        secondaryCta: { destination: { type: "url", url: "https://a.b" } },
      })?.link,
    ).toBeNull();
    expect(linkTo({ type: "page" })).toBeNull();
  });

  it("opens web addresses only", () => {
    expect(linkTo({ type: "url", url: "https://a.test/x" })).toBe(
      "https://a.test/x",
    );
    expect(linkTo({ type: "url", url: "javascript:alert(1)" })).toBeNull();
    expect(linkTo({ type: "url", url: "a.test" })).toBeNull();
  });

  it("keeps a route on this site", () => {
    expect(linkTo({ type: "appScreen", screen: "/pricing" })).toBe(
      "https://app.example.com/pricing",
    );
    expect(linkTo({ type: "appScreen", screen: "//evil.test" })).toBe(
      "https://app.example.com/evil.test",
    );
  });

  it("finds the page of published content", () => {
    const page = (relationTo: string, value: unknown) =>
      linkTo({ type: "page", page: { relationTo, value } });
    expect(page("pages", { id: 1, slug: "about" })).toBe(
      "https://app.example.com/about",
    );
    expect(page("pages", { id: 1, slug: "home" })).toBe(
      "https://app.example.com/",
    );
    expect(page("posts", { id: 1, slug: "hi" })).toBe(
      "https://app.example.com/posts/hi",
    );
    expect(page("videos", { id: 1, slug: "v" })).toBe(
      "https://app.example.com/videos",
    );
    // No public page, or not readable by a visitor.
    expect(page("series", { id: 1, slug: "s" })).toBeNull();
    expect(page("posts", 4)).toBeNull();
  });
});

describe("colors", () => {
  it("accepts short and long hex only", () => {
    expect(["#fff", "#101524"].every((c) => HEX_COLOR.test(c))).toBe(true);
    expect(["fff", "#ffff", "#12345g"].some((c) => HEX_COLOR.test(c))).toBe(
      false,
    );
  });

  it("picks the text color that reads better", () => {
    expect(needsLightText("#090C14")).toBe(true);
    expect(needsLightText("#000")).toBe(true);
    expect(needsLightText("#FFE9B8")).toBe(false);
    expect(needsLightText("#fff")).toBe(false);
  });
});

describe("the copy on the phone", () => {
  const memory = () => {
    const map = new Map<string, string>();
    return {
      getItem: (k: string) => Promise.resolve(map.get(k) ?? null),
      setItem: (k: string, v: string) => {
        map.set(k, v);
        return Promise.resolve();
      },
    };
  };

  it("round-trips per backend, including an empty list", async () => {
    const storage = memory();
    const slides = toWelcomeSlides([doc()], SITES);
    expect(await loadWelcomeSlides(storage, "a")).toBeNull();
    await saveWelcomeSlides(storage, "a", slides);
    await saveWelcomeSlides(storage, "b", []);
    expect(await loadWelcomeSlides(storage, "a")).toEqual(slides);
    expect(await loadWelcomeSlides(storage, "b")).toEqual([]);
  });

  it("never fails the screen when storage does", async () => {
    const broken = {
      getItem: () => Promise.resolve("{not json"),
      setItem: () => Promise.reject(new Error("full")),
    };
    expect(await loadWelcomeSlides(broken, "a")).toBeNull();
    await expect(saveWelcomeSlides(broken, "a", [])).resolves.toBeUndefined();
  });
});
