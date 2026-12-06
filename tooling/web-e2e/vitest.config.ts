import { defineConfig } from "vitest/config";

// Unit tests for the suite's own tooling. They live in unit/, outside
// Playwright's testDir (src/), which would otherwise collect *.test.ts.
export default defineConfig({
  test: {
    environment: "node",
    include: ["unit/**/*.test.ts"],
  },
});
