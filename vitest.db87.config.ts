import { defineConfig } from "vitest/config";

// 87 Street database tests: every migration plus the 87 Street seed
// (supabase/setup-87.sql), run against a throwaway Postgres 17.
export default defineConfig({
  test: {
    include: ["tests/db87/**/*.test.ts"],
    environment: "node",
    globalSetup: ["tests/db87/global-setup.ts"],
    fileParallelism: false,
    testTimeout: 60_000,
    hookTimeout: 120_000,
  },
});
