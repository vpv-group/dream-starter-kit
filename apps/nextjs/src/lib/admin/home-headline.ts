/**
 * Home's headline (the two centered lines above the assistant's composer):
 * a greeting that follows the reader's own clock — time of day, with a few
 * day-of-week variants — and the staff member's first name when known.
 * Pure, so the client `Greeting` and the tests share it.
 */

export interface HomeHeadline {
  title: string;
  subtitle: string;
}

/** The reader's local time, as Home needs it. */
export interface LocalClock {
  /** 0–23 */
  hour: number;
  /** 0 = Sunday … 6 = Saturday */
  weekday: number;
  /** Days since 1970-01-01 in the reader's time zone; rotates the subtitle daily. */
  day: number;
}

const WEEKDAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

/** A whole number for `useSyncExternalStore`: local hours since the epoch. */
export function localHourStamp(date: Date): number {
  return Math.floor(
    (date.getTime() - date.getTimezoneOffset() * 60_000) / 3_600_000,
  );
}

export function clockFromStamp(stamp: number): LocalClock {
  const day = Math.floor(stamp / 24);
  return {
    hour: stamp - day * 24,
    // 1970-01-01 was a Thursday.
    weekday: (((day + 4) % 7) + 7) % 7,
    day,
  };
}

/** A trimmed string, or undefined when blank. */
function clean(value: string | null | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed?.length ? trimmed : undefined;
}

function pick<T>(list: readonly T[], day: number): T {
  return list[((day % list.length) + list.length) % list.length] as T;
}

/** "Good morning, Jane!" / "Good morning!" */
function greet(phrase: string, name: string | undefined, end = "!"): string {
  return `${phrase}${name ? `, ${name}` : ""}${end}`;
}

export function homeHeadline(
  clock: LocalClock,
  opts: { name?: string | null; appName?: string | null } = {},
): HomeHeadline {
  const name = clean(opts.name);
  const appName = clean(opts.appName);
  const { hour, weekday, day } = clock;
  const weekend = weekday === 0 || weekday === 6;
  const grow = appName
    ? `Let's keep growing ${appName}.`
    : "Let's continue growing your business.";

  // Late night first: whatever the day, it reads the same at 1am.
  if (hour < 5) {
    return {
      title: greet(
        pick(["Burning the midnight oil", "Up late"], day),
        name,
        "?",
      ),
      subtitle: pick(
        [
          "The quiet hours are good for big ideas.",
          "Here's where things stand while the world sleeps.",
        ],
        day,
      ),
    };
  }

  // Day-of-week moments.
  if (weekday === 1 && hour < 12) {
    return {
      title: greet("Happy Monday", name),
      subtitle: "Let's set the pace for the week.",
    };
  }
  if (weekday === 5 && hour >= 12 && hour < 22) {
    return {
      title: greet("Happy Friday", name),
      subtitle: "Let's finish the week strong.",
    };
  }
  if (weekend && hour < 22) {
    return {
      title: greet(`Happy ${WEEKDAYS[weekday]}`, name),
      subtitle: pick(
        [
          "A little weekend progress goes a long way.",
          "Here's a quick look at how things are going.",
        ],
        day,
      ),
    };
  }

  if (hour < 12) {
    return {
      title: greet("Good morning", name),
      subtitle: pick(
        [grow, "What are we building today?", "Here's what's new today."],
        day,
      ),
    };
  }
  if (hour < 17) {
    return {
      title: greet("Good afternoon", name),
      subtitle: pick(
        [grow, "Here's how today is going.", "Let's keep the momentum going."],
        day,
      ),
    };
  }
  if (hour < 22) {
    return {
      title: greet("Good evening", name),
      subtitle: pick([grow, "Let's see how today went."], day),
    };
  }
  return {
    title: greet("Working late", name, "?"),
    subtitle: pick(["Let's wrap up the day.", grow], day),
  };
}

/** Rendered on the server, before the reader's clock is known. */
export function fallbackHeadline(
  opts: { name?: string | null; appName?: string | null } = {},
): HomeHeadline {
  const name = clean(opts.name);
  const appName = clean(opts.appName);
  return {
    title: greet("Welcome back", name),
    subtitle: appName
      ? `Let's keep growing ${appName}.`
      : "Let's continue growing your business.",
  };
}
