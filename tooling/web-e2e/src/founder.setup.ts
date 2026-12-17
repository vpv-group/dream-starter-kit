import { writeFile } from "node:fs/promises";

import { fetchAuthUserByEmail, fetchProfile } from "./helpers/db";
import { FOUNDER_META, FOUNDER_STORAGE_STATE } from "./helpers/founder";
import { signUpAndConfirm } from "./helpers/mailpit";
import { expect, test } from "./helpers/test";

// Never retry the founder flow: a retry signs up a SECOND user, who is
// legitimately non-staff and lands on /a — so retries can only fail, minutes
// later, with a misleading "expected /cms-setup" error that buries the real
// first-attempt failure. Fail fast with the true error instead.
test.describe.configure({ retries: 0 });

/**
 * Setup project — provisions the FOUNDER and asserts the seed-on-signup flow.
 *
 * Requires a FRESH/empty DB (CI starts empty; locally run `supabase db reset`).
 * Email confirmations are ON (matching hosted Supabase), so sign-up first lands
 * on /check-email and is completed via the confirmation link pulled from
 * Mailpit. The first sign-up becomes the owner (`is_staff = true`), so it MUST
 * then route through `/welcome` into the CMS seed flow (`/cms-setup`, the
 * shadcn progress bar) and reach `/admin` only after seeding completes. This
 * asserts that flow end-to-end AND leaves a founder + seeded CMS in place, so
 * every other spec's sign-up is a NON-staff user that lands on `/a`
 * and content.spec has data to render.
 *
 * Strict on purpose: the founder MUST reach `/cms-setup` (not `/a`). A
 * regression in `/welcome` routing or the `is_staff` flag would send them to
 * `/a` — this test then fails loudly instead of passing silently.
 */

/**
 * Gate: the runtime DB bootstrap must not have errored on boot. In CI the DB
 * URLs carry `sslmode=require` against a Postgres serving a self-signed cert
 * (ci.yml + tooling/scripts/enable-supabase-db-tls.sh), mirroring hosted
 * Supabase — so this is the hosted-TLS regression gate: a pg cert-verification
 * failure in the bootstrap (or any other boot-time DB failure) surfaces here
 * as status "error" instead of a green suite over a silently-empty database.
 */
test("db bootstrap reports healthy (hosted-TLS regression gate)", async ({
  request,
}) => {
  const res = await request.get("/api/health/db");
  const body = (await res.json()) as {
    status: string;
    cmsWarmed?: boolean;
    error?: unknown;
  };

  // Fail ONLY on "error" (bootstrap attempted and failed). Benign skips pass
  // locally: devs may run with DB_BOOTSTRAP=off or without SUPABASE_DB_URL.
  expect(
    body.status,
    `db bootstrap failed: ${JSON.stringify(body.error ?? "(no detail)")}`,
  ).not.toBe("error");

  // CI always provides SUPABASE_DB_URL (with sslmode=require), so anything but
  // a clean connected outcome there means the env wiring rotted and the TLS
  // gate silently evaporated — that must be red too.
  if (process.env.CI) {
    expect(body.status).toBe("ok");
    expect(res.ok()).toBeTruthy();

    // First-deploy /welcome-500 regression gate. CI drops the cms schema/role
    // before boot (mirroring a fresh hosted project), so the bootstrap MUST run
    // Payload's migrate/warm-up under its advisory lock at boot — that's what
    // keeps the founder's `/welcome` redirect from initializing (and migrating)
    // Payload at request time, where a failed prodMigration's process.exit
    // surfaces as a Vercel FUNCTION_INVOCATION_FAILED 500. If a change defers
    // CMS init back to the request path, `cmsWarmed` is false here → red.
    expect(
      body.cmsWarmed,
      "bootstrap did not warm/migrate the CMS at boot — Payload init would " +
        "fall to the request path (the /welcome 500 regression). See " +
        "lib/db/bootstrap.ts#migrateCms.",
    ).toBe(true);
  }
});

test("founder sign-up seeds the CMS before /admin", async ({ page }) => {
  // Well past the default 30s: confirmation email round-trip + CMS seeding +
  // the Payload admin bundle's first compile on a cold dev server.
  test.setTimeout(180_000);

  const email = `founder-${Date.now()}@test.local`;

  // The founder's /sign-up discloses the free site license (docs/MODULES.md →
  // Site license): what the daily check-in shares and the owner's claim email.
  await page.goto("/sign-up");
  const notice = page.getByTestId("site-license-notice");
  await expect(notice).toBeVisible();
  await expect(notice).toContainText("Once a day it tells Dream its domain");
  await expect(notice).toContainText(
    "whether it is a production, staging or development site",
  );
  await expect(notice).toContainText("and which of them are admins");
  await expect(notice).toContainText("its kit version and its repository name");
  await expect(notice).toContainText(
    "sends the owner one email to claim theirs",
  );
  await expect(notice).toContainText("DREAM_TELEMETRY=off");
  await expect(
    notice.getByRole("link", { name: /What your site shares with Dream/ }),
  ).toHaveAttribute(
    "href",
    /docs\/MODULES\.md#what-your-site-shares-with-dream$/,
  );

  await signUpAndConfirm(page, { name: "Founder", email });

  // The founder (first user) must be routed into the seed flow — NOT /a.
  await page.waitForURL(/\/cms-setup/, { timeout: 15_000 });

  // Explicit /welcome contract: it is a redirect, never a 5xx. The reported
  // first-deploy bug was `/welcome` returning a 500 (FUNCTION_INVOCATION_FAILED)
  // when its request-path getPayload() raced the CMS migration. Asserting the
  // raw status here (cookies shared from the signed-in context) turns any future
  // /welcome crash into THIS clear failure instead of a misleading "/cms-setup
  // never reached" timeout above.
  const welcome = await page.request.get("/welcome", { maxRedirects: 0 });
  expect(
    welcome.status(),
    `/welcome must redirect (3xx), never 5xx — got ${welcome.status()}`,
  ).toBeLessThan(400);
  expect(welcome.status()).toBeGreaterThanOrEqual(300);

  // Founder step (B2B onboarding, docs/WORKSPACES.md): /cms-setup first asks
  // "Who signs up for your app?" once. Keep the default (Individuals) so the
  // rest of the suite runs in consumer mode, exactly as before.
  await expect(
    page.getByRole("heading", { name: "Who signs up for your app?" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Continue" }).click();

  // The shadcn progress screen, then hand-off to /admin once seeding completes.
  // Seeding + the Payload admin bundle can be slow on a cold CI runner.
  // The progress screen itself can take well past the 5s default: Continue
  // saves the account model and re-renders /cms-setup while the dev server is
  // still compiling (an app with more modules installed compiles longer).
  await expect(
    page.getByRole("heading", { name: /setting up your cms/i }),
  ).toBeVisible({ timeout: 60_000 });
  await page.waitForURL(/\/admin/, { timeout: 90_000 });

  // The founder can actually VIEW /admin — the Payload dashboard must render
  // for them (the supabase-strategy bridge provisioned a cms.users row), not
  // just resolve the URL. Home's heading is always shown (sidebar groups
  // start closed, so a sidebar link isn't). Generous: first admin paint
  // compiles a big bundle.
  await expect(
    page.getByRole("heading", { name: "Home", level: 1 }),
  ).toBeVisible({ timeout: 60_000 });

  // Directly assert the seed actually populated the CMS — not just that we
  // redirected. The status endpoint reports `seeded: true` once pages exist, and
  // uses the founder's authenticated session (cookies shared from the context).
  const status = await page.request.get("/api/cms/seed");
  expect(status.ok()).toBeTruthy();
  const body = (await status.json()) as { seeded?: boolean };
  expect(body.seeded).toBe(true);

  // And assert what sign-up persisted in the DB (service role, see helpers/db):
  // a CONFIRMED auth.users row, mirrored by the signup trigger into
  // public.profiles with the first user auto-flagged is_staff.
  const authUser = await fetchAuthUserByEmail(email);
  if (!authUser) {
    throw new Error(`sign-up left no auth.users row for ${email}`);
  }
  expect(authUser.email_confirmed_at).toBeTruthy();
  const profile = await fetchProfile(authUser.id);
  if (!profile) {
    throw new Error(`signup trigger created no profiles row for ${email}`);
  }
  expect(profile.display_name).toBe("Founder");
  expect(profile.is_staff).toBe(true);

  // Persist the founder session (staff-invite.spec.ts acts as staff) and
  // email (admin-login.spec.ts signs in fresh with it).
  await page.context().storageState({ path: FOUNDER_STORAGE_STATE });
  await writeFile(FOUNDER_META, JSON.stringify({ email }));
});
