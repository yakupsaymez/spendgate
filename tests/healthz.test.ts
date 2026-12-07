import { chmodSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb } from "../src/db/client";
import { createApp } from "../src/server/app";
import { createBlobStore } from "../src/server/blob-store";
import { FakeLLMAdapter } from "../src/server/llm/extractor";

const appWith = (db: ReturnType<typeof createDb>["db"], storageRoot: string) =>
  createApp(db, new FakeLLMAdapter(new Map()), undefined, createBlobStore(storageRoot), {
    appOrigin: "http://spendgate.test",
  });

describe("GET /healthz (AC12.1): database + file store", () => {
  const conn = createDb();
  const unreachable = createDb("postgres://localhost:1/unreachable_test");
  let root = "";

  beforeAll(() => {
    root = mkdtempSync(join(tmpdir(), "spendgate-health-"));
  });
  afterAll(async () => {
    chmodSync(root, 0o755);
    rmSync(root, { recursive: true, force: true });
    await conn.close();
    await unreachable.close();
  });

  it("answers 200 without a session when the database and the store are usable", async () => {
    const res = await appWith(conn.db, root).request("/healthz");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ok", db: true, storage: true });
  });

  it("answers 503 when the store directory is missing", async () => {
    const res = await appWith(conn.db, join(root, "missing")).request("/healthz");
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ status: "unavailable", db: true, storage: false });
  });

  it.skipIf(process.getuid?.() === 0)("answers 503 when the store is not readable", async () => {
    chmodSync(root, 0o000);
    try {
      const res = await appWith(conn.db, root).request("/healthz");
      expect(res.status).toBe(503);
      expect(await res.json()).toMatchObject({ storage: false });
    } finally {
      chmodSync(root, 0o755);
    }
  });

  it("answers 503 within the probe timeout when the database is unreachable", async () => {
    const started = Date.now();
    const res = await appWith(unreachable.db, root).request("/healthz");
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ status: "unavailable", db: false, storage: true });
    expect(Date.now() - started).toBeLessThan(3_000);
  });
});
