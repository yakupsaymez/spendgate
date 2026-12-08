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
    },
  }),
);
