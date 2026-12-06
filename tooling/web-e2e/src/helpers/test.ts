import { test as base } from "@playwright/test";

export { expect } from "@playwright/test";

/**
 * Playwright's `test`, plus a record of the exceptions thrown in the browser.
 * An uncaught exception replaces the page with Next's "This page couldn't
 * load" screen, which keeps no trace of what was thrown. When a test fails,
 * the exceptions its pages threw are printed to the job log and attached to
 * the HTML report. Specs import `test` and `expect` from here.
 */
export const test = base.extend<{ browserExceptions: string[] }>({
  browserExceptions: [
    async ({ context }, use, testInfo) => {
      const exceptions: string[] = [];
      context.on("weberror", (webError) => {
        const error = webError.error();
        const url = webError.page()?.url() ?? "(no page)";
        exceptions.push(`${url}\n${error.stack ?? error.message}`);
      });
      await use(exceptions);
      if (
        exceptions.length > 0 &&
        testInfo.status !== testInfo.expectedStatus
      ) {
        const body = exceptions.join("\n\n");
        console.log(`Browser exceptions in "${testInfo.title}":\n${body}`);
        await testInfo.attach("browser-exceptions", {
          body,
          contentType: "text/plain",
        });
      }
    },
    { auto: true },
  ],
});
