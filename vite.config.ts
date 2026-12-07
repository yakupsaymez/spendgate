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
    // Dev pins 5175 (5173 belongs to another local project); E2E's CLI `--port 5174 --strictPort`
    // overrides both (playwright.config.ts). Open dev at http://spendgate.localhost:5175 so the
    // browser keeps SpendGate's cookies and saved passwords apart from other localhost apps.
    port: 5175,
    strictPort: true,
    allowedHosts: ["spendgate.localhost"],
    proxy: {
      "/auth": apiTarget,
      "/documents": apiTarget,
      "/departments": apiTarget,
      "/envelopes": apiTarget,
      "/approvals": apiTarget,
      "/desk": apiTarget,
      "/budget": apiTarget,
      // Slice 8 API; the Admin screen itself is the SPA root under `?view=admin`.
      "/admin": apiTarget,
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
