import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DrizzleQueryError } from "drizzle-orm/errors";
import { afterAll, describe, expect, it } from "vitest";
import type { Db } from "../src/db/client";
import { createApp } from "../src/server/app";
import { createBlobStore } from "../src/server/blob-store";
import { FakeLLMAdapter } from "../src/server/llm/extractor";
import { captureOutput, jsonLines } from "./log-capture";

// AC20.2 / ADR-0013 §8: an error no route handles reaches the app's error handler. Hono's default
// prints the whole error; Drizzle's message is "Failed query: … params: …", so the query
// parameters (an e-mail, a TCKN) would land in the API log. The handler must log class and code
// only and still answer 500.
const EMAIL = "someone.private@test.local";
const TCKN = "10000000146";
const store = mkdtempSync(join(tmpdir(), "spendgate-route-log-"));
afterAll(() => rmSync(store, { recursive: true, force: true }));

const pgError = Object.assign(new Error(`Key (supplier_tax_id)=(${TCKN}) conflicts`), {
  name: "PostgresError",
  code: "40P01",
  detail: `Failing row contains (${TCKN}, ${EMAIL}).`,
});
const queryError = new DrizzleQueryError(
  'select * from "users" where "email" = $1 and "supplier_tax_id" = $2',
  [EMAIL, TCKN],
  pgError,
);
/** Every query the app starts fails the way a deadlock or a dropped connection does. */
const brokenDb = new Proxy({} as Db, {
  get: () => () => {
    throw queryError;
  },
});

const app = createApp(
  brokenDb,
  new FakeLLMAdapter(new Map()),
  () => new Date(),
  createBlobStore(store),
);

describe("unhandled route errors are logged without their values (AC20.2)", () => {
  it("a root route (login) and a mounted route (document detail) answer 500 and log no value", async () => {
    expect(`${queryError.message} ${pgError.detail}`).toContain(EMAIL);
    const { result, text } = await captureOutput(async () => [
      await app.request("/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: EMAIL, password: "some-password-1" }),
      }),
      await app.request("/documents/00000000-0000-4000-8000-000000000000", {
        headers: { cookie: "sg_session=x" },
      }),
    ]);
    expect(result.map((r) => r.status)).toEqual([500, 500]);
    // Positive control: both failures were logged.
    const failed = jsonLines(text).filter((l) => l.msg === "request.failed");
    expect(failed.map((l) => l.err)).toEqual([
      "DrizzleQueryError <- PostgresError code=40P01",
      "DrizzleQueryError <- PostgresError code=40P01",
    ]);
    expect(text).not.toContain(EMAIL);
    expect(text).not.toContain(TCKN);
    expect(text).not.toContain("Failed query");
  });
});
