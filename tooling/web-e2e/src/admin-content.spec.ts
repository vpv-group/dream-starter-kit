import type { Page } from "@playwright/test";
import { expect, test } from "@playwright/test";

import { FOUNDER_STORAGE_STATE } from "./helpers/founder";

/**
 * Content pages (docs/design/admin-navigation/PLAN.md §10.3, §11.4–§11.15):
 * Content · SEO tabs on published content, Forms in Fields · Confirmation ·
 * Emails · Submissions, Reviews with an Owner Response tab, and Group By on
 * Posts. Acts as the founder (an admin).
 */
test.use({ storageState: FOUNDER_STORAGE_STATE });

const tabs = (page: Page) => page.locator(".tabs-field__tab-button");

async function open(page: Page, path: string) {
  await page.goto(`/admin/${path}`, {
    waitUntil: "networkidle",
    timeout: 90_000,
  });
}

async function firstId(page: Page, collection: string) {
  const res = await page.request.get(
    `/cms-api/${collection}?limit=1&depth=0&draft=true`,
  );
  const body = (await res.json()) as { docs: { id: number | string }[] };
  return body.docs[0]?.id;
}

test("posts and pages have Content and SEO tabs", async ({ page }) => {
  test.setTimeout(150_000);
  for (const collection of ["posts", "pages"]) {
    const id = await firstId(page, collection);
    test.skip(id === undefined, `the seed has no ${collection}`);
    await open(page, `collections/${collection}/${id}`);
    await expect(tabs(page)).toHaveText(["Content", "SEO"], {
      timeout: 30_000,
    });
    await tabs(page).filter({ hasText: "SEO" }).click();
    await expect(page.locator("#field-meta__title")).toBeVisible();
  }
});

test("a form is in Fields, Confirmation, Emails and Submissions tabs", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await open(page, "collections/forms/create");
  await expect(tabs(page)).toHaveText(
    ["Fields", "Confirmation", "Emails", "Submissions"],
    { timeout: 30_000 },
  );
});

test("a review has an Owner Response tab", async ({ page }) => {
  test.setTimeout(120_000);
  await open(page, "collections/reviews/create");
  await expect(tabs(page)).toHaveText(["Review", "Owner Response"], {
    timeout: 30_000,
  });
});

test("Posts can be grouped", async ({ page }) => {
  test.setTimeout(120_000);
  await open(page, "collections/posts");
  await expect(page.getByRole("button", { name: "Group by" })).toBeVisible({
    timeout: 30_000,
  });
});
