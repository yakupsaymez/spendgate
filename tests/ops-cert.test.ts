import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer, type Server } from "node:tls";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { runOnce, tick } from "../src/db/ops-run";
import type { LogField } from "../src/server/log";
import { tlsFixtures } from "./fixtures/tls";

// ADR-0015 §7 (review 5): ops checks the certificate every hour on its own, not only after a
// backup, so a fixed root.crt closes the certificate condition within an hour. Real TLS server.
const HOST = "cert.test";
const dir = mkdtempSync(join(tmpdir(), "spendgate-ops-cert-"));
const { path, makeCa } = tlsFixtures(dir, HOST);
const T0 = new Date("2026-12-17T00:00:30Z");
const plus = (min: number) => new Date(T0.getTime() + min * 60_000);

let server: Server;
let port = 0;
beforeAll(async () => {
  makeCa("good", 400);
  server = createServer({
    key: readFileSync(path("good-leaf.key")),
    cert: readFileSync(path("good-leaf.crt")),
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  port = (server.address() as AddressInfo).port;
});
afterAll(() => {
  server?.close();
  rmSync(dir, { recursive: true, force: true });
});

type Line = { msg: string; fields: Record<string, LogField> };
let n = 0;
function setup() {
  const root = join(dir, `case-${++n}`);
  const state = join(root, "state");
  mkdirSync(state, { recursive: true });
  // The day's backup already succeeded at T0: no tour below is due for a backup.
  const at = T0.toISOString();
  writeFileSync(
    join(state, "run.json"),
    JSON.stringify({ status: "ok", lastSuccessAt: at, lastAttemptAt: at }),
  );
  const lines: Line[] = [];
  const env = {
    DATABASE_URL: "postgres://unused.invalid/spendgate_test",
    FILE_STORAGE_DIR: join(root, "store"),
    BACKUP_OUT_DIR: join(root, "backups"),
    OPS_STATE_DIR: state,
    BACKUP_OFFSITE: "disabled",
    CERT_CHECK_URL: `https://${HOST}:${port}`,
    CERT_CHECK_ADDRESS: "127.0.0.1",
    CERT_CHECK_CA: join(root, "root.crt"),
  };
  const deps = (now: Date) => ({
    now: () => now,
    log: (_l: string, msg: string, fields: Record<string, LogField> = {}) =>
      void lines.push({ msg, fields }),
  });
  const cert = () => JSON.parse(readFileSync(join(state, "cert.json"), "utf8"));
  return { root, env, deps, cert, lines };
}

describe("ops: hourly certificate check (ADR-0015 §7, review 5)", () => {
  it("after a FAIL, a fixed root.crt reads OK within an hour and no backup starts", async () => {
    const c = setup();
    expect(await tick(c.env, c.deps(T0))).toBeNull();
    expect(c.cert()).toMatchObject({ status: "FAIL", checkedAt: T0.toISOString() });

    copyFileSync(path("good-root.crt"), c.env.CERT_CHECK_CA);
    expect(await tick(c.env, c.deps(plus(30)))).toBeNull();
    expect(c.cert()).toMatchObject({ status: "FAIL", checkedAt: T0.toISOString() });

    expect(await tick(c.env, c.deps(plus(60)))).toBeNull();
    expect(c.cert()).toMatchObject({ status: "OK", checkedAt: plus(60).toISOString() });
    expect(existsSync(c.env.BACKUP_OUT_DIR)).toBe(false);
    expect(c.lines.filter((l) => l.msg === "ops.cert").map((l) => l.fields.status)).toEqual([
      "FAIL",
      "OK",
    ]);
  });

  it("a backup run no longer checks the certificate itself", async () => {
    const c = setup();
    // The run fails at once (no database), which is enough: it must not touch cert.json.
    await runOnce(c.env, c.deps(T0));
    expect(existsSync(join(c.env.OPS_STATE_DIR, "cert.json"))).toBe(false);
    expect(c.lines.some((l) => l.fields.step === "cert")).toBe(false);
  });
});
