import { request } from "@playwright/test";

import { FOUNDER_STORAGE_STATE } from "./helpers/founder";
import { APP_URL } from "./helpers/stack";
import { expect, test } from "./helpers/test";

/**
 * Rich text shows on the site the way it was written in /admin.
 *
 * Tailwind's reset removes list bullets, heading sizes and quote styles, so
 * the site needs its typography layer (`@acme/tailwind-config/rich-text`,
 * applied by `RichText` from `@acme/ui/rich-text`) to put them back. A post
 * with one of each kind of formatting is published through the CMS API and
 * its page is checked for what a reader actually sees (computed styles), not
 * only for the tags.
 */

const BASE_URL = APP_URL;
const SLUG = "e2e-rich-text";

const text = (value: string, format = 0) => ({
  type: "text",
  detail: 0,
  format,
  mode: "normal",
  style: "",
  text: value,
  version: 1,
});
const block = (type: string, children: unknown[], extra: object = {}) => ({
  type,
  direction: "ltr",
  format: "",
  indent: 0,
  version: 1,
  children,
  ...extra,
});
const item = (value: string, n: number, extra: object = {}) =>
  block("listitem", [text(value)], { value: n, ...extra });

const BODY = {
  root: block("root", [
    block("heading", [text("Rich heading")], { tag: "h2" }),
    block("paragraph", [
      text("Bold words", 1),
      text(" then "),
      text("inline code", 16),
      text(" and "),
      block("link", [text("a link")], {
        fields: {
          linkType: "custom",
          newTab: false,
          url: "https://example.com/",
        },
      }),
      text("."),
    ]),
    block("list", [item("First bullet", 1), item("Second bullet", 2)], {
      listType: "bullet",
      tag: "ul",
      start: 1,
    }),
    block("list", [item("Step one", 1), item("Step two", 2)], {
      listType: "number",
      tag: "ol",
      start: 1,
    }),
    block(
      "list",
      [
        item("Done task", 1, { checked: true }),
        item("Open task", 2, { checked: false }),
      ],
      { listType: "check", tag: "ul", start: 1 },
    ),
    block("quote", [text("A quoted line")]),
    { type: "horizontalrule", version: 1 },
    block("paragraph", [text("Centered line")], { format: "center" }),
  ]),
};

async function ensureRichPost(): Promise<void> {
  const staff = await request.newContext({
    baseURL: BASE_URL,
    storageState: FOUNDER_STORAGE_STATE,
  });
  const existing = await staff.get(
    `/cms-api/posts?where[slug][equals]=${SLUG}&limit=1&depth=0`,
  );
  const found = (await existing.json()) as { docs: { id: number | string }[] };
  const data = {
    title: "E2E Rich Text",
    slug: SLUG,
    _status: "published",
    excerpt: "One of each kind of formatting.",
    body: BODY,
  };
  const doc = found.docs[0];
  const saved = doc
    ? await staff.patch(`/cms-api/posts/${String(doc.id)}`, { data })
    : await staff.post("/cms-api/posts", { data });
  expect(saved.ok(), await saved.text()).toBe(true);
  await staff.dispose();
}

test("a post shows the formatting it was written with", async ({ page }) => {
  await ensureRichPost();
  await page.goto(`/posts/${SLUG}`);
  const article = page.locator("article");

  // Bulleted and numbered lists keep their markers and indent.
  await expect(page.getByText("First bullet")).toBeVisible();
  const bullets = article.locator("ul.list-bullet");
  await expect(bullets).toHaveCSS("list-style-type", "disc");
  await expect(bullets).not.toHaveCSS("padding-left", "0px");
  await expect(article.locator("ol.list-number")).toHaveCSS(
    "list-style-type",
    "decimal",
  );

  // A check list shows boxes in place of bullets, ticked where checked.
  const checks = article.locator("ul.list-check");
  await expect(checks).toHaveCSS("list-style-type", "none");
  const boxes = checks.locator("input[type=checkbox]");
  await expect(boxes).toHaveCount(2);
  await expect(boxes.first()).toBeChecked();
  await expect(boxes.last()).not.toBeChecked();

  // A heading is heavier and taller than a line of the text around it.
  const heading = page.getByRole("heading", { name: "Rich heading" });
  const centered = page.getByText("Centered line");
  await expect(heading).toHaveCSS("font-weight", /^[6-9]00$/);
  const headingBox = await heading.boundingBox();
  const lineBox = await centered.boundingBox();
  expect(headingBox?.height ?? 0).toBeGreaterThan(lineBox?.height ?? 0);

  // A quote is set off by its rule; a link is underlined; code has a chip.
  await expect(article.locator("blockquote")).not.toHaveCSS(
    "border-left-width",
    "0px",
  );
  const link = article.getByRole("link", { name: "a link" });
  await expect(link).toHaveAttribute("href", "https://example.com/");
  await expect(link).toHaveCSS("text-decoration-line", "underline");
  await expect(article.locator("p code")).not.toHaveCSS(
    "background-color",
    "rgba(0, 0, 0, 0)",
  );

  // A divider is drawn, and alignment is kept.
  await expect(article.locator("hr")).not.toHaveCSS("border-top-width", "0px");
  await expect(centered).toHaveCSS("text-align", "center");
});
