import { defineConfig } from "vitest/config";

// Unit tests (src/biz) need nothing and run in the CI unit job.
export default defineConfig({
  test: {
    include: ["src/biz/**/*.test.ts"],
  },
});
