/**
 * Two letters for an avatar fallback: "Sam Rivera" → "SR", and the start of
 * the email's local part when there's no name ("sam@x.io" → "SA").
 */
export function initials(name: string | null | undefined, email = ""): string {
  // Blank strings fall through too, hence explicit checks rather than `??`.
  const trimmed = name?.trim() ?? "";
  const local = email.split("@")[0] ?? "";
  const source = trimmed !== "" ? trimmed : local !== "" ? local : "?";
  const parts = source.split(/\s+/).filter(Boolean);
  const letters =
    parts.length > 1
      ? `${parts[0]?.[0] ?? ""}${parts[parts.length - 1]?.[0] ?? ""}`
      : source.slice(0, 2);
  return letters.toUpperCase();
}
