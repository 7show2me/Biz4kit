import { defineConfig } from "vitest/config";

// Unit tests (src/biz) need nothing. The sale-loop tests run against the Neon
// `test` branch like packages/db (D113): migrations once as the owner, then the app role.
export default defineConfig({
  test: {
    include: ["src/**/*.test.ts"],
    globalSetup: ["../db/src/test/global-setup.ts"],
    testTimeout: 60_000,
    hookTimeout: 120_000,
  },
});
