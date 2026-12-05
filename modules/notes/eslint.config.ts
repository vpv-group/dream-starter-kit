import { defineConfig } from "eslint/config";

import { baseConfig } from "@acme/eslint-config/base";
import { reactConfig } from "@acme/eslint-config/react";

export default defineConfig(
  {
    ignores: [
      "supabase/**",
      "src/payload/migrations/2*",
      // Vendored Plate UI + demo AI routes (plate:sync). Kit adapters live
      // under src/web/plate/adapters and src/server/ai-adapters.
      "src/web/plate/components/**",
      "src/web/plate/hooks/**",
      "src/web/plate/lib/**",
      "src/web/plate/blocks/**",
      "src/web/plate/app/**",
      // Adapters are typechecked via tsc; eslint project-service trips on the
      // vendored plate tree layout without a local tsconfig.
      "src/web/plate/adapters/**",
      "src/server/ai/**",
    ],
  },
  baseConfig,
  reactConfig,
  {
    // Supabase row types treat many columns as non-null; defensive `??` /
    // optional chains still help at runtime after RPC/json round-trips.
    files: ["src/server/mcp.ts", "src/server/notify-helpers.ts"],
    rules: {
      "@typescript-eslint/no-unnecessary-condition": "off",
      "@typescript-eslint/prefer-nullish-coalescing": "off",
    },
  },
);
