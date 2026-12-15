import { spawnSync } from "node:child_process";
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createDb } from "../src/db/client";
import { runMigrations } from "../src/db/migrate";
import { adminEvents, departments, users } from "../src/db/schema";
import { seedFirstFinance } from "../src/db/seed-production";
import { verifyPassword } from "../src/server/password";
import { truncateTestTables } from "./db-guard";

const ADMIN = { email: "Admin@Example.com", password: "a-long-secret-from-env" };

describe("production seed: exactly one FINANCE, only into an empty user table", () => {
  const conn = createDb();
  beforeEach(async () => {
    await runMigrations();
    await truncateTestTables(conn.db, ["sessions", "users", "departments", "documents"]);
  });
  afterAll(() => conn.close());

  it("creates a single FINANCE account with the password from the environment", async () => {
    await seedFirstFinance(conn.db, ADMIN);
    const rows = await conn.db.select().from(users);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ email: "admin@example.com", role: "FINANCE" });
    expect(await verifyPassword(ADMIN.password, rows[0]?.passwordHash as string)).toBe(true);
  });

  it("ADR-0012 §2 writes one USER_CREATED event with a NULL (SYSTEM) actor and no password", async () => {
    await seedFirstFinance(conn.db, ADMIN);
    const [user] = await conn.db.select().from(users);
    const events = await conn.db.select().from(adminEvents);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      actorId: null,
      subjectKind: "USER",
      subjectId: user?.id,
      event: "USER_CREATED",
      before: null,
      after: { email: "admin@example.com", role: "FINANCE", disabledAt: null },
    });
    const text = JSON.stringify(events);
    expect(text).not.toContain(ADMIN.password);
    expect(text).not.toContain("scrypt$");
    expect(text).not.toContain(user?.passwordHash as string);
  });

  it("creates no OPERATOR, no demo department and no known-password account", async () => {
    await seedFirstFinance(conn.db, ADMIN);
    expect(await conn.db.select().from(users).where(eq(users.role, "OPERATOR"))).toEqual([]);
    expect(await conn.db.select().from(departments)).toEqual([]);
  });

  it("refuses when any user already exists and changes nothing", async () => {
    await seedFirstFinance(conn.db, ADMIN);
    await expect(
      seedFirstFinance(conn.db, { email: "second@example.com", password: "another-long-secret" }),
    ).rejects.toThrow(/already has 1 user/);
    expect(await conn.db.select().from(users)).toHaveLength(1);
  });

  it("names the broken rule, never the password itself, before touching the database", async () => {
    const short = "elevenchars";
    const tooShort = seedFirstFinance(conn.db, { ...ADMIN, password: short });
    await expect(tooShort).rejects.toThrow(
      /SPENDGATE_ADMIN_PASSWORD: must be at least 12 characters/,
    );
    await expect(tooShort).rejects.not.toThrow(new RegExp(short));
    await expect(
      seedFirstFinance(conn.db, { ...ADMIN, password: "x".repeat(257) }),
    ).rejects.toThrow(/SPENDGATE_ADMIN_PASSWORD: must be at most 256 characters/);
    await expect(seedFirstFinance(conn.db, { ...ADMIN, email: "not-an-email" })).rejects.toThrow(
      /SPENDGATE_ADMIN_EMAIL: must be a valid e-mail address/,
    );
    await expect(seedFirstFinance(conn.db, { email: "", password: "" })).rejects.toThrow(
      /SPENDGATE_ADMIN_EMAIL: must be a valid e-mail address; SPENDGATE_ADMIN_PASSWORD: must be at least 12 characters/,
    );
    expect(await conn.db.select().from(users)).toEqual([]);
  });

  // AC14.6: the CLI the container runs (`dist-server/seed.mjs` is this module bundled).
  const seedCli = (admin: Record<string, string>) =>
    spawnSync("node_modules/.bin/tsx", ["src/db/seed-production.ts"], {
      env: { PATH: process.env.PATH, DATABASE_URL: process.env.DATABASE_URL, ...admin },
      encoding: "utf8",
      timeout: 30_000,
    });

  it("CLI: a missing SPENDGATE_ADMIN_PASSWORD exits non-zero, names the variable, creates no user", async () => {
    const run = seedCli({ SPENDGATE_ADMIN_EMAIL: "admin@example.com" });
    expect(run.status).not.toBe(0);
    expect(run.stderr).toContain("SPENDGATE_ADMIN_PASSWORD");
    expect(await conn.db.select().from(users)).toEqual([]);
  });

  it("CLI: a short SPENDGATE_ADMIN_PASSWORD exits non-zero without echoing the value", async () => {
    const short = "short-pw-11";
    const run = seedCli({
      SPENDGATE_ADMIN_EMAIL: "admin@example.com",
      SPENDGATE_ADMIN_PASSWORD: short,
    });
    expect(run.status).not.toBe(0);
    expect(run.stderr).toContain("SPENDGATE_ADMIN_PASSWORD: must be at least 12 characters");
    expect(run.stderr + run.stdout).not.toContain(short);
    expect(await conn.db.select().from(users)).toEqual([]);
  });
});
