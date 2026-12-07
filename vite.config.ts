import react from "@vitejs/plugin-react";
import { configDefaults, defineConfig } from "vitest/config";
import { assertTestDatabaseName } from "./tests/db-guard";

// AC6.4: tests never read DATABASE_URL; they run only against a `_test` database (fail-fast).
const testDatabaseUrl = process.env.TEST_DATABASE_URL ?? "postgres://localhost:5432/spendgate_test";
assertTestDatabaseName(testDatabaseUrl);

// E2E points the dev proxy at its own API port (see playwright.config.ts).
const apiTarget = process.env.API_PROXY_TARGET ?? "http://localhost:3000";

export default defineConfig({
  plugins: [react()],
  server: {
    // Dev pins 5173; E2E's CLI `--port 5174 --strictPort` overrides both (playwright.config.ts).
    port: 5173,
    strictPort: true,
    proxy: {
      "/auth": apiTarget,
      "/documents": apiTarget,
      "/departments": apiTarget,
      "/envelopes": apiTarget,
      "/approvals": apiTarget,
      "/desk": apiTarget,
      "/budget": apiTarget,
    },
  },
  test: {
    include: ["tests/**/*.test.ts"],
    exclude: [...configDefaults.exclude, "e2e/**"],
    env: {
      DATABASE_URL: testDatabaseUrl,
    },
    fileParallelism: false,
  },
});
