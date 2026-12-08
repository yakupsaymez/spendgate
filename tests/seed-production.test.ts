import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createDb } from "../src/db/client";
import { runMigrations } from "../src/db/migrate";
import { departments, users } from "../src/db/schema";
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
    await expect(tooShort).rejects.toThrow(/password: must be at least 12 characters/);
    await expect(tooShort).rejects.not.toThrow(new RegExp(short));
    await expect(
      seedFirstFinance(conn.db, { ...ADMIN, password: "x".repeat(257) }),
    ).rejects.toThrow(/password: must be at most 256 characters/);
    await expect(seedFirstFinance(conn.db, { ...ADMIN, email: "not-an-email" })).rejects.toThrow(
      /email: must be a valid e-mail address/,
    );
    await expect(seedFirstFinance(conn.db, { email: "", password: "" })).rejects.toThrow(
      /email: must be a valid e-mail address; password: must be at least 12 characters/,
    );
    expect(await conn.db.select().from(users)).toEqual([]);
  });
});
