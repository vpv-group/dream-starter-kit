import type { SetupStep } from "@acme/mod-kit/admin";

/**
 * Home → Finish Setting Up, as data. Pure: setup-server.ts gathers the steps.
 */

/** A step, tagged with where it came from. */
export interface SetupEntry extends SetupStep {
  /** `<source>:<id>`. */
  key: string;
}

/** The preference key the guide's dismissal is stored under (per user). */
export const SETUP_PREFERENCE_KEY = "admin-setup";

export function tagSteps(source: string, steps: SetupStep[]): SetupEntry[] {
  return steps.map((step) => ({ ...step, key: `${source}:${step.id}` }));
}

/** In order; steps with the same order keep the order they arrived in. */
export function sortSteps(steps: SetupEntry[]): SetupEntry[] {
  return steps
    .map((step, index) => ({ step, index }))
    .sort(
      (a, b) =>
        (a.step.order ?? 100) - (b.step.order ?? 100) || a.index - b.index,
    )
    .map(({ step }) => step);
}

export function setupProgress(steps: SetupEntry[]): {
  done: number;
  total: number;
  complete: boolean;
} {
  const done = steps.filter((step) => step.done).length;
  return { done, total: steps.length, complete: done === steps.length };
}

/**
 * A settings page counts as reviewed once someone has saved it after it was
 * first created (the seed creates it; a person changes it later).
 */
export function wasEditedAfterCreation(doc: {
  createdAt?: string | null;
  updatedAt?: string | null;
}): boolean {
  if (!doc.createdAt || !doc.updatedAt) return false;
  const gap =
    new Date(doc.updatedAt).getTime() - new Date(doc.createdAt).getTime();
  return gap > 5_000;
}
