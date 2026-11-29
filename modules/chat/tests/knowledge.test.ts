import { describe, expect, it } from "vitest";

import type { FieldLike, Passage } from "../src/server/knowledge/text";
import {
  buildKnowledgeBlock,
  canAccess,
  chunkText,
  contentUrl,
  extractText,
  highlightUrl,
  lexicalToText,
  splitByAccess,
} from "../src/server/knowledge/text";

const lexical = (...paragraphs: string[]) => ({
  root: {
    type: "root",
    children: paragraphs.map((text) => ({
      type: "paragraph",
      children: [{ type: "text", text }],
    })),
  },
});

const passage = (over: Partial<Passage> = {}): Passage => ({
  collection: "posts",
  docId: "1",
  title: "Pricing guide",
  url: "/posts/pricing-guide",
  accessLevel: "public",
  content: "Our plans start at ten dollars a month.",
  similarity: 0.8,
  ...over,
});

describe("extractText", () => {
  const fields: FieldLike[] = [
    { name: "title", type: "text" },
    { name: "slug", type: "text" },
    { name: "excerpt", type: "textarea" },
    { name: "body", type: "richText" },
    {
      name: "meta",
      type: "group",
      flattenedFields: [{ name: "description", type: "textarea" }],
    },
    {
      name: "faq",
      type: "array",
      flattenedFields: [
        { name: "question", type: "text" },
        { name: "answer", type: "textarea" },
      ],
    },
    {
      name: "layout",
      type: "blocks",
      blocks: [{ slug: "quote", fields: [{ name: "text", type: "textarea" }] }],
    },
  ];

  it("collects text, rich text, groups, arrays and blocks but skips slugs", () => {
    const text = extractText(
      {
        title: "Hello",
        slug: "hello",
        excerpt: "Short intro",
        body: lexical("First paragraph.", "Second paragraph."),
        meta: { description: "Meta text" },
        faq: [{ question: "Why?", answer: "Because." }],
        layout: [{ blockType: "quote", text: "A quote" }],
      },
      fields,
    );
    expect(text).toContain("Hello");
    expect(text).toContain("First paragraph.\nSecond paragraph.");
    expect(text).toContain("Meta text");
    expect(text).toContain("Why?");
    expect(text).toContain("A quote");
    expect(text).not.toContain("hello\n");
    expect(text.split("\n\n")).not.toContain("hello");
  });

  it("reads Lexical line breaks and ignores empty values", () => {
    expect(lexicalToText(null)).toBe("");
    expect(
      lexicalToText({
        root: {
          children: [
            {
              type: "paragraph",
              children: [
                { type: "text", text: "a" },
                { type: "linebreak" },
                { type: "text", text: "b" },
              ],
            },
          ],
        },
      }),
    ).toBe("a\nb");
  });
});

describe("chunkText", () => {
  it("keeps short text whole", () => {
    expect(chunkText("One short paragraph.")).toEqual(["One short paragraph."]);
    expect(chunkText("   ")).toEqual([]);
  });

  it("splits long text into overlapping passages under the size", () => {
    const paragraph = "This sentence is about the product. ".repeat(20).trim();
    const text = Array.from({ length: 6 }, () => paragraph).join("\n\n");
    const chunks = chunkText(text, 1000, 120);
    expect(chunks.length).toBeGreaterThan(3);
    for (const c of chunks) expect(c.length).toBeLessThanOrEqual(1000 + 130);
  });

  it("hard-splits a single sentence longer than a passage", () => {
    const chunks = chunkText("x".repeat(3000), 1000, 100);
    expect(chunks.length).toBeGreaterThanOrEqual(3);
  });
});

describe("access", () => {
  const free = { isPremium: false, isLoggedIn: true };
  const paid = { isPremium: true, isLoggedIn: true };

  it("gates members and premium content", () => {
    expect(canAccess("public", { isPremium: false, isLoggedIn: false })).toBe(
      true,
    );
    expect(canAccess("members", { isPremium: false, isLoggedIn: false })).toBe(
      false,
    );
    expect(canAccess("members", free)).toBe(true);
    expect(canAccess("premium", free)).toBe(false);
    expect(canAccess("premium", paid)).toBe(true);
  });

  it("splits matches and keeps one locked passage per item", () => {
    const { allowed, gated } = splitByAccess(
      [
        passage(),
        passage({ docId: "2", accessLevel: "premium", content: "a" }),
        passage({ docId: "2", accessLevel: "premium", content: "b" }),
        passage({ docId: "3", accessLevel: "members" }),
      ],
      free,
      5,
    );
    expect(allowed.map((p) => p.docId)).toEqual(["1", "3"]);
    expect(gated.map((p) => p.content)).toEqual(["a"]);
  });
});

describe("urls", () => {
  it("fills a page URL pattern", () => {
    expect(contentUrl("/posts/{slug}", { id: 7, slug: "a b" })).toBe(
      "/posts/a%20b",
    );
    expect(contentUrl("/videos/{id}", { id: 7 })).toBe("/videos/7");
    expect(contentUrl("/posts/{slug}", { id: 7 })).toBe("/posts/7");
    expect(contentUrl(null, { id: 7 })).toBeNull();
  });

  it("adds a text fragment that highlights the passage", () => {
    const url = highlightUrl(
      "/posts/x",
      "Plans start at ten-dollars, billed monthly & more words here",
    );
    expect(url.startsWith("/posts/x#:~:text=Plans%20start")).toBe(true);
    expect(url).toContain("%2D");
    expect(url).toContain("%2C");
    expect(highlightUrl("/posts/x#top", "words")).toBe("/posts/x#top");
  });
});

describe("buildKnowledgeBlock", () => {
  const base = { ctaUrl: "/pricing", gatedAnswer: "summary" as const };

  it("gives allowed passages in full with links", () => {
    const block = buildKnowledgeBlock({
      ...base,
      allowed: [passage()],
      gated: [],
      softPaywall: true,
    });
    expect(block).toContain("## Site content");
    expect(block).toContain("Our plans start at ten dollars a month.");
    expect(block).toContain("/posts/pricing-guide#:~:text=Our%20plans");
  });

  it("highlights the passage after a leading title", () => {
    const block = buildKnowledgeBlock({
      ...base,
      allowed: [passage({ content: "Pricing guide\n\nPlans start at ten." })],
      gated: [],
      softPaywall: true,
    });
    expect(block).toContain("#:~:text=Plans%20start");
  });

  it("leaves locked content out when the soft paywall is off", () => {
    const block = buildKnowledgeBlock({
      ...base,
      allowed: [],
      gated: [passage({ accessLevel: "premium" })],
      softPaywall: false,
    });
    expect(block).toBe("");
  });

  it("summary mode gives a bounded excerpt and the unlock link", () => {
    const long = "Secret detail. ".repeat(200);
    const block = buildKnowledgeBlock({
      ...base,
      allowed: [],
      gated: [passage({ accessLevel: "premium", content: long, url: null })],
      softPaywall: true,
    });
    expect(block).toContain("## Locked content");
    expect(block).toContain("(Premium)");
    expect(block).toContain("](/pricing)");
    const excerpt = block.split("Excerpt: ")[1] ?? "";
    expect(excerpt.length).toBeLessThan(700);
  });

  it("title mode never includes the locked text", () => {
    const block = buildKnowledgeBlock({
      ...base,
      gatedAnswer: "title",
      allowed: [],
      gated: [passage({ accessLevel: "premium", content: "TOP SECRET" })],
      softPaywall: true,
      origin: "https://example.com",
    });
    expect(block).not.toContain("TOP SECRET");
    expect(block).toContain("](https://example.com/posts/pricing-guide)");
  });
});
