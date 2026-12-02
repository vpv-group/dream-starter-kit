import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

import { FOUNDER_STORAGE_STATE } from "./helpers/founder";

/**
 * Responsive and accessibility pass over the admin screens the kit builds
 * (docs/design/admin-navigation/PLAN.md §15): at phone, tablet and desktop
 * widths, in light and dark, every screen renders its heading, fits the
 * width without sideways scrolling, and logs no page error; on phones its end
 * scrolls clear of the bottom bar; at desktop width the kit's own parts of
 * each screen pass axe's WCAG A/AA checks.
 *
 * One spec with a width matrix, in the Chromium project: the kit's setup
 * installs Chromium only, so there are no separate device projects.
 * Acts as the founder (an admin).
 */
test.use({ storageState: FOUNDER_STORAGE_STATE });

const WIDTHS = [
  { name: "phone", width: 390, height: 844 },
  { name: "tablet", width: 810, height: 1080 },
  { name: "desktop", width: 1440, height: 900 },
] as const;

/** The screens built in this run, and the heading each one shows. */
const SCREENS: { path: string; heading: string | RegExp }[] = [
  { path: "/admin", heading: "Home" },
  { path: "/admin/alerts", heading: "Alerts" },
  { path: "/admin/settings", heading: "All Settings" },
  { path: "/admin/connections", heading: "Connections" },
  { path: "/admin/modules/billing", heading: "Billing" },
  { path: "/admin/navigation/app", heading: "Navigation" },
  { path: "/admin/collections/users", heading: "Users" },
  { path: "/admin/collections/categories", heading: "Categories" },
  {
    path: "/admin/collections/mod-billing-subscriptions",
    heading: "Subscriptions",
  },
  // Payload's own page (its heading is the person's name). Its Payload
  // Settings lines once ran past the screen's edge at 1024px and under.
  { path: "/admin/account", heading: /\S/ },
];

/**
 * Phones: scroll to the end of the page, then how far its end reaches under
 * the bottom bar (0 or less: clear of it). The page's end is the lowest
 * in-flow child of Payload's page wrapper. Poll it: a page can still be
 * growing (Payload's code editor mounts late on the account page), and each
 * try scrolls to the new end.
 * (Evaluated as a string: this package compiles without DOM types.)
 */
const END_UNDER_BOTTOM_BAR = `(async () => {
  const frame = () => new Promise((done) => requestAnimationFrame(done));
  window.scrollTo(0, document.documentElement.scrollHeight);
  // The bar above the page scrolling away can change the layout.
  await frame();
  await frame();
  const inFlow = (node) =>
    !["absolute", "fixed"].includes(getComputedStyle(node).position);
  const page = [
    ...document.querySelector(".template-default__wrap").children,
  ].filter(inFlow);
  const bar = [...document.querySelector(".kit-admin-tabbar__bar").children];
  const end = Math.max(
    ...page.map((node) => node.getBoundingClientRect().bottom),
  );
  const barTop = Math.min(
    ...bar.map((node) => node.getBoundingClientRect().top),
  );
  return end - barTop;
})()`;

/** The kit's own regions on those screens (Payload's chrome is Payload's). */
const KIT_REGIONS = [
  ".kit-home__header",
  ".kit-widget",
  ".kit-alerts",
  ".kit-settings",
  ".kit-family-tabs",
  ".kit-list-stats",
  ".kit-alerts-bell",
];

for (const size of WIDTHS) {
  for (const theme of ["light", "dark"] as const) {
    test(`admin screens fit a ${size.name} in ${theme}`, async ({
      page,
      baseURL,
    }) => {
      test.setTimeout(300_000);
      await page.setViewportSize({ width: size.width, height: size.height });
      await page.context().addCookies([
        {
          name: "payload-theme",
          value: theme,
          url: baseURL ?? "http://localhost:3000",
        },
      ]);
      // Show the "Update available" banner on every screen, as an app that is
      // behind the kit's newest release sees it (the kit's own CI never is).
      await page.route("**/api/modules/outdated", (route) =>
        route.fulfill({
          json: {
            kit: { from: "2.0.0", to: "2.0.1", pr: null },
            modules: [],
            running: false,
            githubConnected: false,
            ops: [],
          },
        }),
      );
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));

      for (const screen of SCREENS) {
        await page.goto(screen.path, {
          waitUntil: "networkidle",
          timeout: 90_000,
        });
        await expect(
          page.getByRole("heading", { name: screen.heading, level: 1 }),
          `${screen.path} shows its heading`,
        ).toBeVisible({ timeout: 30_000 });
        await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
        await expect(page.locator(".kit-updates-alert")).toBeVisible();

        // Nothing makes the page scroll sideways.
        // (Evaluated as a string: this package compiles without DOM types.)
        const overflow = await page.evaluate<number>(
          "(document.scrollingElement || document.documentElement).scrollWidth - window.innerWidth",
        );
        expect(
          overflow,
          `${screen.path} fits ${size.width}px`,
        ).toBeLessThanOrEqual(1);

        if (size.name === "phone") {
          await expect
            .poll(() => page.evaluate<number>(END_UNDER_BOTTOM_BAR), {
              message: `${screen.path} ends above the bottom bar`,
            })
            .toBeLessThanOrEqual(0);
        }
      }
      expect(errors, "no page errors").toEqual([]);
    });
  }
}

for (const theme of ["light", "dark"] as const) {
  test(`the kit's admin screens pass axe in ${theme}`, async ({
    page,
    baseURL,
  }) => {
    test.setTimeout(300_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.context().addCookies([
      {
        name: "payload-theme",
        value: theme,
        url: baseURL ?? "http://localhost:3000",
      },
    ]);
    const failures: string[] = [];
    for (const screen of SCREENS) {
      await page.goto(screen.path, {
        waitUntil: "networkidle",
        timeout: 90_000,
      });
      await expect(
        page.getByRole("heading", { name: screen.heading, level: 1 }),
      ).toBeVisible({ timeout: 30_000 });
      const present = [];
      for (const region of KIT_REGIONS) {
        if ((await page.locator(region).count()) > 0) present.push(region);
      }
      if (present.length === 0) continue;
      let builder = new AxeBuilder({ page }).withTags([
        "wcag2a",
        "wcag2aa",
        "wcag21a",
        "wcag21aa",
      ]);
      for (const region of present) builder = builder.include(region);
      const { violations } = await builder.analyze();
      for (const violation of violations) {
        failures.push(
          `${screen.path}: ${violation.id} (${violation.nodes.length}) ${violation.nodes[0]?.target.join(" ") ?? ""}`,
        );
      }
    }
    expect(failures, failures.join("\n")).toEqual([]);
  });
}
