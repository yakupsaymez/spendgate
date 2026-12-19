import { execFileSync, spawn, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { checkMigrations, readJournal } from "../src/db/migration-gate";
import {
  type AppliedMigration,
  classifyMigrations,
  describeDrift,
  inSync,
  type JournalMigration,
} from "../src/domain/migration-gate";
import { assertTestDatabaseName } from "./db-guard";

const J: JournalMigration[] = [
  { tag: "0000_a", when: 100, hash: "h0" },
  { tag: "0001_b", when: 200, hash: "h1" },
  { tag: "0002_c", when: 300, hash: "h2" },
];
const applied = (...idx: number[]): AppliedMigration[] =>
  idx.map((i) => ({ hash: J[i]?.hash as string, createdAt: J[i]?.when as number }));

describe("AC12.4 migration gate: classification (drizzle 0.45 rule + hash check)", () => {
  it("empty database: every journal entry is pending, named by tag", () => {
    const drift = classifyMigrations(J, []);
    expect(drift.pending).toEqual(["0000_a", "0001_b", "0002_c"]);
    expect(inSync(drift)).toBe(false);
    const msg = describeDrift(drift, "spendgate");
    for (const tag of ["0000_a", "0001_b", "0002_c"]) expect(msg).toContain(tag);
    expect(msg).toContain("db:migrate");
  });

  it("one missing migration at the end is pending", () => {
    const drift = classifyMigrations(J, applied(0, 1));
    expect(drift).toMatchObject({ pending: ["0002_c"], gaps: [], modified: [], unknown: [] });
    expect(describeDrift(drift, "spendgate")).toContain("0002_c");
  });

  it("a missing migration in the middle is a gap that db:migrate will not apply", () => {
    const drift = classifyMigrations(J, applied(0, 2));
    expect(drift).toMatchObject({ pending: [], gaps: ["0001_b"], modified: [], unknown: [] });
    const msg = describeDrift(drift, "spendgate");
    expect(msg).toContain("0001_b");
    expect(msg).toMatch(/db:migrate will not apply/i);
    expect(msg).toMatch(/new migration/i);
  });

  it("an applied migration whose file changed afterwards is modified (ADR-0006 decision 4)", () => {
    const drift = classifyMigrations(J, [...applied(0, 2), { hash: "edited", createdAt: 200 }]);
    expect(drift).toMatchObject({ pending: [], gaps: [], modified: ["0001_b"], unknown: [] });
    expect(describeDrift(drift, "spendgate")).toContain("0001_b");
  });

  it("a database row unknown to the journal (database ahead of the build) stops startup", () => {
    const drift = classifyMigrations(J, [...applied(0, 1, 2), { hash: "h9", createdAt: 400 }]);
    expect(drift.unknown).toEqual([{ hash: "h9", createdAt: 400 }]);
    expect(inSync(drift)).toBe(false);
    expect(describeDrift(drift, "spendgate")).toContain("400");
  });

  it("all applied with identical hashes is in sync", () => {
    expect(inSync(classifyMigrations(J, applied(0, 1, 2)))).toBe(true);
  });
});

const TEST_URL = process.env.DATABASE_URL as string;
const GATE_URL = (() => {
  const u = new URL(TEST_URL);
  u.pathname = "/spendgate_gate_test";
  return u.toString();
})();

/** Drops and recreates the scratch database: no `drizzle` schema, no tables (name-guarded). */
async function recreateEmptyGateDatabase(): Promise<void> {
  assertTestDatabaseName(GATE_URL);
  const admin = new URL(GATE_URL);
  admin.pathname = "/postgres";
  const sql = postgres(admin.toString(), { onnotice: () => {} });
  try {
    await sql.unsafe('DROP DATABASE IF EXISTS "spendgate_gate_test" WITH (FORCE)');
    await sql.unsafe('CREATE DATABASE "spendgate_gate_test"');
  } finally {
    await sql.end();
  }
}

describe("AC12.4 migration gate against real PostgreSQL", () => {
  beforeAll(recreateEmptyGateDatabase);

  it("reads the journal with drizzle's hash (sha256 of the raw .sql file)", async () => {
    const journal = await readJournal();
    expect(journal.length).toBeGreaterThanOrEqual(18);
    expect(journal[0]?.tag).toBe("0000_init");
    expect(journal[0]?.hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it("the migrated test database is in sync", async () => {
    const { drift } = await checkMigrations(TEST_URL);
    expect(inSync(drift)).toBe(true);
  });

  it("an empty database does not crash: every migration is pending", async () => {
    const { drift, database } = await checkMigrations(GATE_URL);
    expect(database).toBe("spendgate_gate_test");
    expect(drift.pending).toHaveLength((await readJournal()).length);
    expect(drift.pending).toContain("0000_init");
  });
});

// The built production bundle, started the way the container starts it (AC12.4 + plan item 6).
describe("AC12.4 built server bundle refuses to start on an unmigrated database", () => {
  let storage = "";
  beforeAll(async () => {
    await recreateEmptyGateDatabase();
    execFileSync(
      "npx",
      ["vite", "build", "--config", "vite.server.config.ts", "--logLevel", "warn"],
      {
        stdio: "inherit",
      },
    );
    storage = mkdtempSync(join(tmpdir(), "spendgate-gate-"));
  }, 120_000);
  afterAll(() => rmSync(storage, { recursive: true, force: true }));

  const productionEnv = (databaseUrl: string, port: number) => ({
    PATH: process.env.PATH,
    NODE_ENV: "production",
    DATABASE_URL: databaseUrl,
    FILE_STORAGE_DIR: storage,
    APP_ORIGIN: "http://localhost:3299",
    SMTP_HOST: "smtp.invalid",
    // ADR-0015 §5 (E3): production needs the alert channel or this explicit opt-out.
    ALERT_CHANNEL: "disabled",
    // Production refuses the fake adapter; this run never extracts, so the key is never used.
    ANTHROPIC_API_KEY: "gate-test-unused",
    ANTHROPIC_MODEL: "claude-opus-5-5",
    COMPANY_TAX_ID: "1234567890",
    WORKER_ENABLED: "false",
    UI_DIST_DIR: "",
    PORT: String(port),
  });

  it("exits with code 1 and names the missing migrations by tag", () => {
    const run = spawnSync("node", ["dist-server/server.mjs"], {
      env: productionEnv(GATE_URL, 3298),
      encoding: "utf8",
      timeout: 30_000,
    });
    expect(run.status).toBe(1);
    expect(run.stderr).toContain("0000_init");
    expect(run.stderr).toContain("0017_outbox_delivery_contract");
  });

  it("starts on the migrated test database and /healthz answers 200", async () => {
    const child = spawn("node", ["dist-server/server.mjs"], {
      env: productionEnv(TEST_URL, 3299),
      stdio: "pipe",
    });
    try {
      let status = 0;
      for (let i = 0; i < 50 && status !== 200; i += 1) {
        await new Promise((r) => setTimeout(r, 200));
        status = await fetch("http://localhost:3299/healthz").then(
          (r) => r.status,
          () => 0,
        );
      }
      expect(status).toBe(200);
    } finally {
      child.kill("SIGTERM");
    }
  }, 30_000);
});
