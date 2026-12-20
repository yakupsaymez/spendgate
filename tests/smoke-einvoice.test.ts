import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { buildTrustStore } from "../src/server/einvoice/signature/roots";
import { verifyInvoiceSignature } from "../src/server/einvoice/signature/verify";
import { TEST_ROOT_FILE } from "./fixtures/einvoice/signing/sign.ts";

// AC16.7 + ADR-0016 §9: the smoke chain uploads temel-satis.xml signed on the host with the test
// root (the client container has no node_modules); unsigned it would quarantine as MISSING.
const dir = mkdtempSync(join(tmpdir(), "smoke-einvoice-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const receivedAt = new Date("2026-11-20T08:00:00Z");

describe("scripts/smoke-einvoice.mjs (AC16.7, ADR-0016 §9)", () => {
  const out = join(dir, "nested", "einvoice.xml");
  const res = spawnSync(process.execPath, ["scripts/smoke-einvoice.mjs", out], {
    encoding: "utf8",
  });
  expect(res.status, res.stderr).toBe(0);
  const bytes = readFileSync(out);

  it("writes temel-satis.xml signed so that the smoke stack's test root accepts it", () => {
    const store = buildTrustStore({ testRootFile: TEST_ROOT_FILE });
    const verdict = verifyInvoiceSignature(bytes, { store, receivedAt });
    expect(verdict).toMatchObject({ status: "VALID", trust: "TEST" });
  });

  it("is refused by the production roots alone (UNTRUSTED), so it proves the mount", () => {
    const verdict = verifyInvoiceSignature(bytes, { store: buildTrustStore(), receivedAt });
    expect(verdict.status).toBe("UNTRUSTED");
  });

  it("keeps the invoice the chain expects: IssueDate 2026-11-20 (period 2026-11)", () => {
    expect(bytes.toString("utf8")).toContain("<cbc:IssueDate>2026-11-20</cbc:IssueDate>");
  });
});
