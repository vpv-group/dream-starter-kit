/**
 * Small rules the native chat screen draws by: which chat opens first, and
 * where a time is written between messages. Pure, so they are unit-tested.
 */

/** Chats written in the app or on the website (not Slack, text messages…). */
const OWN_CHANNELS = new Set(["web", "native"]);

/**
 * The slot beside a chat's title in the lists of chats, for where it came
 * from. A module that starts chats with a `source` (`POST /stream`) fills its
 * own, `chat.source-<source>`, with an icon; without one nothing shows.
 */
export const sourceSlot = (channel: string) => `chat.source-${channel}`;

/** The chat to open on: the newest one of the member's own, if any. */
export function firstThreadId(
  threads: readonly { id: string; channel: string }[],
): string | null {
  return threads.find((t) => OWN_CHANNELS.has(t.channel))?.id ?? null;
}

/** A pause this long between two messages gets a time above the second. */
const PAUSE_MS = 60 * 60 * 1000;

export function startsNewMoment(
  previous: string | undefined,
  current: string,
): boolean {
  if (!previous) return true;
  return Date.parse(current) - Date.parse(previous) >= PAUSE_MS;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** Whole calendar days between two moments, in the phone's time zone. */
function daysBetween(then: Date, now: Date): number {
  const start = (d: Date) =>
    new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  return Math.round((start(now) - start(then)) / DAY_MS);
}

/** "Today", "Yesterday", "Monday", "Dec 3" or "Dec 3, 2025". */
export function dayLabel(iso: string, now = new Date()): string {
  const then = new Date(iso);
  const days = daysBetween(then, now);
  if (days === 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days > 1 && days < 7) {
    return then.toLocaleDateString("en-US", { weekday: "long" });
  }
  return then.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    ...(then.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }),
  });
}

export const timeLabel = (iso: string) =>
  new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

/** The headings over the list of chats, the same as on the web. */
export function groupByAge<T extends { created_at: string }>(
  threads: readonly T[],
  now = new Date(),
): { title: string; threads: T[] }[] {
  const groups: { title: string; threads: T[] }[] = [];
  for (const thread of threads) {
    const days = daysBetween(new Date(thread.created_at), now);
    const title =
      days <= 0
        ? "Today"
        : days === 1
          ? "Yesterday"
          : days <= 7
            ? "Last 7 days"
            : days <= 30
              ? "Last 30 days"
              : "Older";
    const last = groups[groups.length - 1];
    if (last?.title === title) last.threads.push(thread);
    else groups.push({ title, threads: [thread] });
  }
  return groups;
}

/** "at 3:40 PM", or "on Monday at 9:00 AM" when it is most of a day away. */
export function renewsAtText(iso: string, now = new Date()): string {
  const far = Date.parse(iso) - now.getTime() > 20 * 60 * 60 * 1000;
  const time = `at ${timeLabel(iso)}`;
  if (!far) return time;
  const day = new Date(iso).toLocaleDateString("en-US", { weekday: "long" });
  return `on ${day} ${time}`;
}

export interface SlashCommand {
  name: "new" | "model" | "theme" | "delete";
  description: string;
}

const SLASH_COMMANDS: SlashCommand[] = [
  { name: "new", description: "Start a new chat" },
  { name: "model", description: "Change the AI model" },
  { name: "theme", description: "Switch dark and light mode" },
  { name: "delete", description: "Delete this chat" },
];

/** The commands to offer while the message is a "/" and part of a name. */
export function slashMatches(draft: string): SlashCommand[] {
  const typed = /^\/([a-z]*)$/i.exec(draft)?.[1]?.toLowerCase();
  if (typed === undefined) return [];
  return SLASH_COMMANDS.filter((command) => command.name.startsWith(typed));
}
