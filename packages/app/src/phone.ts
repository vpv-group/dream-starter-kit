/**
 * Phone numbers as people type them, for both apps (docs/AUTH.md → Phone
 * numbers). Its own entry (`@acme/app/phone`) because of the numbering data:
 * only the screens that take a number load it. PURE.
 */
import type { CountryCode } from "libphonenumber-js/min";
import {
  AsYouType,
  getCountryCallingCode,
  isSupportedCountry,
  parsePhoneNumberFromString,
} from "libphonenumber-js/min";

const FALLBACK: CountryCode = "US";

/** The country a locale such as "en-GB" names, else the United States. */
export function countryOf(locale: string | null | undefined): CountryCode {
  const region = /[-_]([a-z]{2})(?![a-z])/i.exec(locale ?? "")?.[1];
  const code = region?.toUpperCase() ?? "";
  return isSupportedCountry(code) ? code : FALLBACK;
}

/** What an empty field starts with: "+1 ". */
export const phoneStart = (country: CountryCode) =>
  `+${getCountryCallingCode(country)} `;

/**
 * The field's next value after an edit. It always starts with "+", so a number
 * pad with no plus key can still type any country code. A number pasted or
 * autofilled without one is read as `country`'s.
 */
export function typePhone(
  text: string,
  previous: string,
  country: CountryCode,
): string {
  // Focus can leave the cursor before the prefilled code, and a pasted number
  // often brings its own: what was added goes after the code, or replaces it.
  const added = text.startsWith(previous)
    ? text.slice(previous.length)
    : text.endsWith(previous)
      ? text.slice(0, -previous.length)
      : null;
  if (added && previous) {
    text = added.trim().startsWith("+") ? added.trim() : previous + added;
    if (text === added.trim()) previous = "";
  }
  const digits = text.replace(/\D/g, "");
  if (!digits) return "+";
  if (!text.trim().startsWith("+")) {
    // Only the "+" itself was deleted: put it back.
    if (digits === previous.replace(/\D/g, "")) return previous;
    const local = parsePhoneNumberFromString(text, country);
    return local?.isPossible()
      ? local.formatInternational()
      : new AsYouType().input(`+${getCountryCallingCode(country)}${digits}`);
  }
  // Spacing it out again while deleting or editing would move the cursor.
  if (!text.startsWith(previous.trimEnd())) return text;
  return new AsYouType().input(`+${digits}`);
}

/**
 * "+17145550100", or null while it can't be a phone number. Only the length
 * is judged: the numbering data here ages, and would turn away a new area code.
 */
export function toE164(text: string): string | null {
  const phone = parsePhoneNumberFromString(text);
  return phone?.isPossible() ? phone.number : null;
}

/** "+1 714 555 0100" for reading; anything unreadable comes back as it was. */
export const formatPhone = (value: string) =>
  parsePhoneNumberFromString(value)?.formatInternational() ?? value;
