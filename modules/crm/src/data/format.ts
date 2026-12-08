/** Display formatting shared by web and native. Dates are treated as UTC. */

export function formatCurrency(
  value: number | string | null | undefined,
  currency = "USD",
  opts: { compact?: boolean; cents?: boolean } = {},
): string {
  if (value === null || value === undefined || value === "") return "";
  const n = Number(value);
  if (!Number.isFinite(n)) return "";
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    notation: opts.compact ? "compact" : "standard",
    maximumFractionDigits: opts.compact ? 1 : opts.cents ? 2 : 0,
    minimumFractionDigits: opts.cents && !opts.compact ? 2 : 0,
  }).format(n);
}

export function formatNumber(
  value: number | string | null | undefined,
): string {
  if (value === null || value === undefined || value === "") return "";
  const n = Number(value);
  return Number.isFinite(n) ? new Intl.NumberFormat("en-US").format(n) : "";
}

const MONTH = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

function toDate(value: string | Date): Date {
  if (value instanceof Date) return value;
  return /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? new Date(`${value}T00:00:00Z`)
    : new Date(value);
}

/** "Dec 12, 2026" (or "Dec 12" when `short`). */
export function formatDate(
  value: string | Date | null | undefined,
  short = false,
): string {
  if (!value) return "";
  const d = toDate(value);
  if (Number.isNaN(d.getTime())) return "";
  const base = `${MONTH[d.getUTCMonth()]} ${d.getUTCDate()}`;
  return short ? base : `${base}, ${d.getUTCFullYear()}`;
}

export function formatDateTime(
  value: string | Date | null | undefined,
): string {
  if (!value) return "";
  const d = toDate(value);
  if (Number.isNaN(d.getTime())) return "";
  return `${formatDate(d)} · ${d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}`;
}

/** Today's date as YYYY-MM-DD in the viewer's time zone. */
export function todayIso(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** Whole days from `today` to `date` (both YYYY-MM-DD or ISO). */
export function daysBetween(today: string, date: string): number {
  const a = toDate(today.slice(0, 10)).getTime();
  const b = toDate(date.slice(0, 10)).getTime();
  return Math.round((b - a) / 86_400_000);
}

/** "Today", "Tomorrow", "Yesterday", "In 24 days", "3 days ago", else a date. */
export function relativeDay(
  date: string | null | undefined,
  today: string,
): string {
  if (!date) return "";
  const n = daysBetween(today, date);
  if (n === 0) return "Today";
  if (n === 1) return "Tomorrow";
  if (n === -1) return "Yesterday";
  if (n > 1 && n <= 60) return `In ${n} days`;
  if (n < -1 && n >= -30) return `${-n} days ago`;
  return formatDate(
    date,
    toDate(date).getUTCFullYear() === toDate(today).getUTCFullYear(),
  );
}

/** "+12.1%" / "−3.2%" change from `previous` to `value` (null if no baseline). */
export function percentChange(value: number, previous: number): number | null {
  if (!previous) return null;
  return ((value - previous) / Math.abs(previous)) * 100;
}

export function formatDelta(pct: number): string {
  const sign = pct > 0 ? "+" : pct < 0 ? "−" : "";
  return `${sign}${Math.abs(pct).toFixed(1)}%`;
}

export function initials(name: string | null | undefined): string {
  const parts = (name ?? "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  const first = parts[0]?.[0] ?? "";
  const last = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? "") : "";
  return (first + last).toUpperCase();
}

/** "Good morning" / "Good afternoon" / "Good evening". */
export function greeting(now = new Date()): string {
  const h = now.getHours();
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

/** Normalise a website into an absolute URL for links. */
export function websiteHref(value: string): string {
  return /^https?:\/\//i.test(value) ? value : `https://${value}`;
}

/** Display string for an unknown cell value (objects become JSON, null ""). */
export function str(value: unknown, fallback = ""): string {
  if (value === null || value === undefined) return fallback;
  if (typeof value === "string") return value;
  if (
    typeof value === "number" ||
    typeof value === "boolean" ||
    typeof value === "bigint"
  )
    return String(value);
  return JSON.stringify(value);
}
