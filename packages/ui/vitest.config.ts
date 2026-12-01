import { defineConfig } from "vitest/config";

export default defineConfig({
  // Components are .tsx with the automatic JSX runtime (no React import).
  esbuild: { jsx: "automatic" },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
});
