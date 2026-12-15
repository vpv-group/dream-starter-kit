import "server-only";

import type { PayloadRequest } from "payload";

import type { SetupStep, SetupStepProvider } from "@acme/mod-kit/admin";

import type { SetupEntry } from "./setup";
import { disabledModuleSlugs } from "~/lib/mod/enabled";
import { getUpdates } from "~/lib/mod/updates";
import { modSetupSteps } from "~/mod/registry.admin-server.generated";
import { getAdminPreference, withTimeout } from "./provider-utils";
import {
  SETUP_PREFERENCE_KEY,
  sortSteps,
  tagSteps,
  wasEditedAfterCreation,
} from "./setup";

/**
 * The steps of getting a new site ready: the kit's own plus what enabled
 * modules add (`./admin-server` → `setupSteps`). Admins only (the widget
 * checks). A provider that fails or is slow is skipped.
 */
async function globalReviewed(
  req: PayloadRequest,
  slug: "theme-settings" | "authentication-settings",
): Promise<boolean> {
  try {
    const doc = (await req.payload.findGlobal({
      slug,
      depth: 0,
      overrideAccess: false,
      req,
    })) as { createdAt?: string | null; updatedAt?: string | null };
    return wasEditedAfterCreation(doc);
  } catch {
    return false;
  }
}

const coreSteps: SetupStepProvider = async ({ req }) => {
  const [updates, brand, signIn] = await Promise.all([
    getUpdates().catch(() => null),
    globalReviewed(req, "theme-settings"),
    globalReviewed(req, "authentication-settings"),
  ]);
  const steps: SetupStep[] = [
    {
      id: "account",
      title: "Create your account",
      done: true,
      href: "/account",
      actionLabel: "Open",
      order: 10,
    },
  ];
  // Only where the site has registered with Meet Dream (not on localhost).
  if (updates?.status === "ok") {
    steps.push({
      id: "github",
      title: "Connect GitHub",
      done: updates.connected,
      href: "/connections#github",
      actionLabel: "Connect",
      order: 20,
    });
  }
  steps.push(
    {
      id: "brand",
      title: "Set your brand",
      done: brand,
      href: "/globals/theme-settings",
      actionLabel: "Open",
      order: 30,
    },
    {
      id: "sign-in",
      title: "Review sign-in methods",
      done: signIn,
      href: "/globals/authentication-settings",
      actionLabel: "Review",
      order: 40,
    },
  );
  return steps;
};

export async function getSetupSteps(
  req: PayloadRequest,
): Promise<{ steps: SetupEntry[]; dismissed: boolean }> {
  const disabled = new Set(await disabledModuleSlugs());
  const providers: [string, SetupStepProvider][] = [
    ["core", coreSteps],
    ...Object.entries(modSetupSteps).filter(([slug]) => !disabled.has(slug)),
  ];
  const [settled, stored] = await Promise.all([
    Promise.allSettled(
      providers.map(([slug, provider]) =>
        withTimeout(provider({ req }), `[admin-setup] ${slug}`, 3_000),
      ),
    ),
    getAdminPreference<{ dismissed?: boolean }>(
      req,
      SETUP_PREFERENCE_KEY,
    ).catch(() => null),
  ]);
  const steps = sortSteps(
    settled.flatMap((result, index) => {
      const slug = providers[index]?.[0] ?? "";
      if (result.status === "fulfilled") return tagSteps(slug, result.value);
      req.payload.logger.warn(
        `[admin-setup] ${slug}: ${String(result.reason)}`,
      );
      return [];
    }),
  );
  return { steps, dismissed: stored?.dismissed === true };
}
