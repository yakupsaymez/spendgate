import react from "@vitejs/plugin-react";
import { configDefaults, defineConfig } from "vitest/config";

// E2E points the dev proxy at its own API port (see playwright.config.ts).
const apiTarget = process.env.API_PROXY_TARGET ?? "http://localhost:3000";

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      "/auth": apiTarget,
      "/documents": apiTarget,
      "/departments": apiTarget,
      "/envelopes": apiTarget,
      "/approvals": apiTarget,
    },
  },
  test: {
    include: ["tests/**/*.test.ts"],
    exclude: [...configDefaults.exclude, "e2e/**"],
    env: {
      DATABASE_URL: process.env.TEST_DATABASE_URL ?? "postgres://localhost:5432/spendgate_test",
    },
    fileParallelism: false,
  },
});
