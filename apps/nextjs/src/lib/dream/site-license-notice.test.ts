import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { SiteLicenseNotice } from "~/components/cms-setup/site-license-notice";
import { siteReportSchema } from "./site-core";

// The app's components use the automatic JSX runtime (Next compiles them);
// this node test run compiles JSX to `React.createElement`, so it needs the
// global.
(globalThis as { React?: unknown }).React = React;

/**
 * The founder's disclosure (docs/MODULES.md → Site license), as /sign-up and
 * /cms-setup render it. /cms-setup shows it only on a public domain, so the
 * browser tests (which run on localhost) can't see it there.
 */
function noticeText(props: Parameters<typeof SiteLicenseNotice>[0]) {
  const html = renderToStaticMarkup(
    React.createElement(SiteLicenseNotice, props),
  );
  const text = html
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;|&apos;/g, "'")
    .replace(/\s+/g, " ");
  return { html, text };
}

describe("SiteLicenseNotice", () => {
  it("on /cms-setup: names the domain and asks to continue", () => {
    const { html, text } = noticeText({
      domain: "app.acme.com",
      consentAction: "continuing",
    });
    expect(html).toContain('data-testid="site-license-notice"');
    expect(text).toContain("tells Dream its domain ( app.acme.com )");
    expect(text).toContain("By continuing, you agree");
    expect(text).toContain("DREAM_TELEMETRY=off");
  });

  it("on /sign-up: no domain yet, and signing up is the consent", () => {
    const { text } = noticeText({ domain: null });
    expect(text).toContain("tells Dream its domain, whether");
    expect(text).toContain("By signing up, you agree");
  });

  it("names everything the site report sends", () => {
    const { text } = noticeText({ domain: "app.acme.com" });
    // One phrase per field of the report (site-core.ts → siteReportSchema):
    // a new field has to be disclosed here before this passes.
    const disclosed: Record<keyof typeof siteReportSchema.shape, string> = {
      domain: "its domain",
      environment: "whether it is a production, staging or development site",
      owner: "sends the owner one email to claim theirs",
      staff: "its admins' and editors' emails and which of them are admins",
      kitVersion: "its kit version",
      repo: "its repository name",
    };
    expect(Object.keys(disclosed).sort()).toEqual(
      Object.keys(siteReportSchema.shape).sort(),
    );
    for (const phrase of Object.values(disclosed)) {
      expect(text).toContain(phrase);
    }
  });

  it("links to what the site shares, not just the section's top", () => {
    const { html } = noticeText({ domain: null });
    expect(html).toContain(
      'href="https://github.com/vpv-group/dream-starter-kit/blob/main/docs/MODULES.md#what-your-site-shares-with-dream"',
    );
  });
});
