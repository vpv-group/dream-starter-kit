/**
 * Where a record lives in the Stripe Dashboard. Test-mode keys need `/test`,
 * and a Connect account (Connect with Stripe) needs its id in the path, or the
 * link opens the signed-in user's own (wrong) account.
 */
export function stripeDashboardUrl(
  creds: {
    source: string;
    accountId: string | null;
    livemode: boolean | null;
  } | null,
  path: string,
): string {
  const account =
    creds?.source === "meetdream" && creds.accountId
      ? `/${creds.accountId}`
      : "";
  const test = creds?.livemode === false ? "/test" : "";
  return `https://dashboard.stripe.com${account}${test}/${path}`;
}
