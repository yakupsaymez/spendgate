import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer, type Server } from "node:tls";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { checkCertificate } from "../src/server/cert-check";
import { tlsFixtures } from "./fixtures/tls";

// AC21.6 (ADR-0014 §9): `cert:check` dials the proxy over TLS, verifies the served chain against
// the given root and reports the root's days left. Real certificates, made with openssl per run.
const HOST = "cert.test";
const dir = mkdtempSync(join(tmpdir(), "spendgate-cert-"));
const { path, makeCa } = tlsFixtures(dir, HOST);

let server: Server;
let port = 0;
beforeAll(async () => {
  makeCa("long", 400);
  makeCa("short", 20);
  makeCa("other", 400);
  server = createServer({
    key: readFileSync(path("long-leaf.key")),
    cert: readFileSync(path("long-leaf.crt")),
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  port = (server.address() as AddressInfo).port;
});
afterAll(() => {
  server?.close();
  rmSync(dir, { recursive: true, force: true });
});

const check = (ca: string) =>
  checkCertificate({ url: `https://${HOST}:${port}`, ca: path(ca), address: "127.0.0.1" });

describe("cert:check (AC21.6)", () => {
  it("OK: the chain verifies against the given root; the root's days left are reported", async () => {
    const report = await check("long-root.crt");
    expect(report).toMatchObject({ status: "OK", chainValid: true });
    expect(report.rootDaysLeft).toBeGreaterThanOrEqual(399);
    expect(report.leafHoursLeft).toBeGreaterThanOrEqual(23);
  });

  it("FAIL: a chain signed by another root does not verify", async () => {
    expect(await check("other-root.crt")).toMatchObject({ status: "FAIL", chainValid: false });
  });

  it("WARN: the given root ends within 30 days (served by a server it signed)", async () => {
    const shortServer = createServer({
      key: readFileSync(path("short-leaf.key")),
      cert: readFileSync(path("short-leaf.crt")),
    });
    await new Promise<void>((resolve) => shortServer.listen(0, "127.0.0.1", resolve));
    const shortPort = (shortServer.address() as AddressInfo).port;
    try {
      const report = await checkCertificate({
        url: `https://${HOST}:${shortPort}`,
        ca: path("short-root.crt"),
        address: "127.0.0.1",
      });
      expect(report).toMatchObject({ status: "WARN", chainValid: true });
      expect(report.rootDaysLeft).toBeLessThanOrEqual(20);
    } finally {
      shortServer.close();
    }
  });
});
