import { FOUNDER_STORAGE_STATE } from "./helpers/founder";
import { setSiteKey } from "./helpers/site-key";
import { STUB_URL } from "./helpers/stack";
import { expect, test } from "./helpers/test";

/**
 * /admin/connections (docs/CONNECTIONS.md): every connection the site can
 * have, its status and the one action that fixes it. The Dream registry is the
 * stub server (stub-services.mjs). Acts as the founder (an admin). Serial:
 * the stub's scene is shared with the Updates spec.
 */

const STUB = STUB_URL;
const SITE_KEY = "dsk_e2e_site_key";

async function scene(body: Record<string, unknown>) {
  const res = await fetch(`${STUB}/__scenario`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  expect(res.ok).toBe(true);
}

async function sent(type: string) {
  const res = await fetch(`${STUB}/__log`);
  return (
    (await res.json()) as { type: string; body: Record<string, unknown> }[]
  ).filter((e) => e.type === type);
}

test.describe.configure({ mode: "serial" });
test.use({ storageState: FOUNDER_STORAGE_STATE });

test.beforeAll(() => setSiteKey(SITE_KEY));
test.afterAll(() => setSiteKey(null));

test("lists every connection with its status, by category", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await scene({ connected: false });
  await page.goto("/admin/connections", { timeout: 90_000 });
  await expect(
    page.getByRole("heading", { name: "Connections", level: 1 }),
  ).toBeVisible();
  await expect(page.getByTestId("connections-summary")).toContainText(
    /\d+ of \d+ connected/,
  );

  // The local stack: Supabase, the database and Mailpit are connected.
  for (const id of ["supabase", "database", "smtp"]) {
    await expect(page.locator(`#${id}`)).toContainText("Connected");
  }
  await expect(page.locator("#smtp")).toContainText("127.0.0.1");
  for (const id of [
    "google",
    "apple",
    "facebook",
    "sso",
    "ai-gateway",
    "turnstile",
  ]) {
    await expect(page.locator(`#${id}`)).toBeVisible();
  }

  // How to Connect lists the variable's name, never a value.
  const ai = page.locator("#ai-gateway");
  await ai.getByRole("button", { name: "How to Connect" }).click();
  await expect(ai.locator(".kit-connection__how")).toContainText(
    "AI_GATEWAY_API_KEY",
  );

  // Category tabs filter the cards.
  await page
    .locator(".kit-connections__tabs")
    .getByRole("button", { name: "Sign-In", exact: true })
    .click();
  await expect(page.locator("#google")).toBeVisible();
  await expect(page.locator("#supabase")).toBeHidden();
  await page
    .locator(".kit-connections__tabs")
    .getByRole("button", { name: "All", exact: true })
    .click();
  await expect(page.locator("#supabase")).toBeVisible();

  // Check Again re-runs one card.
  await page
    .locator("#smtp")
    .getByRole("button", { name: "Check Again" })
    .click();
  await expect(page.locator("#smtp")).toContainText("Connected");

  // No secret reaches the page.
  const html = await page.content();
  for (const name of ["SUPABASE_SERVICE_ROLE_KEY", "PAYLOAD_SECRET"]) {
    const value = process.env[name];
    if (value && value.length > 8) expect(html).not.toContain(value);
  }
});

test("still lists every connection when the registry doesn't answer", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await scene({ down: true });
  try {
    await page.goto("/admin/connections", { timeout: 90_000 });
    await expect(
      page.getByRole("heading", { name: "Connections", level: 1 }),
    ).toBeVisible();
    await expect(page.getByTestId("connections-summary")).toContainText(
      /\d+ of \d+ connected/,
    );
    // What only the registry knows is Not Checked, not an error.
    const github = page.locator("#github");
    await expect(github).toContainText("Not Checked");
    await expect(github).toContainText("Dream didn't answer.");
    // What the site checks itself still has its real status.
    for (const id of ["supabase", "database", "smtp"]) {
      await expect(page.locator(`#${id}`)).toContainText("Connected");
    }
  } finally {
    await scene({ connected: false });
  }
});

test("Connect GitHub goes through Meet Dream and returns to its card", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await scene({ connected: false });
  await page.goto("/admin/connections#github", { timeout: 90_000 });
  const github = page.locator("#github");
  await expect(github).toContainText("Not Connected");
  await github.getByRole("button", { name: "Connect", exact: true }).click();
  await page.waitForURL(`${STUB}/github-install?state=e2e`);
  expect((await sent("connect")).at(-1)?.body).toMatchObject({
    returnTo: expect.stringMatching(/\/admin\/connections$/),
  });

  // GitHub sends the owner back; the card shows the repository.
  await scene({ connected: true });
  await page.goto("/admin/connections?github=connected", { timeout: 90_000 });
  await expect(page.getByText("GitHub is connected.")).toBeVisible();
  await expect(page.locator("#github")).toContainText("acme/e2e-app");
  await expect(page.locator("#github")).toBeInViewport();
});
