import { z } from "zod/v4";

import type { PhoneSignup } from "./auth-settings";

/**
 * What a new account still has to tell us once its email is proven, decided
 * the same way for the website and the app (docs/AUTH.md → Names and the
 * steps after sign-up). Each platform draws its own screen for a step; this
 * file only says which one is next. PURE, so every branch is unit-tested.
 */
export type SignupStep = "phone" | "name";

/** The website page for each step. */
export const SIGNUP_STEP_PATHS: Record<SignupStep, string> = {
  phone: "/welcome/phone",
  name: "/welcome/name",
};

/** The step a website path belongs to, or null. */
export function signupStepOf(path: string): SignupStep | null {
  const page = path.split(/[?#]/)[0];
  const steps: SignupStep[] = ["phone", "name"];
  return steps.find((step) => SIGNUP_STEP_PATHS[step] === page) ?? null;
}

/** The `profiles` columns the decision reads. */
export interface SignupProfile {
  first_name?: string | null;
  last_name?: string | null;
  /** Missing (not null) on a backend older than these columns. */
  signup_completed_at?: string | null;
  phone_verified_at?: string | null;
  /** "Not now" on an optional phone step. */
  phone_skipped_at?: string | null;
  is_staff?: boolean | null;
  is_anonymous?: boolean | null;
}

const filled = (v: string | null | undefined) => Boolean(v?.trim());

/**
 * The next step, or null when there is nothing left to ask. Staff go straight
 * to their work and an anonymous visitor has no account yet, so neither is
 * asked. Accounts that finished before (or existed before these steps did)
 * are never sent through again.
 */
export function nextSignupStep(
  profile: SignupProfile | null | undefined,
  { phoneSignup }: { phoneSignup: PhoneSignup },
): SignupStep | null {
  if (!profile || profile.is_staff || profile.is_anonymous) return null;
  if (profile.signup_completed_at !== null) return null;
  // Null, not missing: an older backend can't store a verified number.
  if (phoneSignup !== "off" && profile.phone_verified_at === null) {
    const skipped = phoneSignup === "optional" && profile.phone_skipped_at;
    if (!skipped) return "phone";
  }
  if (!filled(profile.first_name) || !filled(profile.last_name)) return "name";
  return null;
}

const nameSchema = (label: string) =>
  z
    .string()
    .trim()
    .min(1, `Enter your ${label} name`)
    .max(80, "Use at most 80 characters");

export const namesSchema = z.object({
  firstName: nameSchema("first"),
  lastName: nameSchema("last"),
});
export type NamesInput = z.infer<typeof namesSchema>;

/** "Ada Lovelace" from its parts; undefined when both are blank. */
export function fullName(
  firstName?: string | null,
  lastName?: string | null,
): string | undefined {
  return (
    [firstName, lastName]
      .map((v) => v?.trim())
      .filter(Boolean)
      .join(" ") || undefined
  );
}

/**
 * The sign-up form's names as auth user_metadata. `handle_new_user` copies
 * them to the new profile, whichever sign-up method created it.
 */
export function namesMetadata(names: {
  firstName?: string | null;
  lastName?: string | null;
}): Record<string, string> | undefined {
  const first = names.firstName?.trim();
  const last = names.lastName?.trim();
  const display = fullName(first, last);
  if (!display) return undefined;
  return {
    display_name: display,
    ...(first ? { first_name: first } : {}),
    ...(last ? { last_name: last } : {}),
  };
}

/**
 * What to prefill the name step with: names already saved, else what the
 * sign-in provider sent (Google and Apple send either parts or one full
 * name). The person confirms it, so a wrong split is only a suggestion.
 */
export function suggestNames(
  profile: Pick<SignupProfile, "first_name" | "last_name"> | null | undefined,
  metadata: unknown,
): NamesInput {
  const meta = (metadata ?? {}) as Record<string, unknown>;
  const text = (...keys: string[]): string => {
    for (const key of keys) {
      const v = meta[key];
      if (typeof v === "string" && v.trim()) return v.trim();
    }
    return "";
  };
  const whole = text("full_name", "name", "display_name");
  // Not a name: some providers repeat the email here.
  const words = whole.includes("@") ? [] : whole.split(/\s+/).filter(Boolean);
  const first =
    profile?.first_name?.trim() ??
    (text("first_name", "given_name") || (words[0] ?? ""));
  const last =
    profile?.last_name?.trim() ??
    (text("last_name", "family_name") || words.slice(1).join(" "));
  return { firstName: first.slice(0, 80), lastName: last.slice(0, 80) };
}
