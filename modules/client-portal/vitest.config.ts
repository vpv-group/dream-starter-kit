import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    // tests/rls runs with the kit's `pnpm test:rls` (needs Supabase).
    exclude: ["tests/rls/**"],
  },
});
