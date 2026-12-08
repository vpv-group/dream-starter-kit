import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      // Server code (src/server/**) starts with `import "server-only"`, whose
      // real module throws outside a Server Components build.
      "server-only": fileURLToPath(
        new URL("./tests/stubs/server-only.ts", import.meta.url),
      ),
    },
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    // DB suites run with the kit's `pnpm test:rls`; browser specs with `pnpm test:e2e`.
    exclude: ["tests/rls/**", "e2e/**", "**/node_modules/**"],
  },
});
