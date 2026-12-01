"use client";

import { useSyncExternalStore } from "react";

import type { HomeHeadline as Headline } from "~/lib/admin/home-headline";
import {
  clockFromStamp,
  fallbackHeadline,
  homeHeadline,
  localHourStamp,
} from "~/lib/admin/home-headline";

const noop = () => () => undefined;

/** Home's two centered lines; shared by the greeting and the setup welcome. */
export function HomeHeadline({ title, subtitle }: Headline) {
  return (
    <p className="kit-home__headline">
      <span className="kit-home__headline-title">{title}</span>
      <span className="kit-home__headline-subtitle">{subtitle}</span>
    </p>
  );
}

/**
 * "Good evening, Jane! / Let's keep growing Acme." by the reader's own clock
 * (so not on the server, which renders a neutral "Welcome back").
 */
export function Greeting({
  name,
  appName,
}: {
  name?: string;
  appName?: string;
}) {
  const stamp = useSyncExternalStore(
    noop,
    () => localHourStamp(new Date()),
    () => null,
  );
  const headline =
    stamp === null
      ? fallbackHeadline({ name, appName })
      : homeHeadline(clockFromStamp(stamp), { name, appName });
  return <HomeHeadline {...headline} />;
}
