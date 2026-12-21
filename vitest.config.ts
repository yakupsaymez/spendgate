import { configDefaults, defineConfig, mergeConfig } from "vitest/config";
import { assertTestDatabaseName } from "./tests/db-guard.ts";
import viteConfig from "./vite.config.ts";

// AC6.4: tests never read DATABASE_URL; they run only against a `_test` database (fail-fast).
const testDatabaseUrl = process.env.TEST_DATABASE_URL ?? "postgres://localhost:5432/spendgate_test";
assertTestDatabaseName(testDatabaseUrl);

export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      include: ["tests/**/*.test.ts"],
      exclude: [...configDefaults.exclude, "e2e/**"],
      env: {
        DATABASE_URL: testDatabaseUrl,
      },
      fileParallelism: false,
      // AC23B.3: workers drop git's hook variables (GIT_DIR, GIT_INDEX_FILE, …) before any test.
      setupFiles: ["tests/setup-git-env.ts"],
      // ADR-0014: every in-process request writes a JSON line; keep them out of the run's output.
      // Tests that read logs capture the process streams themselves (tests/log-capture.ts).
      onConsoleLog: (log) => !log.includes('"msg":"request"'),
    },
  }),
);
