import postgres from "postgres";
import { describe, expect, it } from "vitest";
import { createDb, databaseUrl } from "../src/db/client";
import { assertTestDatabaseName, truncateTestTables } from "./db-guard";

const PROBE = "spendgate_isolation_probe";
const urlFor = (name: string) => {
  const u = new URL(databaseUrl());
  u.pathname = `/${name}`;
  return u.toString();
};

describe("test database isolation (AC6.4)", () => {
  it("accepts only database names ending in _test", () => {
    expect(() => assertTestDatabaseName(urlFor("spendgate_test"))).not.toThrow();
    expect(() => assertTestDatabaseName(urlFor("spendgate_dev"))).toThrow(/refusing/);
    expect(() => assertTestDatabaseName(urlFor("spendgate_test_dev"))).toThrow(/refusing/);
    expect(() => assertTestDatabaseName(urlFor("spendgate_dev_canary"))).toThrow(/refusing/);
  });

  it("vitest is pinned to a _test database whatever DATABASE_URL the shell exports", () => {
    expect(() => assertTestDatabaseName(databaseUrl())).not.toThrow();
  });

  it("refuses to truncate a real non-test database and leaves its rows intact", async () => {
    const admin = postgres(urlFor("postgres"), { onnotice: () => {} });
    try {
      await admin.unsafe(`DROP DATABASE IF EXISTS "${PROBE}" WITH (FORCE)`);
      await admin.unsafe(`CREATE DATABASE "${PROBE}"`);
      const probe = createDb(urlFor(PROBE));
      try {
        await probe.db.execute("CREATE TABLE sessions (id text PRIMARY KEY)");
        await probe.db.execute("INSERT INTO sessions VALUES ('keep-me')");
        await expect(truncateTestTables(probe.db, ["sessions"])).rejects.toThrow(/refusing/);
        const rows = await probe.db.execute("SELECT id FROM sessions");
        expect(rows.map((r) => r.id)).toEqual(["keep-me"]);
      } finally {
        await probe.close();
      }
    } finally {
      await admin.unsafe(`DROP DATABASE IF EXISTS "${PROBE}" WITH (FORCE)`);
      await admin.end();
    }
  });

  it("rejects table names that are not plain identifiers", async () => {
    const conn = createDb();
    try {
      await expect(truncateTestTables(conn.db, ["sessions; DROP TABLE users"])).rejects.toThrow(
        /table name/,
      );
    } finally {
      await conn.close();
    }
  });
});
