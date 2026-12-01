import type { ReactElement } from "react";
import { defaultJSXConverters } from "@payloadcms/richtext-lexical/react";
import { describe, expect, it } from "vitest";

import { CONTENT_PATHS, contentHref, richTextConverters } from "./rich-text";

describe("contentHref", () => {
  it("fills the slug of a loaded document", () => {
    expect(contentHref("posts", { id: 7, slug: "hello world" })).toBe(
      "/posts/hello%20world",
    );
    expect(contentHref("legal", { id: 1, slug: "terms" })).toBe("/legal/terms");
  });

  it("sends the home page to the root", () => {
    expect(contentHref("pages", { id: 1, slug: "home" })).toBe("/");
    expect(contentHref("pages", { id: 2, slug: "about" })).toBe("/about");
  });

  it("uses the list page for a collection without detail pages", () => {
    expect(contentHref("videos", 12)).toBe("/videos");
  });

  it("is null when the document isn't loaded or has no page", () => {
    // Only an id came back (depth 0), and the path needs a slug.
    expect(contentHref("posts", 7)).toBeNull();
    expect(contentHref("users", { id: 1, slug: "x" })).toBeNull();
  });

  it("takes a module's own paths", () => {
    const paths = { ...CONTENT_PATHS, "mod-docs-pages": "/docs/{slug}" };
    expect(contentHref("mod-docs-pages", { slug: "setup" }, paths)).toBe(
      "/docs/setup",
    );
    expect(contentHref("things", { id: 3 }, { things: "/t/{id}" })).toBe(
      "/t/3",
    );
  });
});

describe("richTextConverters", () => {
  // The converters are plain functions that return React elements; call them
  // the way Payload's renderer does.
  const converters = richTextConverters()({
    defaultConverters: defaultJSXConverters,
  });
  const call = (type: string, node: unknown): ReactElement | null => {
    const convert = (converters as Record<string, unknown>)[type] as (
      args: unknown,
    ) => ReactElement | null;
    return convert({ node, nodesToJSX: () => ["text"], parent: {} });
  };
  const props = (el: ReactElement | null) =>
    (el?.props ?? {}) as Record<string, unknown>;

  it("keeps Payload's converters for everything else", () => {
    for (const type of ["heading", "list", "listitem", "quote", "paragraph"]) {
      expect(converters[type as keyof typeof converters]).toBe(
        defaultJSXConverters[type as keyof typeof defaultJSXConverters],
      );
    }
  });

  it("links an internal link to the document's page", () => {
    const el = call("link", {
      children: [],
      fields: {
        linkType: "internal",
        newTab: false,
        doc: { relationTo: "posts", value: { id: 1, slug: "launch" } },
      },
    });
    expect(el?.type).toBe("a");
    expect(props(el).href).toBe("/posts/launch");
    expect(props(el).target).toBeUndefined();
  });

  it("opens a custom link in a new tab when asked", () => {
    const el = call("link", {
      children: [],
      fields: { linkType: "custom", newTab: true, url: "https://example.com" },
    });
    expect(props(el)).toMatchObject({
      href: "https://example.com",
      target: "_blank",
      rel: "noopener noreferrer",
    });
  });

  it("keeps the text of an internal link it can't resolve", () => {
    const el = call("link", {
      children: [],
      fields: {
        linkType: "internal",
        newTab: false,
        doc: { relationTo: "users", value: 4 },
      },
    });
    expect(el?.type).not.toBe("a");
    expect(props(el).children).toEqual(["text"]);
  });

  it("shows a relationship as a link to the document", () => {
    const el = call("relationship", {
      relationTo: "events",
      value: { id: 2, slug: "meetup", title: "Meetup" },
    });
    expect(el?.type).toBe("a");
    expect(props(el)).toMatchObject({ href: "/events/meetup" });
    expect(props(el).children).toBe("Meetup");
    // Not loaded (depth 0): nothing to show.
    expect(call("relationship", { relationTo: "events", value: 2 })).toBeNull();
  });

  it("plays video and audio uploads, and keeps images as Payload draws them", () => {
    const video = call("upload", {
      value: { id: 1, url: "/m/clip.mp4", mimeType: "video/mp4" },
    });
    expect(video?.type).toBe("video");
    expect(props(video)).toMatchObject({ src: "/m/clip.mp4", controls: true });
    const audio = call("upload", {
      value: { id: 2, url: "/m/talk.mp3", mimeType: "audio/mpeg" },
    });
    expect(audio?.type).toBe("audio");
    const image = call("upload", {
      value: { id: 3, url: "/m/a.png", mimeType: "image/png", alt: "A" },
      fields: {},
    });
    expect(image?.type).toBe("img");
    expect(props(image)).toMatchObject({ src: "/m/a.png", alt: "A" });
  });

  it("leaves out a node it has no renderer for", () => {
    expect(call("unknown", { type: "mystery" })).toBeNull();
  });
});
