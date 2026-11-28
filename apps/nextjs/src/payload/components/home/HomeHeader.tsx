import type { ServerProps } from "payload";

import { Greeting } from "./Greeting";

import "./home.css";

/**
 * Top of Home (`beforeDashboard`): the page's title and a greeting. The
 * widgets below it are Payload's dashboard (lib/admin/home-widgets.ts).
 */
export function HomeHeader({ user }: ServerProps) {
  const person = user as {
    firstName?: string | null;
    displayName?: string | null;
  } | null;
  const name =
    person?.firstName?.trim() ?? person?.displayName?.trim().split(/\s+/)[0];
  return (
    <header className="kit-home__header">
      <h1>Home</h1>
      <Greeting name={name ?? undefined} />
    </header>
  );
}
