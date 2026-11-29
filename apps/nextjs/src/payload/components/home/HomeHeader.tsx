import type { ServerProps } from "payload";
import { createLocalReq } from "payload";

import { setupIsOpen } from "~/lib/admin/home-widgets";
import { getBranding } from "~/lib/payload";
import { HomeAssistantComposer } from "../assistant/HomeAssistantComposer";
import { Greeting } from "./Greeting";

import "./home.css";

/**
 * Top of Home (`beforeDashboard`): the page's title, a greeting and the
 * assistant's composer (when a module draws one). While
 * an admin's site is still being set up (W7) it welcomes them to it and
 * points at the guide below. The widgets are Payload's dashboard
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
  const fresh =
    admin &&
    user !== undefined &&
    (await setupIsOpen(await createLocalReq({ user }, payload)));
  const { appName } = fresh ? await getBranding() : { appName: "" };
  return (
    <header className="kit-home__header">
      <h1>Home</h1>
      {fresh ? (
        <p className="kit-home__greeting">
          Welcome to {appName}
          {name ? `, ${name}` : ""}. A few steps below and your site is ready.
        </p>
      ) : (
        <Greeting name={name ?? undefined} />
      )}
      <HomeAssistantComposer payload={payload} user={user} />
    </header>
  );
}
