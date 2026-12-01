/**
 * Home's headline while an admin's site is still being set up: "Welcome to
 * Acme, Jane!" over a cheery line picked at random from the ones that fit
 * where they are — how far through Finish Setting Up they are, and how many
 * sessions they've had in the admin. The same line never shows twice in a
 * row. Pure, so the tests can pin the dice.
 *
 * A session is a visit to Home at least `SESSION_GAP_MS` after the last one
 * (Supabase keeps no sign-in count). It's stored per person in Payload's
 * preferences under `HOME_VISITS_PREFERENCE_KEY`.
 */

import type { HomeHeadline } from "./home-headline";

export const HOME_VISITS_PREFERENCE_KEY = "admin-home-visits";
export const SESSION_GAP_MS = 30 * 60_000;

export interface HomeVisits {
  /** Sessions so far, this one included. */
  sessions: number;
  lastSeenAt: string;
  /** The setup line shown last time, so the next one differs. */
  lastSetupLine?: string;
}

export interface SetupStage {
  /** Finish Setting Up steps done, and in all. */
  done: number;
  total: number;
  /** Sessions so far, this one included (1 = first visit). */
  sessions: number;
}

/** The visit record after this visit: a new session after a long enough gap. */
export function nextVisits(
  previous: Partial<HomeVisits> | null | undefined,
  now: Date,
): HomeVisits {
  const sessions =
    typeof previous?.sessions === "number" && previous.sessions > 0
      ? previous.sessions
      : 0;
  const last = previous?.lastSeenAt ? Date.parse(previous.lastSeenAt) : NaN;
  const newSession =
    sessions === 0 ||
    Number.isNaN(last) ||
    now.getTime() - last >= SESSION_GAP_MS;
  return {
    ...(previous?.lastSetupLine
      ? { lastSetupLine: previous.lastSetupLine }
      : {}),
    sessions: newSession ? sessions + 1 : sessions,
    lastSeenAt: now.toISOString(),
  };
}

// `{remaining}` and `{done}` are filled in; lines that use them only appear
// where the count is 2 or more, so they never read "1 steps".

/** The very first visit. */
const FIRST_VISIT = [
  "A few steps below and your site is ready.",
  "Let's get you set up. A few quick steps below!",
  "Great to have you! A few steps below and you're ready to launch.",
  "Your new site is waiting. Let's finish setting it up together.",
  "Welcome aboard! The steps below will have you live in no time.",
];

/** Back again, little done yet. */
const GETTING_STARTED = [
  "Ready when you are! The steps below will get you going.",
  "Let's pick up where you left off. A few quick steps below.",
  "A little setup below, and you're open for business.",
  "You've got this: {remaining} quick steps to go.",
  "Every great site starts here. Let's knock out the steps below.",
];

/** Back several times and still near the start: no pressure. */
const NO_RUSH = [
  "No rush! Pick up right where you left off below.",
  "Good to see you again! One small step today goes a long way.",
  "Whenever you're ready, your launch checklist is right below.",
];

/** A third to two thirds through. */
const MAKING_PROGRESS = [
  "Nice progress! {remaining} steps to go.",
  "You're {done} steps in. Keep the momentum going!",
  "Your site is taking shape. {remaining} more steps and it's ready.",
  "Look at you go! Just {remaining} steps left.",
  "Great momentum! You're well on your way.",
];

/** Most of the way, a few steps left. */
const ALMOST_THERE = [
  "So close! Just {remaining} steps left.",
  "Nearly there! The finish line is just below.",
  "Everything's coming together. Only {remaining} steps to go.",
  "You're on a roll! Wrap up the last few steps below.",
];

/** One step left. */
const ONE_LEFT = [
  "Just one step left. You're almost live!",
  "One more step and your site is ready to shine.",
  "So close! Finish the last step below and you're ready.",
  "The final step is waiting below. You've got this!",
];

/** Every line, for the tests. */
export const SETUP_LINES = [
  ...FIRST_VISIT,
  ...GETTING_STARTED,
  ...NO_RUSH,
  ...MAKING_PROGRESS,
  ...ALMOST_THERE,
  ...ONE_LEFT,
];

/** The lines that fit this stage (templates, not yet filled in). */
export function setupLinePool({ done, total, sessions }: SetupStage): string[] {
  const remaining = Math.max(total - done, 0);
  // Progress unknown (the guide failed to load): lines without counts.
  if (total === 0) return FIRST_VISIT;
  const ratio = done / total;
  if (remaining <= 1) return ONE_LEFT;
  if (sessions <= 1) return FIRST_VISIT;
  if (ratio >= 2 / 3) return ALMOST_THERE;
  if (ratio >= 1 / 3 && done >= 2) return MAKING_PROGRESS;
  return sessions >= 5 ? [...GETTING_STARTED, ...NO_RUSH] : GETTING_STARTED;
}

export function fillSetupLine(
  template: string,
  { done, total }: Pick<SetupStage, "done" | "total">,
): string {
  return template
    .replaceAll("{remaining}", String(Math.max(total - done, 0)))
    .replaceAll("{done}", String(done));
}

export function setupHeadline(
  stage: SetupStage,
  opts: {
    name?: string | null;
    appName: string;
    /** The line shown last time; skipped so the next one differs. */
    previous?: string | null;
    random?: () => number;
  },
): HomeHeadline & { line: string } {
  const pool = setupLinePool(stage);
  const fresh = pool.filter((line) => line !== opts.previous);
  const choices = fresh.length ? fresh : pool;
  const random = opts.random ?? Math.random;
  const line =
    choices[
      Math.min(Math.floor(random() * choices.length), choices.length - 1)
    ] ?? "A few steps below and your site is ready.";
  const name = opts.name?.trim();
  const who = name?.length ? `, ${name}` : "";
  return {
    title:
      stage.sessions <= 1
        ? `Welcome to ${opts.appName}${who}!`
        : `Welcome back to ${opts.appName}${who}!`,
    subtitle: fillSetupLine(line, stage),
    line,
  };
}
