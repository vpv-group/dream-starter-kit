import { ExternalLink, ShieldCheck } from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "~/components/ui/alert";

const TERMS_URL = "https://www.meetdream.com/legal";
/** docs/MODULES.md → Site license → What your site shares with Dream. */
const SHARES_DOCS_URL =
  "https://github.com/vpv-group/dream-starter-kit/blob/main/docs/MODULES.md#what-your-site-shares-with-dream";

const LINK_CLASS =
  "text-foreground inline-flex items-center gap-1 underline underline-offset-4";

/**
 * Founder disclosure (docs/MODULES.md → Site license): once live, this site
 * registers with Dream for its free license key, reports in daily, and the
 * owner gets one email to claim their Dream account. Shown on the founder's
 * /sign-up and again on /cms-setup, right before the seed that triggers the
 * registration. It must list everything `lib/dream/site-core.ts` sends
 * (site-license-notice.test.ts checks it against the report's fields).
 */
export function SiteLicenseNotice({
  domain,
  consentAction = "signing up",
}: {
  domain: string | null;
  /** How the reader agrees: "signing up" (/sign-up) or "continuing". */
  consentAction?: "signing up" | "continuing";
}) {
  return (
    <Alert data-testid="site-license-notice">
      <ShieldCheck />
      <AlertTitle>Free lifetime kit updates</AlertTitle>
      <AlertDescription>
        <p>
          When your site goes live, it registers with Dream for a free license
          key and update checks. Once a day it tells Dream its domain
          {domain ? (
            <>
              {" "}
              (<code>{domain}</code>)
            </>
          ) : null}
          , whether it is a production, staging or development site, its
          admins&apos; and editors&apos; emails and which of them are admins,
          its kit version and its repository name. Dream creates accounts for
          the site&apos;s admins and sends the owner one email to claim theirs.
        </p>
        <p>
          By {consentAction}, you agree to the Dream Starter Kit terms at{" "}
          <a
            href={TERMS_URL}
            target="_blank"
            rel="noreferrer"
            className={LINK_CLASS}
          >
            meetdream.com/legal
            <ExternalLink aria-hidden className="size-3.5" />
            <span className="sr-only">(opens in a new tab)</span>
          </a>
          . Set <code>DREAM_TELEMETRY=off</code> to opt out.{" "}
          <a
            href={SHARES_DOCS_URL}
            target="_blank"
            rel="noreferrer"
            className={LINK_CLASS}
          >
            What your site shares with Dream
            <ExternalLink aria-hidden className="size-3.5" />
            <span className="sr-only">(opens in a new tab)</span>
          </a>
        </p>
      </AlertDescription>
    </Alert>
  );
}
