"use client";

import { useSyncExternalStore } from "react";

const noop = () => () => undefined;

/** "Good morning, Jane." by the reader's own clock (so not on the server). */
export function Greeting({ name }: { name?: string }) {
  const hour = useSyncExternalStore(
    noop,
    () => new Date().getHours(),
    () => null,
  );
  const part =
    hour === null
      ? "Welcome"
      : hour < 12
        ? "Good morning"
        : hour < 18
          ? "Good afternoon"
          : "Good evening";
  return (
    <p className="kit-home__greeting">
      {part}
      {name ? `, ${name}` : ""}.
    </p>
  );
}
