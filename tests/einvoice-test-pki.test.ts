import { X509Certificate } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { EINVOICE_FIXTURES } from "./fixtures/einvoice/synthetic.ts";

// Smoke, load:xml and E2E sign with "now": once a test leaf or CA expires, the whole gate turns
// red at once. This test fails a year earlier, while there is time to follow the RUNBOOK
// ("Test PKI'sini yenileme"). Its dates are written per certificate in SOURCE.md.

const SIGNING = join(EINVOICE_FIXTURES, "signing");
const YEAR_MS = 365 * 24 * 60 * 60 * 1000;

const certificates = readdirSync(SIGNING)
  .filter((name) => name.endsWith(".pem"))
  .map((name) => ({ name, cert: new X509Certificate(readFileSync(join(SIGNING, name))) }));

describe("test PKI validity (ADR-0016 §9)", () => {
  it("finds the test certificates", () => {
    expect(certificates.length).toBeGreaterThanOrEqual(13);
  });

  it("every test certificate is valid for at least one more year", () => {
    const limit = Date.now() + YEAR_MS;
    for (const { name, cert } of certificates) {
      const end = new Date(cert.validTo);
      const message = `${name} expires ${end.toISOString()}: renew (RUNBOOK)`;
      expect(end.getTime(), message).toBeGreaterThan(limit);
    }
  });

  it("SOURCE.md lists each certificate with its end date", () => {
    const source = readFileSync(join(EINVOICE_FIXTURES, "SOURCE.md"), "utf8");
    for (const { name, cert } of certificates) {
      const day = new Date(cert.validTo).toISOString().slice(0, 10);
      expect(source, name).toContain(`- \`${name}\` bitiş ${day}\n`);
    }
  });
});
