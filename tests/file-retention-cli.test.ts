import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { devGuard, retentionConfig, runRetention } from "../src/db/file-retention";
import { assertTestDatabaseName } from "./db-guard";

// ADR-0013 §3–§4: the CLI is a dry run unless --apply, and --apply is refused (exit 2) on the
// developer's live data: database spendgate_dev, or a store whose real path is the dev store.
// No test here starts a process pointed at spendgate_dev or its store: the refusal is shown
// in-process against a temporary stand-in for the dev store.
const TEST_URL = process.env.TEST_DATABASE_URL ?? "postgres://localhost:5432/spendgate_test";
assertTestDatabaseName(TEST_URL);
const tmp = mkdtempSync(join(tmpdir(), "spendgate-retention-cli-"));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

/** Runs the CLI with a from-scratch environment: nothing from `.env`, no inherited DATABASE_URL. */
function cli(args: string[], env: Record<string, string>) {
  const r = spawnSync(join("node_modules", ".bin", "tsx"), ["src/db/file-retention.ts", ...args], {
    env: { PATH: process.env.PATH ?? "", HOME: process.env.HOME ?? "", ...env },
    encoding: "utf8",
  });
  return { code: r.status, out: `${r.stdout}${r.stderr}` };
}

describe("retention CLI dev guard (ADR-0013 §4)", () => {
  const dev = join(tmp, "dev-store");
  const sha = `ab${"0".repeat(62)}`;
  mkdirSync(join(dev, "ab"), { recursive: true });
  writeFileSync(join(dev, "ab", sha), "x");

  it("names spendgate_dev by database name, whatever the store", async () => {
    expect(await devGuard("postgres://h/spendgate_dev", tmp, dev)).toBe("database spendgate_dev");
    expect(await devGuard(TEST_URL, tmp, dev)).toBeNull();
  });

  it("compares real paths: the store itself, a `..` path and a symlink are all refused", async () => {
    const link = join(tmp, "link-store");
    symlinkSync(dev, link);
    for (const root of [dev, join(dev, "..", "dev-store"), link]) {
      expect(await devGuard(TEST_URL, root, dev), root).toBe(`storage ${realpathSync(dev)}`);
    }
  });

  it("--apply on the dev store exits 2 and touches nothing; a dry run is allowed", async () => {
    const link = join(tmp, "link-store-2");
    symlinkSync(dev, link);
    const env = { DATABASE_URL: TEST_URL, FILE_CLEANUP_GRACE_HOURS: "0" };
    for (const root of [dev, link]) {
      for (const action of ["mark", "clean"]) {
        const code = await runRetention(
          [action, "--apply"],
          { ...env, FILE_STORAGE_DIR: root },
          dev,
        );
        expect(code, `${action} ${root}`).toBe(2);
      }
    }
    expect(existsSync(join(dev, "ab", sha))).toBe(true);
    expect(await runRetention(["clean"], { ...env, FILE_STORAGE_DIR: link }, dev)).toBe(0);
    expect(existsSync(join(dev, "ab", sha))).toBe(true);
  });
});

describe("retention CLI process (ADR-0013 §3)", () => {
  it("dry-runs on a test database and prints counts only", () => {
    const store = join(tmp, "empty-store");
    mkdirSync(store);
    const mark = cli(["mark"], { DATABASE_URL: TEST_URL, FILE_STORAGE_DIR: store });
    expect(mark.code, mark.out).toBe(0);
    expect(mark.out).toContain("retention mark (dry run, 90 days)");
    const clean = cli(["clean"], { DATABASE_URL: TEST_URL, FILE_STORAGE_DIR: store });
    expect(clean.code, clean.out).toBe(0);
    expect(clean.out).toContain("files 0, referenced 0, young 0");
    expect(clean.out).toContain("orphans 0, deleted 0, skipped 0");
  });

  it("rejects bad arguments and settings without echoing the value", () => {
    expect(cli(["purge"], { DATABASE_URL: TEST_URL }).code).toBe(1);
    expect(cli(["mark", "--force"], { DATABASE_URL: TEST_URL }).code).toBe(1);
    const r = cli(["mark"], { DATABASE_URL: TEST_URL, DISCARDED_RETENTION_DAYS: "-7secret" });
    expect(r.code).toBe(1);
    expect(r.out).toContain("DISCARDED_RETENTION_DAYS must be a whole number of 0 or more");
    expect(r.out).not.toContain("-7secret");
    expect(retentionConfig({})).toEqual({ days: 90, graceHours: 24 });
    const blank = { DISCARDED_RETENTION_DAYS: "0", FILE_CLEANUP_GRACE_HOURS: "" };
    expect(retentionConfig(blank)).toEqual({ days: 0, graceHours: 24 });
  });
});
