import type { ServerProps } from "payload";
import { createLocalReq } from "payload";

import { setupIsOpen } from "~/lib/admin/home-widgets";
import { getBranding } from "~/lib/payload";
import { HomeAssistantComposer } from "../assistant/HomeAssistantComposer";
import { Greeting, HomeHeadline } from "./Greeting";

import "./home.css";

/**
 * Top of Home (`beforeDashboard`): a large centered headline — a greeting by
 * the reader's clock and first name (lib/admin/home-headline.ts) — and the
 * assistant's composer under it (when a module draws one). The page's "Home"
 * title stays for screen readers. While an admin's site is still being set up
 * (W7) the headline welcomes them to it and points at the guide below. The
 * widgets are Payload's dashboard (lib/admin/home-widgets.ts).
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
  const fresh =
    admin &&
    user !== undefined &&
    (await setupIsOpen(await createLocalReq({ user }, payload)));
  const { appName } = await getBranding();
  return (
    <header className="kit-home__header">
      <h1 className="kit-home__title">Home</h1>
      {fresh ? (
        <HomeHeadline
          title={`Welcome to ${appName}${name ? `, ${name}` : ""}!`}
          subtitle="A few steps below and your site is ready."
        />
      ) : (
        <Greeting name={name ?? undefined} appName={appName} />
      )}
      <HomeAssistantComposer payload={payload} user={user} />
    </header>
  );
}
