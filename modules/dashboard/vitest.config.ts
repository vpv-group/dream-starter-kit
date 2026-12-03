import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    // RLS suites need the local database; `pnpm test:rls` runs them.
    exclude: ["tests/rls/**"],
  },
});
