import { z } from "zod/v4";

/**
 * What a deployment tells the Dream registry it is (docs/MODULES.md → Site
 * license). Its own file, with no Node imports, because the env schema
 * (`DREAM_SITE_KIND`, src/env.ts) imports it and env.ts reaches client code.
 */
export const SITE_ENVIRONMENTS = [
  "production",
  "staging",
  "development",
] as const;
export type SiteEnvironment = (typeof SITE_ENVIRONMENTS)[number];
/** The `DREAM_SITE_KIND` env var's schema. */
export const siteKindSchema = z.enum(SITE_ENVIRONMENTS);
