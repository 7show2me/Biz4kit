import { defineConfig } from "vitest/config";

// The sale-loop tests run against the Neon `test` branch like packages/db (D113):
// migrations once as the owner, then the app role. CI runs them in the database job.
export default defineConfig({
  test: {
    include: ["src/**/*.test.ts"],
    exclude: ["src/biz/**"],
    globalSetup: ["../db/src/test/global-setup.ts"],
    testTimeout: 60_000,
    hookTimeout: 120_000,
  },
});
