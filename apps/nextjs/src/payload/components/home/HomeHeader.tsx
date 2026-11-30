import type { ServerProps } from "payload";
import { createLocalReq } from "payload";

import type { HomeVisits } from "~/lib/admin/setup-headline";
import { getSetupStatus } from "~/lib/admin/home-widgets";
import { getAdminPreference } from "~/lib/admin/provider-utils";
import {
  HOME_VISITS_PREFERENCE_KEY,
  nextVisits,
  setupHeadline,
} from "~/lib/admin/setup-headline";
import { getBranding } from "~/lib/payload";
import { HomeAssistantComposer } from "../assistant/HomeAssistantComposer";
import { Greeting, HomeHeadline } from "./Greeting";
import { RecordHomeVisit } from "./RecordHomeVisit";

import "./home.css";

/**
 * Top of Home (`beforeDashboard`): a large centered headline — a greeting by
 * the reader's clock and first name (lib/admin/home-headline.ts) — and the
 * assistant's composer under it (when a module draws one). The page's "Home"
 * title stays for screen readers. While an admin's site is still being set up
 * (W7) the headline welcomes them to it with a cheery line that fits how far
 * along they are and how many sessions they've had (lib/admin/setup-headline.ts,
 * counted by RecordHomeVisit). The widgets are Payload's dashboard
 * (lib/admin/home-widgets.ts).
 */
export async function HomeHeader({ payload, user }: ServerProps) {
  const person = user as {
    firstName?: string | null;
    displayName?: string | null;
    roles?: string[] | null;
  } | null;
  const name =
    person?.firstName?.trim() ?? person?.displayName?.trim().split(/\s+/)[0];
  const admin = (person?.roles ?? []).includes("admin");
  const req = user ? await createLocalReq({ user }, payload) : null;
  const [setup, stored, { appName }] = await Promise.all([
    admin && req ? getSetupStatus(req) : null,
    req
      ? getAdminPreference<HomeVisits>(req, HOME_VISITS_PREFERENCE_KEY).catch(
          () => null,
        )
      : null,
    getBranding(),
  ]);
  let visits = req ? nextVisits(stored, new Date()) : null;
  let welcome = null;
  if (setup?.open && visits) {
    const { line, ...headline } = setupHeadline(
      { done: setup.done, total: setup.total, sessions: visits.sessions },
      { name, appName, previous: stored?.lastSetupLine },
    );
    welcome = headline;
    visits = { ...visits, lastSetupLine: line };
  }
  return (
    <header className="kit-home__header">
      <h1 className="kit-home__title">Home</h1>
      {welcome ? (
        <HomeHeadline {...welcome} />
      ) : (
        <Greeting name={name ?? undefined} appName={appName} />
      )}
      {visits ? <RecordHomeVisit visits={visits} /> : null}
      <HomeAssistantComposer payload={payload} user={user} />
    </header>
  );
}
